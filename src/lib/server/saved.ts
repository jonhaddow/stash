import { and, asc, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { kindOf, youtubeId, type Kind, type LaterOrder } from '../kind.ts';
import { saved } from './db/schema.ts';
import type { DB } from './db/index.ts';
import { get, isPublicHttpUrl, readText, workersFetch, type Fetch } from './http.ts';
import { pageInfo } from './parse.ts';

/** A link someone typed or shared, as a full http(s) URL, or null. */
export function cleanUrl(raw: unknown) {
	if (typeof raw !== 'string') return null;
	// Shared text sometimes carries words around the link ("Look at this https://…").
	const found = /https?:\/\/\S+/i.exec(raw.trim())?.[0] ?? raw.trim();
	try {
		const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(found) ? found : `https://${found}`);
		if (!isPublicHttpUrl(url.href)) return null;
		url.hash = '';
		return url.href;
	} catch {
		return null;
	}
}

/** Query params that only say where a click came from. */
export const TRACKING = /^(utm_.*|fbclid|gclid|mc_cid|mc_eid)$/i;

/**
 * Where a fetch of `url` ended up, if it's a better link to keep: a newsletter's
 * click-tracker gives the real page. Null if it didn't move, or if it landed on a
 * login or consent page that carries the original along (`?next=`, `?continue=`).
 * Tracking params are dropped.
 */
function landedAt(url: string, final: string) {
	const from = new URL(url);
	const to = new URL(cleanUrl(final) ?? url);
	const carried = [...to.searchParams.values()].some(
		(v) => v.includes(from.host) || (from.pathname.length > 1 && v.includes(from.pathname))
	);
	if (carried) return null;
	for (const key of [...to.searchParams.keys()])
		if (TRACKING.test(key)) to.searchParams.delete(key);
	return to.href === url ? null : to.href;
}

/**
 * A page's title and image from its <head> (nulls if they can't be had quickly),
 * and the link it redirected to if that's worth keeping (`landedAt`).
 */
export async function fetchPage(fetcher: Fetch, url: string) {
	try {
		const res = await get(fetcher, url, { accept: 'text/html' });
		const movedTo = landedAt(url, res.url);
		// The <head> comes first; YouTube's pages are a few MB in all.
		if (res.ok) return { ...pageInfo(await readText(res, 300_000), movedTo ?? url), movedTo };
	} catch {
		// Saved without them.
	}
	return { title: null, image: null, movedTo: null };
}

/** "PT1H2M3S" in seconds; null for a live stream's "P0D" or anything else. */
export function isoSeconds(iso: string | undefined) {
	const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso ?? '');
	if (!m) return null;
	const [d, h, min, s] = m.slice(1).map((n) => Number(n ?? 0));
	return ((d * 24 + h) * 60 + min) * 60 + s || null;
}

type Thumbs = Partial<Record<'maxres' | 'standard' | 'high' | 'default', { url: string }>>;

/**
 * A YouTube video's title, thumbnail and length (seconds) from the Data API, or
 * null if it can't be had. Its page is no use: YouTube often refuses Workers.
 */
export async function videoInfo(fetcher: Fetch, id: string, key: string) {
	try {
		const res = await get(
			fetcher,
			`https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&id=${id}&key=${key}`,
			{ accept: 'application/json' }
		);
		if (!res.ok) return null;
		const { items } = (await res.json()) as {
			items?: {
				snippet?: { title?: string; thumbnails?: Thumbs };
				contentDetails: { duration: string };
			}[];
		};
		const video = items?.[0];
		if (!video) return null;
		const t = video.snippet?.thumbnails;
		return {
			title: video.snippet?.title?.trim() || null,
			image: (t?.maxres ?? t?.standard ?? t?.high ?? t?.default)?.url ?? null,
			duration: isoSeconds(video.contentDetails.duration)
		};
	} catch {
		return null;
	}
}

/**
 * Lengths in seconds for a batch of YouTube video IDs, queried in chunks of 50.
 * Fails gracefully (missing entries) on API or network errors.
 */
export async function videoDurations(fetcher: Fetch, ids: string[], key: string) {
	const out = new Map<string, number>();
	const unique = [...new Set(ids)];
	for (let i = 0; i < unique.length; i += 50) {
		try {
			const res = await get(
				fetcher,
				`https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${unique.slice(i, i + 50).join(',')}&key=${encodeURIComponent(key)}`,
				{ accept: 'application/json' }
			);
			if (!res.ok) continue;
			const { items } = (await res.json()) as {
				items?: { id?: string; contentDetails?: { duration?: string } }[];
			};
			for (const v of items ?? []) {
				const s = isoSeconds(v.contentDetails?.duration);
				if (v.id && s !== null) out.set(v.id, s);
			}
		} catch {
			// Leave durations null if the YouTube API fails.
		}
	}
	return out;
}

