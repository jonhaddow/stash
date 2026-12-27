import { beforeEach, describe, expect, it } from 'vitest';
import { testDb } from './test-db.ts';
import { feed as feedTable, item, syncLog } from './db/schema.ts';
import type { DB } from './db/index.ts';
import type { Fetch } from './http.ts';
import {
	addFeed,
	brokenFeedCount,
	discoverFeed,
	listItems,
	markAllRead,
	markManyUnread,
	syncDue,
	syncFeed,
	getFeed,
	updateFeed
} from './feeds.ts';

const now = new Date('2026-10-20T12:00:00Z');

const rss = (items: { guid: string; date: string }[]) => `<?xml version="1.0"?>
<rss version="2.0"><channel><title>Blog</title><link>https://blog.example/</link>
${items.map((i) => `<item><title>${i.guid}</title><link>https://blog.example/${i.guid}</link><guid>${i.guid}</guid><pubDate>${new Date(i.date).toUTCString()}</pubDate></item>`).join('')}
</channel></rss>`;

/** A fake fetch serving fixed bodies by URL, recording the request headers. */
function fakeFetch(pages: Record<string, string | number>, seen: Headers[] = []): Fetch {
	return (input, init) => {
		const url = String(input);
		seen.push(new Headers(init?.headers));
		const page = pages[url];
		if (page === undefined) return Promise.resolve(new Response('nope', { status: 404 }));
		if (typeof page === 'number') return Promise.resolve(new Response(null, { status: page }));
		return Promise.resolve(new Response(page, { headers: { etag: '"v1"' } }));
	};
}

let db: DB;
beforeEach(async () => {
	db = await testDb();
});

describe('discoverFeed', () => {
	it('follows a page’s feed link', async () => {
		const fetcher = fakeFetch({
			'https://blog.example/':
				'<html><link rel="alternate" type="application/atom+xml" href="/atom.xml"></html>',
			'https://blog.example/atom.xml': '<feed><title>Atom blog</title></feed>'
		});
		const { url, parsed } = await discoverFeed('https://blog.example/', fetcher);
		expect(url).toBe('https://blog.example/atom.xml');
		expect(parsed.title).toBe('Atom blog');
	});

	it('goes straight to a subreddit’s feed, keeping its sort', async () => {
		const feed = 'https://www.reddit.com/r/sveltejs/top/.rss?t=week';
		const fetcher = fakeFetch({ [feed]: rss([]) });
		const { url } = await discoverFeed('https://old.reddit.com/r/sveltejs/top/?t=week', fetcher);
		expect(url).toBe(feed);
	});

	it('says when a page has no feed', async () => {
		const fetcher = fakeFetch({ 'https://blog.example/': '<html></html>' });
		await expect(discoverFeed('https://blog.example/', fetcher)).rejects.toThrow('No feed found');
	});

	it('unpacks Hacker Newsletter issues into individual entries', async () => {
		const page = 'https://buttondown.com/hacker-newsletter';
		const feed = 'https://buttondown.com/hacker-newsletter/rss';
		const fetcher = fakeFetch({
			[page]: '<link rel="alternate" type="application/rss+xml" href="/hacker-newsletter/rss">',
			[feed]: `<rss version="2.0"><channel><title>Hacker Newsletter</title><item><pubDate>Mon, 19 Oct 2026 12:00:00 +0000</pubDate><description>&lt;p&gt;&lt;a href=&quot;https://a.example/?utm_source=hackernewsletter&quot; title=&quot;Votes: 100 Comments: 20&quot;&gt;First&lt;/a&gt; &lt;a href=&quot;http://news.ycombinator.com/item?id=12345&amp;utm_term=comment&quot;&gt;comments&lt;/a&gt;&lt;/p&gt;&lt;p&gt;&lt;a href=&quot;https://b.example/&quot; title=&quot;sponsor&quot;&gt;Ad&lt;/a&gt;&lt;/p&gt;</description></item></channel></rss>`
		});
		const f = await addFeed(db, page, { now, fetcher });
		expect(f.url).toBe(feed);
		const items = await listItems(db, {});
		expect(items.map((i) => [i.title, i.url])).toEqual([
			['First', 'https://news.ycombinator.com/item?id=12345']
		]);
	});
});

