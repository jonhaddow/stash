import { describe, expect, it } from 'vitest';
import { isHackerNewsletter, parseHackerNewsletter } from './hacker-newsletter.ts';

const escape = (s: string) =>
	s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const issueHtml = `<!DOCTYPE html><html><body>
<p>Quote //Author</p>
<h2><span>#</span>Favorites</h2>
<p><a href="https://go.metrelay.com/c?v=2&amp;d=abc" title="sponsor.example">Ad title</a> //sponsor <span>sponsored</span></p>
<p><a href="https://github.com/lostfnm/hotd0g?utm_source=hackernewsletter&amp;utm_medium=email&amp;utm_term=fav#readme" title="Votes: 2509 Comments: 1278">iOS zero-day &amp; more</a><br/><span>//github <a href="http://news.ycombinator.com/item?id=50906571&amp;utm_term=comment">comments<span>&rarr;</span></a></span></p>
<p><a href='https://news.ycombinator.com/item?id=50927980&amp;utm_source=hackernewsletter' title='Votes: 2447 Comments: 1031'>Tell HN: Canada&#39;s Bill C-22</a></p>
<h2><span>#</span>Classifieds</h2>
<p><a href="https://ad.example/?utm_source=hnn" title="ad.example">Buy my SaaS</a></p>
<h2><span>#</span>Watching</h2>
<p><a href="https://www.youtube.com/watch?v=1Lka-hNXP74&amp;utm_source=hackernewsletter&amp;utm_term=watching" title="Votes: 300 Comments: 50">Rtings TV test</a> <a href="http://news.ycombinator.com/item?id=50912948&amp;utm_term=comment">comments&rarr;</a></p>
<p><a href="https://no-comments.example/post?utm_source=hackernewsletter" title="Votes: 42 Comments: 0">No comments link</a></p>
<p>You're among 68,914 others. <a href="https://buttondown.com/unsubscribe">Unsubscribe</a></p>
</body></html>`;

const FEED = `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0"><channel><title>Hacker Newsletter</title>
<item><title>Hacker Newsletter #822</title><pubDate>Fri, 18 Dec 2026 12:00:00 +0000</pubDate><description>${escape(issueHtml)}</description></item>
<item><title>Hacker Newsletter #821</title><pubDate>Fri, 11 Dec 2026 12:00:00 +0000</pubDate><description>${escape(
	`<p><a href="https://github.com/lostfnm/hotd0g?utm_source=hackernewsletter" title="Votes: 10 Comments: 2">Duplicate link</a> <a href="http://news.ycombinator.com/item?id=50906571&amp;utm_term=comment">comments&rarr;</a></p>
<p><a href="https://example.org/older?ref=hn&amp;gclid=xyz" title="Votes: 99 Comments: 12">Older story</a></p>`
)}</description></item>
<item><title>Truncated #820</title><description>&lt;p&gt;&lt;a href=&quot;https://cut.example/&quot; title=&quot;Votes: 1&quot;&gt;Cut off`;

describe('isHackerNewsletter', () => {
	it('matches buttondown.com and buttondown.email rss urls', () => {
		expect(isHackerNewsletter('https://buttondown.com/hacker-newsletter/rss')).toBe(true);
		expect(isHackerNewsletter('https://buttondown.com/hacker-newsletter/rss/')).toBe(true);
		expect(isHackerNewsletter('https://buttondown.email/hacker-newsletter/rss')).toBe(true);
		expect(isHackerNewsletter('https://buttondown.com/other/rss')).toBe(false);
		expect(isHackerNewsletter('https://buttondown.com/hacker-newsletter')).toBe(false);
		expect(isHackerNewsletter('not a url')).toBe(false);
	});
});

describe('parseHackerNewsletter', () => {
	it('prefers the HN item URL, falls back to the article URL, skips ads/dups, and keeps order', () => {
		const parsed = parseHackerNewsletter(FEED);
		expect(parsed.title).toBe('Hacker Newsletter');
		expect(parsed.siteUrl).toBe('https://buttondown.com/hacker-newsletter');
		expect(parsed.items).toEqual([
			{
				guid: 'https://news.ycombinator.com/item?id=50906571',
				url: 'https://news.ycombinator.com/item?id=50906571',
				title: 'iOS zero-day & more',
				publishedAt: '2026-12-18T12:00:00.000Z',
				image: null
			},
			{
				guid: 'https://news.ycombinator.com/item?id=50927980',
				url: 'https://news.ycombinator.com/item?id=50927980',
				title: "Tell HN: Canada's Bill C-22",
				publishedAt: '2026-12-18T11:59:59.000Z',
				image: null
			},
			{
				guid: 'https://news.ycombinator.com/item?id=50912948',
				url: 'https://news.ycombinator.com/item?id=50912948',
				title: 'Rtings TV test',
				publishedAt: '2026-12-18T11:59:58.000Z',
				image: null
			},
			{
				guid: 'https://no-comments.example/post',
				url: 'https://no-comments.example/post',
				title: 'No comments link',
				publishedAt: '2026-12-18T11:59:57.000Z',
				image: null
			},
			{
				guid: 'https://example.org/older?ref=hn',
				url: 'https://example.org/older?ref=hn',
				title: 'Older story',
				publishedAt: '2026-12-11T12:00:00.000Z',
				image: null
			}
		]);
	});

	it('does not double-decode escaped HTML inside titles', () => {
		const xml = `<rss><channel><item><pubDate>Fri, 18 Dec 2026 12:00:00 +0000</pubDate><description>&lt;a href=&quot;https://a.example/&quot; title=&quot;Votes: 12 Comments: 3&quot;&gt;Use &amp;lt;div&amp;gt; tags&lt;/a&gt;</description></item></channel></rss>`;
		expect(parseHackerNewsletter(xml).items[0]?.title).toBe('Use <div> tags');
	});

	it('refuses non-feeds', () => {
		expect(() => parseHackerNewsletter('<!doctype html><html></html>')).toThrow(
			'Not an RSS or Atom feed'
		);
	});
});