/**
 * Saves a link to Later. A YouTube video's title, image and length come from
 * the API if there's a key; otherwise the title and image come from the page
 * (unless given: a feed entry brings its own), at the link that fetch
 * redirected to if it's a better one (`landedAt`). Saving one that's already
 * there (or archived) brings it back to the top.
 */
export async function saveLink(
	db: DB,
	url: string,
	given: { title?: string | null; image?: string | null; duration?: number | null } = {},
	{
		now = new Date(),
		fetcher = workersFetch,
		youtubeKey
	}: { now?: Date; fetcher?: Fetch; youtubeKey?: string } = {}
) {
	const lookUp = (link: string) => {
		const id = youtubeKey && youtubeId(link);
		return id ? videoInfo(fetcher, id, youtubeKey) : null;
	};
	const givenTitle = given.title?.trim() || null;
	// Skip the YouTube API when the caller already has title and duration (e.g. a feed entry).
	const video = givenTitle && given.duration != null ? null : await lookUp(url);
	const title = givenTitle || video?.title;
	const page = title
		? { title, image: given.image ?? video?.image ?? null, movedTo: null }
		: await fetchPage(fetcher, url);
	const finalUrl = page.movedTo ?? url;
	// A link that redirected to a video (a newsletter's tracker) gets its length.
	const duration =
		given.duration ??
		(video ?? (page.movedTo ? await lookUp(page.movedTo) : null))?.duration ??
		null;
	const addedAt = now.toISOString();
	const finalTitle = page.title || new URL(finalUrl).hostname;
	const [row] = await db
		.insert(saved)
		.values({
			url: finalUrl,
			title: finalTitle,
			kind: kindOf(finalUrl, finalTitle),
			imageUrl: page.image,
			duration,
			addedAt
		})
		.onConflictDoUpdate({
			target: saved.url,
			set: {
				addedAt,
				archivedAt: null,
				// A video saved before its length could be had gets it now.
				duration: sql`coalesce(excluded.duration, ${saved.duration})`
			}
		})
		.returning();
	return row;
}

/** Later (or the archive), newest first unless `order` says oldest, or by length (Later only). */
export function listSaved(
	db: DB,
	{
		kind,
		archived = false,
		order = 'newest',
		query
	}: { kind?: Kind | null; archived?: boolean; order?: LaterOrder; query?: string | null }
) {
	const by = order === 'oldest' ? asc : desc;
	const term = query?.trim();
	const pattern = term ? `%${term.replace(/[\\%_]/g, '\\$&')}%` : null;
	return db
		.select()
		.from(saved)
		.where(
			and(
				archived ? isNotNull(saved.archivedAt) : isNull(saved.archivedAt),
				kind ? eq(saved.kind, kind) : undefined,
				pattern
					? sql`(${saved.title} like ${pattern} escape '\\' or ${saved.url} like ${pattern} escape '\\' or coalesce(${saved.note}, '') like ${pattern} escape '\\')`
					: undefined
			)
		)
		.orderBy(
			...(archived
				? [by(saved.archivedAt)]
				: order === 'shortest' || order === 'longest'
					? [
							// No length (articles, and videos saved before it could be had) last.
							sql`${saved.duration} is null`,
							order === 'shortest' ? asc(saved.duration) : desc(saved.duration),
							desc(saved.addedAt)
						]
					: [by(saved.addedAt)])
		)
		.limit(archived ? 200 : 500);
}

export async function laterCount(db: DB) {
	const [row] = await db
		.select({ n: sql<number>`count(*)` })
		.from(saved)
		.where(isNull(saved.archivedAt));
	return row.n;
}

/** Archives a link. `archivedAt` null puts it back in Later. */
export async function setArchived(db: DB, id: number, archivedAt: string | null) {
	await db.update(saved).set({ archivedAt }).where(eq(saved.id, id));
}

/** Updates a saved link's title and optional note. */
export async function updateSaved(
	db: DB,
	id: number,
	{ title, note }: { title: string; note?: string | null }
) {
	const cleanTitle = title.trim();
	if (!cleanTitle) throw new Error('Title is required');
	const cleanNote = note?.trim() || null;
	const [row] = await db
		.update(saved)
		.set({ title: cleanTitle, note: cleanNote })
		.where(eq(saved.id, id))
		.returning();
	return row ?? null;
}