describe('syncing', () => {
	const url = 'https://blog.example/feed.xml';

	it('adds a feed with recent entries unread and older ones read', async () => {
		const fetcher = fakeFetch({
			[url]: rss([
				{ guid: 'new', date: '2026-10-19T00:00:00Z' },
				{ guid: 'old', date: '2026-10-01T00:00:00Z' }
			])
		});
		await addFeed(db, url, { now, fetcher });
		const items = await listItems(db, {});
		expect(items.map((i) => [i.title, !!i.readAt])).toEqual([
			['new', false],
			['old', true]
		]);
		await expect(addFeed(db, url, { now, fetcher })).rejects.toThrow('already here');
	});

	it('adds only new entries, sends the etag back and only logs changes, errors and recoveries', async () => {
		const pages: Record<string, string | number> = {
			[url]: rss([{ guid: 'a', date: '2026-10-19T00:00:00Z' }])
		};
		const seen: Headers[] = [];
		const fetcher = fakeFetch(pages, seen);
		const f = await addFeed(db, url, { now, fetcher });

		pages[url] = rss([
			{ guid: 'b', date: '2026-10-20T00:00:00Z' },
			{ guid: 'a', date: '2026-10-19T00:00:00Z' }
		]);
		expect(await syncFeed(db, (await getFeed(db, f.id))!, { now, fetcher })).toMatchObject({
			status: 'ok',
			itemsAdded: 1
		});
		// Unchanged fetches (304 or 200 with 0 new items) update the feed but skip sync_log.
		pages[url] = 304;
		expect(await syncFeed(db, (await getFeed(db, f.id))!, { now, fetcher })).toMatchObject({
			status: 'not-modified'
		});
		expect(seen.at(-1)?.get('if-none-match')).toBe('"v1"');

		pages[url] = 500;
		expect(await syncFeed(db, (await getFeed(db, f.id))!, { now, fetcher })).toMatchObject({
			status: 'error',
			error: 'HTTP 500'
		});
		const feed = await getFeed(db, f.id);
		expect(feed?.lastStatus).toBe('error');

		// Recovering from an error logs the recovery even with 0 new items.
		pages[url] = 304;
		expect(await syncFeed(db, (await getFeed(db, f.id))!, { now, fetcher })).toMatchObject({
			status: 'not-modified'
		});
		expect((await db.select().from(syncLog)).map((l) => l.status)).toEqual([
			'ok',
			'ok',
			'error',
			'not-modified'
		]);
		expect(await db.select().from(item)).toHaveLength(2);
	});

	it('syncDue only fetches feeds not fetched in the last hour, and tidies old logs', async () => {
		const pages: Record<string, string> = {
			[url]: rss([{ guid: 'old', date: '2026-07-31T00:00:00Z' }])
		};
		const fetcher = fakeFetch(pages);
		await addFeed(db, url, { now: new Date('2026-08-01T00:00:00Z'), fetcher });
		expect(await db.select().from(syncLog)).toHaveLength(1);
		expect(await syncDue(db, { now: new Date('2026-08-01T00:45:00Z'), fetcher })).toEqual([]);
		pages[url] = rss([{ guid: 'new', date: '2026-10-19T00:00:00Z' }]);
		expect(await syncDue(db, { now, fetcher })).toHaveLength(1);
		// The August log is gone; today's stays because it added an entry.
		expect((await db.select().from(syncLog)).map((l) => l.at)).toEqual([now.toISOString()]);
	});

	it('deletes entries read over 30 days ago, and doesn’t bring them back', async () => {
		const pages: Record<string, string | number> = {
			[url]: rss([
				{ guid: 'b', date: '2026-08-10T00:00:00Z' },
				{ guid: 'a', date: '2026-08-01T00:00:00Z' }
			])
		};
		const fetcher = fakeFetch(pages);
		// Both start read: they're over a week old.
		await addFeed(db, url, { now: new Date('2026-08-25T00:00:00Z'), fetcher });
		expect(await syncDue(db, { now, fetcher })).toMatchObject([{ status: 'ok', itemsAdded: 0 }]);
		expect(await db.select().from(item)).toEqual([]);

		// A new post on the now-empty feed shows as unread.
		pages[url] = rss([{ guid: 'c', date: now.toISOString() }]);
		await syncDue(db, { now: new Date(now.getTime() + 60 * 60_000), fetcher });
		expect((await listItems(db, { unreadOnly: true })).map((i) => i.title)).toEqual(['c']);
	});
});

