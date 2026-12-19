// Hacker Newsletter's RSS feed (Buttondown) puts a whole weekly issue's HTML in
// each <item>. This unpacks each issue into individual entries so every link is a
// normal feed item. Sponsors, classifieds and footer links are skipped: only real
// HN entries carry `title="Votes: N ..."`.
import { TRACKING } from './saved.ts';
import { first, isoDate, looksLikeFeed, text, type ParsedFeed, type ParsedItem } from './parse.ts';

/** Enough of the feed for ~3 weekly issues (~3 ms CPU); the full feed is 30 issues, >2 MB. */
export const HN_MAX_BYTES = 250_000;

const SITE_URL = 'https://buttondown.com/hacker-newsletter';
const TITLE_VOTES_RE = /\btitle\s*=\s*(?:"Votes:\s*\d|'Votes:\s*\d)/i;
const HREF_RE = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i;

/** Whether a feed URL is Hacker Newsletter's Buttondown RSS feed. */
export function isHackerNewsletter(url: string) {
	const u = URL.parse(url);
	return (
		!!u &&
		(u.hostname === 'buttondown.com' || u.hostname === 'buttondown.email') &&
		/^\/hacker-newsletter\/rss\/?$/.test(u.pathname)
	);
}

const XML_ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'"
};

/** One pass of XML unescaping, so `&amp;lt;` stays `&lt;` instead of double-decoding. */
function unescapeXml(raw: string) {
	return raw.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e: string) => {
		if (e[0] !== '#') return XML_ENTITIES[e.toLowerCase()] ?? m;
		const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1));
		return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
	});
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

		// Buttondown serves escaped HTML in <description>; handle raw CDATA too.
		const escaped = !desc.trimStart().startsWith('<![CDATA[') && desc.includes('&lt;a ');
		const open = escaped ? '&lt;a ' : '<a ';
		const gt = escaped ? '&gt;' : '>';
		const close = escaped ? '&lt;/a&gt;' : '</a>';
		let a = 0;
		let idx = 0;
		while ((a = desc.indexOf(open, a)) !== -1) {
			const tagEnd = desc.indexOf(gt, a + open.length);
			if (tagEnd === -1) break;
			const closeStart = desc.indexOf(close, tagEnd + gt.length);
			if (closeStart === -1) break;
			const rawAttrs = desc.slice(a + open.length, tagEnd);
			if (rawAttrs.includes('Votes:')) {
				const attrs = escaped ? unescapeXml(rawAttrs) : rawAttrs;
				if (TITLE_VOTES_RE.test(attrs)) {
					const hrefMatch = HREF_RE.exec(attrs);
					const href = hrefMatch ? text(hrefMatch[1] ?? hrefMatch[2]) : null;
					const url = href ? cleanEntryUrl(href) : null;
					if (url && !seen.has(url)) {
						seen.add(url);
						const rawInner = desc.slice(tagEnd + gt.length, closeStart);
						const inner = escaped ? unescapeXml(rawInner) : rawInner;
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
			a = closeStart + close.length;
		}
	}
	return { title: 'Hacker Newsletter', siteUrl: SITE_URL, items };
}
