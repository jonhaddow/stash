import { beforeEach, describe, expect, it } from 'vitest';
import { testDb } from './test-db.ts';
import { saved } from './db/schema.ts';
import type { DB } from './db/index.ts';
import { cleanUrl, isoSeconds, listSaved, saveLink, setArchived, updateSaved } from './saved.ts';
import { get, isPublicHttpUrl, type Fetch } from './http.ts';

let db: DB;
beforeEach(async () => {
	db = await testDb();
});

const page: Fetch = () =>
	Promise.resolve(
		new Response(
			'<head><title>A page</title><meta property="og:image" content="https://img.example/a.jpg"></head>',
			{ status: 200 }
		)
	);

describe('cleanUrl', () => {
	it('finds the link in shared text', () => {
		expect(cleanUrl('Look at this https://example.com/a#top')).toBe('https://example.com/a');
		expect(cleanUrl('example.com/a')).toBe('https://example.com/a');
	});
	it('refuses things that aren’t public web links', () => {
		expect(cleanUrl('javascript:alert(1)')).toBeNull();
		expect(cleanUrl('hello')).toBeNull();
		expect(cleanUrl(null)).toBeNull();
		expect(cleanUrl('http://127.0.0.1/admin')).toBeNull();
		expect(cleanUrl('http://169.254.169.254/latest/meta-data/')).toBeNull();
		expect(cleanUrl('http://10.0.0.1/')).toBeNull();
		expect(cleanUrl('http://192.168.1.1/')).toBeNull();
		expect(cleanUrl('http://[::1]/')).toBeNull();
		expect(cleanUrl('https://user:pass@example.com/')).toBeNull();
		expect(isPublicHttpUrl('http://0x7f000001/')).toBe(false);
		expect(isPublicHttpUrl('http://router.local/')).toBe(false);
	});

	it('blocks redirects to private addresses', async () => {
		const fetcher: Fetch = () =>
			Promise.resolve(
				new Response(null, {
					status: 302,
					headers: { location: 'http://169.254.169.254/latest/meta-data/' }
				})
			);
		await expect(get(fetcher, 'https://example.com/start')).rejects.toThrow('Blocked URL');
	});

	it('follows public redirects manually and sets res.url', async () => {
		const fetcher: Fetch = (input) => {
			if (String(input) === 'https://a.example/go') {
				return Promise.resolve(
					new Response(null, { status: 302, headers: { location: 'https://b.example/final' } })
				);
			}
			return Promise.resolve(new Response('ok', { status: 200 }));
		};
		const res = await get(fetcher, 'https://a.example/go');
		expect(res.ok).toBe(true);
		expect(res.url).toBe('https://b.example/final');
	});
});

describe('isoSeconds', () => {
	it('reads the Data API’s durations', () => {
		expect(isoSeconds('PT12M34S')).toBe(754);
		expect(isoSeconds('PT1H')).toBe(3600);
		expect(isoSeconds('P1DT2S')).toBe(86402);
		expect(isoSeconds('P0D')).toBeNull();
		expect(isoSeconds(undefined)).toBeNull();
	});
});