describe('options', () => {
	const channel = 'https://www.youtube.com/feeds/videos.xml?channel_id=UCHnyfMqiRRG1u-2MsSQLbXA';
	const noShorts =
		'https://www.youtube.com/feeds/videos.xml?playlist_id=UULFHnyfMqiRRG1u-2MsSQLbXA';
	const page = 'https://www.youtube.com/@veritasium';

	it('adds a YouTube channel without Shorts', async () => {
		const fetcher = fakeFetch({
			[page]: `<link rel="alternate" type="application/rss+xml" href="${channel}">`,
			[channel]: rss([]),
			[noShorts]: rss([])
		});
		const f = await addFeed(db, page, { now, fetcher, shorts: false });
		expect(f.url).toBe(noShorts);
	});

	it('changes a feed’s options, fetching it afresh', async () => {
		const fetcher = fakeFetch({ [channel]: rss([]) });
		const f = await addFeed(db, channel, { now, fetcher });
		await updateFeed(db, f.id, { title: 'V', url: noShorts });
		const after = await getFeed(db, f.id);
		expect(after).toMatchObject({ url: noShorts, title: 'V', etag: null, lastFetchedAt: null });
	});
});

describe('syncDue', () => {
	const at = (min: number) => new Date(now.getTime() + min * 60_000);

	it('fetches one Reddit feed each run', async () => {
		const pages: Record<string, string> = {};
		for (const sub of ['a', 'b', 'c']) pages[`https://www.reddit.com/r/${sub}/.rss`] = rss([]);
		pages['https://blog.example/feed.xml'] = rss([]);
		pages['https://blog.example/other.xml'] = rss([]);
		const fetcher = fakeFetch(pages);
		await db
			.insert(feedTable)
			.values(Object.keys(pages).map((url) => ({ title: url, url, createdAt: now.toISOString() })));
		expect((await syncDue(db, { now, fetcher })).map((r) => r.feed)).toEqual([
			'https://www.reddit.com/r/a/.rss',
			'https://blog.example/feed.xml',
			'https://blog.example/other.xml'
		]);
		expect((await syncDue(db, { now: at(5), fetcher })).map((r) => r.feed)).toEqual([
			'https://www.reddit.com/r/b/.rss'
		]);
	});

	it('waits the usual hour after an error, and logs errors and recoveries', async () => {
		const url = 'https://www.youtube.com/feeds/videos.xml?channel_id=UC1';
		await db.insert(feedTable).values({ title: 'yt', url, createdAt: now.toISOString() });
		expect(await syncDue(db, { now, fetcher: fakeFetch({ [url]: 404 }) })).toMatchObject([
			{ status: 'error', error: 'HTTP 404' }
		]);
		const fetcher = fakeFetch({ [url]: rss([]) });
		expect(await syncDue(db, { now: at(5), fetcher })).toEqual([]);
		expect(await syncDue(db, { now: at(60), fetcher })).toMatchObject([{ status: 'ok' }]);
		expect(await syncDue(db, { now: at(65), fetcher })).toEqual([]);
		expect((await db.select().from(syncLog)).map((l) => l.status)).toEqual(['error', 'ok']);
	});
});

