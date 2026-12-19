// Hacker Newsletter's RSS feed (Buttondown) puts a whole weekly issue's HTML in
// each <item>. This unpacks each issue into individual entries pointing at the HN
// thread (falling back to the article URL if there's no comments link), so they
// open in Hack on the phone. Sponsors, classifieds and footer links are skipped:
// only real HN entries carry `title="Votes: N ..."`.
import { hackUrl } from '../kind.ts';
import { TRACKING } from './saved.ts';
import {
	decodeEntities,
	first,
	isoDate,
	looksLikeFeed,
	text,
	type ParsedFeed,
	type ParsedItem
} from './parse.ts';

/** Enough of the feed for ~3 weekly issues (~3 ms CPU); the full feed is 30 issues, >2 MB. */
export const HN_MAX_BYTES = 250_000;

const SITE_URL = 'https://buttondown.com/hacker-newsletter';
const TITLE_VOTES_RE = /\btitle\s*=\s*(?:"Votes:\s*\d|'Votes:\s*\d)/i;
const HREF_RE = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i;
const HN_ITEM_RE = /https?:\/\/news\.ycombinator\.com\/item\?id=(\d+)/i;

/** Whether a feed URL is Hacker Newsletter's Buttondown RSS feed. */
export function isHackerNewsletter(url: string) {
	const u = URL.parse(url);
	return (
		!!u &&
		(u.hostname === 'buttondown.com' || u.hostname === 'buttondown.email') &&
		/^\/hacker-newsletter\/rss\/?$/.test(u.pathname)
	);
}

function cleanEntryUrl(raw: string) {
	const u = URL.parse(raw, SITE_URL);
	if (!u || (u.protocol !== 'https:' && u.protocol !== 'http:')) return null;
	u.hash = '';
	for (const key of [...u.searchParams.keys()]) if (TRACKING.test(key)) u.searchParams.delete(key);
	return u.href;
}

/**
 * Unpacks Hacker Newsletter's RSS into one entry per HN link. Scans complete
 * `<item>` blocks only (so a response cut off at `HN_MAX_BYTES` still parses)
 * and only unescapes matched anchors to stay inside Workers' CPU limit.
 * Each entry in an issue steps 1 s earlier so newest-first keeps newsletter order.
 */
export function parseHackerNewsletter(xml: string): ParsedFeed {
	if (!looksLikeFeed(xml)) throw new Error('Not an RSS or Atom feed');
	const items: ParsedItem[] = [];
	const seen = new Set<string>();
	const now = Date.now();
	let pos = 0;
	for (;;) {
		const start = xml.indexOf('<item', pos);
		if (start === -1) break;
		const next = xml[start + 5];
		if (next !== '>' && next !== ' ' && next !== '\n' && next !== '\r' && next !== '\t') {
			pos = start + 5;
			continue;
		}
		const end = xml.indexOf('</item>', start);
		if (end === -1) break;
		pos = end + 7;

		const block = xml.slice(start, end);
		const desc = first(block, 'description');
		if (!desc) continue;
		const published = isoDate(first(block, 'pubDate') ?? first(block, 'dc:date'));
		const baseTime = published ? Date.parse(published) : now;

		// Buttondown serves XML-escaped HTML in <description>.
		let a = 0;
		let idx = 0;
		while ((a = desc.indexOf('&lt;a ', a)) !== -1) {
			const tagEnd = desc.indexOf('&gt;', a + 6);
			if (tagEnd === -1) break;
			const closeStart = desc.indexOf('&lt;/a&gt;', tagEnd + 4);
			if (closeStart === -1) break;
			const rawAttrs = desc.slice(a + 6, tagEnd);
			if (rawAttrs.includes('Votes:')) {
				const attrs = decodeEntities(rawAttrs);
				if (TITLE_VOTES_RE.test(attrs)) {
					const hrefMatch = HREF_RE.exec(attrs);
					const href = hrefMatch ? text(hrefMatch[1] ?? hrefMatch[2]) : null;
					const articleUrl = href ? cleanEntryUrl(href) : null;
					if (articleUrl) {
						// Prefer the HN item URL (already on self-posts, else in the trailing comments link).
						const paraEnd = desc.indexOf('&lt;/p&gt;', closeStart + 10);
						const nextVotes = desc.indexOf('Votes:', closeStart + 10);
						const afterEnd = Math.min(
							paraEnd === -1 ? desc.length : paraEnd,
							nextVotes === -1 ? desc.length : nextVotes
						);
						const after = desc.slice(closeStart + 10, afterEnd);
						const hnId =
							hackUrl(articleUrl)?.replace('hack://item?id=', '') ?? HN_ITEM_RE.exec(after)?.[1];
						const url = hnId ? `https://news.ycombinator.com/item?id=${hnId}` : articleUrl;
						if (!seen.has(url)) {
							seen.add(url);
							const inner = decodeEntities(desc.slice(tagEnd + 4, closeStart));
							items.push({
								guid: url,
								url,
								title: text(inner) || url,
								publishedAt: new Date(baseTime - idx * 1000).toISOString(),
								image: null
							});
							idx++;
						}
					}
				}
			}
			a = closeStart + 10;
		}
	}
	return { title: 'Hacker Newsletter', siteUrl: SITE_URL, items };
}