describe('saveLink', () => {
	it('fetches the title and works out the kind', async () => {
		const row = await saveLink(db, 'https://www.youtube.com/watch?v=1', {}, { fetcher: page });
		expect(row).toMatchObject({
			title: 'A page',
			kind: 'video',
			imageUrl: 'https://img.example/a.jpg'
		});
		expect(await listSaved(db, { kind: 'article' })).toEqual([]);
	});

	it('takes a YouTube video’s title, image and length from the API, not its page', async () => {
		const asked: string[] = [];
		const api: Fetch = async (input) => {
			asked.push(String(input));
			return Response.json({
				items: [
					{
						snippet: {
							title: 'From the API',
							thumbnails: { high: { url: 'https://i.ytimg.com/hq.jpg' } }
						},
						contentDetails: { duration: 'PT4M5S' }
					}
				]
			});
		};
		const yt = 'https://youtu.be/xyz';
		const row = await saveLink(db, yt, {}, { fetcher: api, youtubeKey: 'k' });
		expect(row).toMatchObject({
			title: 'From the API',
			imageUrl: 'https://i.ytimg.com/hq.jpg',
			duration: 245
		});
		expect(asked).toEqual([
			'https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&id=xyz&key=k'
		]);
		await db.update(saved).set({ duration: null });
		const again = await saveLink(db, yt, { title: 'A video' }, { fetcher: api, youtubeKey: 'k' });
		expect(again.duration).toBe(245);
		const other = await saveLink(db, 'https://a.example/', { title: 'A' }, { fetcher: api });
		expect(other.duration).toBeNull();
		expect(asked).toHaveLength(2);
	});

	it('skips the YouTube API when title and duration are already known', async () => {
		const asked: string[] = [];
		const api: Fetch = async (input) => {
			asked.push(String(input));
			return new Response('unexpected', { status: 500 });
		};
		const row = await saveLink(
			db,
			'https://www.youtube.com/watch?v=known1',
			{ title: 'From feed', image: 'https://i.ytimg.com/vi/known1/hqdefault.jpg', duration: 312 },
			{ fetcher: api, youtubeKey: 'k' }
		);
		expect(row).toMatchObject({
			title: 'From feed',
			imageUrl: 'https://i.ytimg.com/vi/known1/hqdefault.jpg',
			duration: 312
		});
		expect(asked).toEqual([]);
	});

	it('falls back to the page when the API has no such video', async () => {
		const fetcher: Fetch = async (input) =>
			String(input).includes('googleapis') ? Response.json({ items: [] }) : page(input);
		const row = await saveLink(db, 'https://youtu.be/gone', {}, { fetcher, youtubeKey: 'k' });
		expect(row).toMatchObject({ title: 'A page', duration: null });
	});

	const redirectsTo =
		(final: string): Fetch =>
		async (input) => {
			const res = await page(input);
			Object.defineProperty(res, 'url', { value: final });
			return res;
		};

	it('keeps the link a tracker redirects to, without tracking params', async () => {
		const row = await saveLink(
			db,
			'https://buttondown.example/c/abc',
			{},
			{ fetcher: redirectsTo('https://news.ycombinator.com/item?id=1&utm_term=comment&fbclid=x') }
		);
		expect(row.url).toBe('https://news.ycombinator.com/item?id=1');
	});

	it('keeps the shared link when it redirects to a login or consent page', async () => {
		const insta = 'https://www.instagram.com/p/abc/';
		const login = 'https://www.instagram.com/accounts/login/?next=%2Fp%2Fabc%2F';
		expect((await saveLink(db, insta, {}, { fetcher: redirectsTo(login) })).url).toBe(insta);
		const yt = 'https://www.youtube.com/watch?v=1';
		const consent = `https://consent.youtube.com/m?continue=${encodeURIComponent(yt)}`;
		expect((await saveLink(db, yt, {}, { fetcher: redirectsTo(consent) })).url).toBe(yt);
	});

	it('takes a [video] title as a video, and lists oldest first when asked', async () => {
		const hn = 'https://news.ycombinator.com/item?id=1';
		await saveLink(db, hn, { title: 'A talk [video]' }, { now: new Date('2026-10-01T00:00:00Z') });
		await saveLink(
			db,
			'https://b.example/',
			{ title: 'B' },
			{ now: new Date('2026-10-02T00:00:00Z') }
		);
		expect((await listSaved(db, { kind: 'video' })).map((s) => s.url)).toEqual([hn]);
		expect((await listSaved(db, { order: 'oldest' })).map((s) => s.title)).toEqual([
			'A talk [video]',
			'B'
		]);
	});

	it('brings an archived link back to the top when saved again', async () => {
		const first = await saveLink(
			db,
			'https://a.example/',
			{ title: 'A' },
			{
				now: new Date('2026-10-01T00:00:00Z')
			}
		);
		await saveLink(
			db,
			'https://b.example/',
			{ title: 'B' },
			{ now: new Date('2026-10-02T00:00:00Z') }
		);
		await setArchived(db, first.id, '2026-10-03T00:00:00Z');
		expect((await listSaved(db, { archived: true })).map((s) => s.title)).toEqual(['A']);

		await saveLink(
			db,
			'https://a.example/',
			{ title: 'A again' },
			{ now: new Date('2026-10-04T00:00:00Z') }
		);
		expect((await listSaved(db, {})).map((s) => s.title)).toEqual(['A', 'B']);
	});

	it('lists by length, links without one last', async () => {
		const at = (day: number) => `2026-10-0${day}T00:00:00.000Z`;
		await db.insert(saved).values([
			{ url: 'https://a.example/', title: 'Article', kind: 'article', addedAt: at(4) },
			{ url: 'https://y.example/1', title: 'Long', kind: 'video', duration: 3600, addedAt: at(1) },
			{ url: 'https://y.example/2', title: 'Short', kind: 'video', duration: 60, addedAt: at(2) },
			{ url: 'https://y.example/3', title: 'Unknown', kind: 'video', addedAt: at(3) }
		]);
		const titles = async (order: 'shortest' | 'longest') =>
			(await listSaved(db, { order })).map((s) => s.title);
		expect(await titles('shortest')).toEqual(['Short', 'Long', 'Article', 'Unknown']);
		expect(await titles('longest')).toEqual(['Long', 'Short', 'Article', 'Unknown']);
	});

	it('filters by query across title, url and note, escaping wildcards', async () => {
		const at = '2026-10-01T00:00:00.000Z';
		await db.insert(saved).values([
			{
				url: 'https://tea.example/oolong',
				title: '100% Oolong Guide',
				note: 'Recommended by Sam',
				kind: 'article',
				addedAt: at
			},
			{ url: 'https://bread.example/sourdough', title: 'Sourdough', kind: 'article', addedAt: at }
		]);
		expect((await listSaved(db, { query: '100%' })).map((s) => s.title)).toEqual([
			'100% Oolong Guide'
		]);
		expect((await listSaved(db, { query: 'bread.example' })).map((s) => s.title)).toEqual([
			'Sourdough'
		]);
		expect((await listSaved(db, { query: 'sam' })).map((s) => s.title)).toEqual([
			'100% Oolong Guide'
		]);
	});
});

describe('updateSaved', () => {
	it('updates title and sets or clears note', async () => {
		const row = await saveLink(db, 'https://a.example/', { title: 'Original' });
		const updated = await updateSaved(db, row.id, {
			title: '  Better title  ',
			note: '  Worth reading soon  '
		});
		expect(updated).toMatchObject({
			id: row.id,
			title: 'Better title',
			note: 'Worth reading soon'
		});

		const cleared = await updateSaved(db, row.id, { title: 'Better title', note: '   ' });
		expect(cleared).toMatchObject({ id: row.id, title: 'Better title', note: null });

		const clearedNull = await updateSaved(db, row.id, { title: 'Better title', note: null });
		expect(clearedNull).toMatchObject({ id: row.id, title: 'Better title', note: null });
	});

	it('rejects a blank title', async () => {
		const row = await saveLink(db, 'https://a.example/', { title: 'Original' });
		await expect(updateSaved(db, row.id, { title: '   ', note: 'A note' })).rejects.toThrow(
			'Title is required'
		);
		const [still] = await listSaved(db, {});
		expect(still.title).toBe('Original');
		expect(still.note).toBeNull();
	});
});