describe('reading', () => {
	it('lists oldest first, paging on to newer ones', async () => {
		const url = 'https://blog.example/feed.xml';
		const fetcher = fakeFetch({
			[url]: rss([
				{ guid: 'c', date: '2026-10-20T00:00:00Z' },
				{ guid: 'a', date: '2026-10-18T00:00:00Z' },
				{ guid: 'b', date: '2026-10-19T00:00:00Z' }
			])
		});
		await addFeed(db, url, { now, fetcher });
		const all = await listItems(db, { order: 'oldest' });
		expect(all.map((i) => i.title)).toEqual(['a', 'b', 'c']);
		const after = await listItems(db, { order: 'oldest', from: all[0].publishedAt });
		expect(after.map((i) => i.title)).toEqual(['b', 'c']);
	});

	it('searches by title, url and feed title, escaping LIKE wildcards, including read entries, and combining with filters', async () => {
		const [tech] = await db
			.insert(feedTable)
			.values({
				title: 'Tech Digest',
				url: 'https://tech.example/rss',
				createdAt: now.toISOString()
			})
			.returning();
		const [videos] = await db
			.insert(feedTable)
			.values({
				title: 'Video Channel',
				url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UC1',
				createdAt: now.toISOString()
			})
			.returning();

		await db.insert(item).values([
			{
				feedId: tech.id,
				guid: '1',
				url: 'https://tech.example/svelte-5',
				title: 'Svelte 5 Runes',
				kind: 'article',
				publishedAt: '2026-10-20T00:00:00Z',
				readAt: null
			},
			{
				feedId: tech.id,
				guid: '2',
				url: 'https://tech.example/sqlite-tips',
				title: '100% Faster_Queries',
				kind: 'article',
				publishedAt: '2026-10-19T00:00:00Z',
				readAt: '2026-10-19T12:00:00Z'
			},
			{
				feedId: videos.id,
				guid: '3',
				url: 'https://www.youtube.com/watch?v=abc12345678',
				title: 'Svelte Deep Dive',
				kind: 'video',
				publishedAt: '2026-10-18T00:00:00Z',
				readAt: '2026-10-18T12:00:00Z'
			}
		]);

		// Matches title (case-insensitive) and includes read entries even when unreadOnly is set.
		expect(
			(await listItems(db, { unreadOnly: true, query: 'svelte' })).map((i) => i.title)
		).toEqual(['Svelte 5 Runes', 'Svelte Deep Dive']);

		// Matches URL.
		expect((await listItems(db, { query: 'sqlite-tips' })).map((i) => i.title)).toEqual([
			'100% Faster_Queries'
		]);

		// Matches feed title.
		expect((await listItems(db, { query: 'Tech Digest' })).map((i) => i.title)).toEqual([
			'Svelte 5 Runes',
			'100% Faster_Queries'
		]);

		// Escapes LIKE wildcards `%` and `_`.
		expect((await listItems(db, { query: '100%' })).map((i) => i.title)).toEqual([
			'100% Faster_Queries'
		]);
		expect((await listItems(db, { query: 'Faster_Queries' })).map((i) => i.title)).toEqual([
			'100% Faster_Queries'
		]);
		expect(await listItems(db, { query: 'FasterXQueries' })).toEqual([]);
		expect(await listItems(db, { query: '%' })).toHaveLength(1);

		// Combines with feedId and kind.
		expect((await listItems(db, { query: 'svelte', feedId: tech.id })).map((i) => i.title)).toEqual(
			['Svelte 5 Runes']
		);
		expect((await listItems(db, { query: 'svelte', kind: 'video' })).map((i) => i.title)).toEqual([
			'Svelte Deep Dive'
		]);

		// Whitespace-only query still respects unreadOnly.
		expect((await listItems(db, { unreadOnly: true, query: '   ' })).map((i) => i.title)).toEqual([
			'Svelte 5 Runes'
		]);
	});
});

describe('imported feeds', () => {
	it('start with everything read', async () => {
		const url = 'https://blog.example/feed.xml';
		const fetcher = fakeFetch({
			[url]: rss([
				{ guid: 'new', date: '2026-10-19T00:00:00Z' },
				{ guid: 'old', date: '2026-10-01T00:00:00Z' }
			])
		});
		const [f] = await db
			.insert(feedTable)
			.values({ title: 'Blog', url, createdAt: now.toISOString() })
			.returning();
		// Refused at first (Reddit does this), then fine.
		await syncFeed(db, f, { now, fetcher: fakeFetch({ [url]: 429 }) });
		await syncFeed(db, (await getFeed(db, f.id))!, { now, fetcher });
		const items = await listItems(db, {});
		expect(items.map((i) => [i.title, !!i.readAt])).toEqual([
			['new', true],
			['old', true]
		]);
	});
});

describe('markAllRead and markManyUnread', () => {
	it('marks only matching unread entries and can undo them', async () => {
		const f1 = await addFeed(db, 'https://a.example/feed.xml', {
			now,
			fetcher: fakeFetch({
				'https://a.example/feed.xml': rss([
					{ guid: 'a1', date: '2026-10-19T00:00:00Z' },
					{ guid: 'a2', date: '2026-10-18T00:00:00Z' }
				])
			})
		});
		const f2 = await addFeed(db, 'https://b.example/feed.xml', {
			now,
			fetcher: fakeFetch({
				'https://b.example/feed.xml': rss([{ guid: 'b1', date: '2026-10-19T00:00:00Z' }])
			})
		});

		const ids = await markAllRead(db, { feedId: f1.id }, now);
		expect(ids).toHaveLength(2);
		expect(await listItems(db, { unreadOnly: true, feedId: f1.id })).toHaveLength(0);
		expect(await listItems(db, { unreadOnly: true, feedId: f2.id })).toHaveLength(1);

		await markManyUnread(db, ids);
		expect(await listItems(db, { unreadOnly: true, feedId: f1.id })).toHaveLength(2);
	});
});

describe('brokenFeedCount', () => {
	const url = 'https://blog.example/feed.xml';
	const at = (hours: number) => new Date(now.getTime() + hours * 60 * 60_000);

	it('ignores healthy feeds and 1-2 transient errors, flags 3+ consecutive errors, and clears on recovery', async () => {
		const pages: Record<string, string | number> = { [url]: rss([]) };
		const fetcher = fakeFetch(pages);
		const f = await addFeed(db, url, { now, fetcher });

		// Healthy feed.
		expect(await brokenFeedCount(db)).toBe(0);

		// 1-2 transient errors do not trigger the indicator.
		pages[url] = 500;
		await syncFeed(db, (await getFeed(db, f.id))!, { now: at(1), fetcher });
		expect(await brokenFeedCount(db)).toBe(0);
		await syncFeed(db, (await getFeed(db, f.id))!, { now: at(2), fetcher });
		expect(await brokenFeedCount(db)).toBe(0);

		// 3rd consecutive error marks it broken, and 4th keeps it broken.
		await syncFeed(db, (await getFeed(db, f.id))!, { now: at(3), fetcher });
		expect(await brokenFeedCount(db)).toBe(1);
		await syncFeed(db, (await getFeed(db, f.id))!, { now: at(4), fetcher });
		expect(await brokenFeedCount(db)).toBe(1);

		// Recovery clears it.
		pages[url] = 304;
		await syncFeed(db, (await getFeed(db, f.id))!, { now: at(5), fetcher });
		expect(await brokenFeedCount(db)).toBe(0);

		// 1-2 new errors after recovery are still treated as transient.
		pages[url] = 502;
		await syncFeed(db, (await getFeed(db, f.id))!, { now: at(6), fetcher });
		await syncFeed(db, (await getFeed(db, f.id))!, { now: at(7), fetcher });
		expect(await brokenFeedCount(db)).toBe(0);

		// 3rd error after recovery flags it again.
		await syncFeed(db, (await getFeed(db, f.id))!, { now: at(8), fetcher });
		expect(await brokenFeedCount(db)).toBe(1);
	});
});

describe('video durations', () => {
	const feedUrl = 'https://www.youtube.com/feeds/videos.xml?channel_id=UC1';
	const ytRss = (entries: { guid: string; link: string; date: string }[]) => `<?xml version="1.0"?>
<rss version="2.0"><channel><title>Channel</title><link>https://www.youtube.com/@c</link>
${entries.map((e) => `<item><title>${e.guid}</title><link>${e.link}</link><guid>${e.guid}</guid><pubDate>${new Date(e.date).toUTCString()}</pubDate></item>`).join('')}
</channel></rss>`;

	it('batch-fetches YouTube video durations for new items and skips already-stored items', async () => {
		const ytCalls: string[] = [];
		let feedBody = ytRss([
			{ guid: 'v1', link: 'https://www.youtube.com/watch?v=vid1', date: '2026-10-19T00:00:00Z' },
			{ guid: 'v2', link: 'https://youtu.be/vid2', date: '2026-10-18T00:00:00Z' },
			{ guid: 'live', link: 'https://www.youtube.com/live/vid3', date: '2026-10-17T00:00:00Z' },
			{ guid: 'post', link: 'https://blog.example/post', date: '2026-10-16T00:00:00Z' }
		]);
		const durations: Record<string, string> = {
			vid1: 'PT10M5S',
			vid2: 'PT1H2M',
			vid3: 'P0D',
			vid4: 'PT45S'
		};
		const fetcher: Fetch = async (input) => {
			const url = String(input);
			if (url === feedUrl) return new Response(feedBody);
			if (url.startsWith('https://www.googleapis.com/youtube/v3/videos')) {
				ytCalls.push(url);
				const ids = new URL(url).searchParams.get('id')?.split(',') ?? [];
				return Response.json({
					items: ids
						.filter((id) => id in durations)
						.map((id) => ({ id, contentDetails: { duration: durations[id] } }))
				});
			}
			return new Response('nope', { status: 404 });
		};

		const f = await addFeed(db, feedUrl, { now, fetcher, youtubeKey: 'k' });
		expect(ytCalls).toEqual([
			'https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=vid1,vid2,vid3&key=k'
		]);
		expect((await listItems(db, {})).map((i) => [i.title, i.duration])).toEqual([
			['v1', 605],
			['v2', 3720],
			['live', null],
			['post', null]
		]);

		// Re-syncing an unchanged feed makes zero YouTube API calls.
		await syncFeed(db, (await getFeed(db, f.id))!, { now, fetcher, youtubeKey: 'k' });
		expect(ytCalls).toHaveLength(1);

		// When one new video arrives, only its ID is queried.
		feedBody = ytRss([
			{ guid: 'v4', link: 'https://www.youtube.com/watch?v=vid4', date: '2026-10-20T00:00:00Z' },
			{ guid: 'v1', link: 'https://www.youtube.com/watch?v=vid1', date: '2026-10-19T00:00:00Z' }
		]);
		await syncFeed(db, (await getFeed(db, f.id))!, { now, fetcher, youtubeKey: 'k' });
		expect(ytCalls).toEqual([
			'https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=vid1,vid2,vid3&key=k',
			'https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=vid4&key=k'
		]);
		expect((await listItems(db, {}))[0]).toMatchObject({ title: 'v4', duration: 45 });
	});

	it('chunks YouTube API lookups at 50 IDs', async () => {
		const ytCalls: string[] = [];
		const entries = Array.from({ length: 55 }, (_, i) => ({
			guid: `g${i}`,
			link: `https://www.youtube.com/watch?v=id${i}`,
			date: '2026-10-19T00:00:00Z'
		}));
		const fetcher: Fetch = async (input) => {
			const url = String(input);
			if (url === feedUrl) return new Response(ytRss(entries));
			if (url.startsWith('https://www.googleapis.com/youtube/v3/videos')) {
				ytCalls.push(url);
				const ids = new URL(url).searchParams.get('id')?.split(',') ?? [];
				return Response.json({
					items: ids.map((id) => ({ id, contentDetails: { duration: 'PT1M' } }))
				});
			}
			return new Response('nope', { status: 404 });
		};
		await addFeed(db, feedUrl, { now, fetcher, youtubeKey: 'k' });
		expect(ytCalls).toHaveLength(2);
		expect(new URL(ytCalls[0]).searchParams.get('id')?.split(',')).toHaveLength(50);
		expect(new URL(ytCalls[1]).searchParams.get('id')?.split(',')).toHaveLength(5);
		const stored = await db.select().from(item);
		expect(stored).toHaveLength(55);
		expect(stored.every((i) => i.duration === 60)).toBe(true);
	});

	it('stores items with null durations when the YouTube API fails', async () => {
		const feedBody = ytRss([
			{ guid: 'v1', link: 'https://www.youtube.com/watch?v=vid1', date: '2026-10-19T00:00:00Z' }
		]);
		const fetcher: Fetch = async (input) => {
			if (String(input) === feedUrl) return new Response(feedBody);
			return new Response('quota exceeded', { status: 403 });
		};
		await addFeed(db, feedUrl, { now, fetcher, youtubeKey: 'k' });
		expect((await listItems(db, {})).map((i) => [i.title, i.duration])).toEqual([['v1', null]]);
	});

	it('skips the YouTube API when no key is configured', async () => {
		const asked: string[] = [];
		const feedBody = ytRss([
			{ guid: 'v1', link: 'https://www.youtube.com/watch?v=vid1', date: '2026-10-19T00:00:00Z' }
		]);
		const fetcher: Fetch = async (input) => {
			asked.push(String(input));
			return new Response(feedBody);
		};
		await addFeed(db, feedUrl, { now, fetcher });
		expect(asked).toEqual([feedUrl]);
		expect((await listItems(db, {})).map((i) => [i.title, i.duration])).toEqual([['v1', null]]);
	});
});
