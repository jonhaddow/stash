// RSS 2.0, RSS 1.0 (RDF) and Atom, read with regular expressions rather than an
// XML library: Workers' free plan allows about 10 ms of CPU per run, and this
// only needs a few fields from each entry. Also finds a page's feed, title and image.

export type ParsedItem = {
	guid: string;
	url: string;
	title: string;
	publishedAt: string | null;
	image: string | null;
};
export type ParsedFeed = { title: string; siteUrl: string | null; items: ParsedItem[] };

const ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' '
};

/** XML/HTML entity decoding (named and numeric) in one pass. */
export function decodeEntities(raw: string) {
	return raw.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
		if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m;
		const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1));
		return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
	});
}

/** Text with CDATA unwrapped, tags dropped, entities decoded and space collapsed. */
export function text(raw: string) {
	return decodeEntities(raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, ''))
		.replace(/\s+/g, ' ')
		.trim();
}

const MAX_ITEMS = 500;

/** Finds the next complete `<tag ...>...</tag>` span in a lowercased string. */
function nextTagSpan(lower: string, tag: string, pos: number) {
	const open = `<${tag}`;
	const close = `</${tag}>`;
	for (;;) {
		const start = lower.indexOf(open, pos);
		if (start === -1) return null;
		const next = lower[start + open.length];
		if (next !== '>' && next !== ' ' && next !== '\n' && next !== '\r' && next !== '\t') {
			pos = start + open.length;
			continue;
		}
		const gt = lower.indexOf('>', start + open.length);
		if (gt === -1) return null;
		if (lower[gt - 1] === '/') {
			pos = gt + 1;
			continue;
		}
		const end = lower.indexOf(close, gt + 1);
		if (end === -1) return null;
		return { start, innerStart: gt + 1, innerEnd: end, end: end + close.length };
	}
}

/** Extracts complete `<tag>...</tag>` blocks with linear scanning (avoids regex backtracking). */
function extractBlocks(xml: string, tag: string): { head: string; blocks: string[] } {
	const lower = xml.toLowerCase();
	const blocks: string[] = [];
	let firstStart = -1;
	let pos = 0;
	while (blocks.length < MAX_ITEMS) {
		const span = nextTagSpan(lower, tag, pos);
		if (!span) break;
		if (firstStart === -1) firstStart = span.start;
		blocks.push(xml.slice(span.start, span.end));
		pos = span.end;
	}
	return { head: firstStart === -1 ? xml : xml.slice(0, firstStart), blocks };
}

function firstIn(xml: string, lower: string, tag: string) {
	const span = nextTagSpan(lower, tag.toLowerCase(), 0);
	return span ? xml.slice(span.innerStart, span.innerEnd) : null;
}

/** The contents of the first <tag>, e.g. `title` matches <title> but not <media:title>. */
export function first(xml: string, tag: string) {
	return firstIn(xml, xml.toLowerCase(), tag);
}

/** An attribute from a tag's markup. */
export function attr(tag: string, name: string) {
	const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tag);
	return m ? text(m[2] ?? m[3]) : null;
}

/** Atom's <link href> for the page (rel="alternate", or no rel at all). */
function atomLink(xml: string) {
	for (const [tag] of xml.matchAll(/<link\b[^>]*>/gi)) {
		const rel = attr(tag, 'rel');
		const href = attr(tag, 'href');
		if (href && (!rel || rel === 'alternate')) return href;
	}
	return null;
}

export function isoDate(raw: string | null) {
	if (!raw) return null;
	const t = Date.parse(text(raw));
	return Number.isNaN(t) ? null : new Date(t).toISOString();
}

function absolute(url: string, base: string) {
	try {
		return new URL(url, base).href;
	} catch {
		return null;
	}
}

/** An https image URL (the CSP allows no others), made absolute. */
function imageUrl(raw: string | null, base: string) {
	const url = raw ? absolute(raw, base) : null;
	return url?.startsWith('https:') ? url : null;
}

/** The first <img> (raw or HTML-escaped) in document order that isn't a tracking pixel. */
function firstImgMatch(html: string) {
	for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
		if (attr(m[0], 'width') === '1' || attr(m[0], 'height') === '1') continue;
		const src = attr(m[0], 'src');
		if (src) return { index: m.index ?? 0, src };
	}
	return null;
}

/** Finds the first escaped `&lt;img ...&gt;` tag without unescaping the whole block. */
function firstEscapedImgMatch(block: string, lower: string) {
	let pos = 0;
	for (;;) {
		const start = lower.indexOf('&lt;img', pos);
		if (start === -1) return null;
		const next = lower[start + 7];
		if (next !== ' ' && next !== '\n' && next !== '\r' && next !== '\t' && next !== '&') {
			pos = start + 7;
			continue;
		}
		const end = lower.indexOf('&gt;', start + 7);
		if (end === -1) return null;
		const tag = block
			.slice(start, end + 4)
			.replace(/&lt;/g, '<')
			.replace(/&gt;/g, '>')
			.replace(/&quot;/g, '"')
			.replace(/&amp;/g, '&');
		if (attr(tag, 'width') !== '1' && attr(tag, 'height') !== '1') {
			const src = attr(tag, 'src');
			if (src) return { index: start, src };
		}
		pos = end + 4;
	}
}

/**
 * An entry's thumbnail: Media RSS (YouTube, Reddit) or an image enclosure, else
 * the first <img> in its HTML (in CDATA, or escaped, in document order).
 */
function entryImage(block: string, lower: string) {
	for (const [tag, name] of block.matchAll(
		/<(media:thumbnail|media:content|enclosure)\b[^>]*>/gi
	)) {
		const url = attr(tag, 'url');
		if (
			url &&
			(name.toLowerCase() === 'media:thumbnail' ||
				attr(tag, 'type')?.startsWith('image/') ||
				attr(tag, 'medium') === 'image')
		)
			return url;
	}
	const raw = firstImgMatch(block);
	const escaped = firstEscapedImgMatch(block, lower);
	if (raw && escaped) return raw.index <= escaped.index ? raw.src : escaped.src;
	return raw?.src ?? escaped?.src ?? null;
}

/** Whether a response body is a feed rather than a web page. */
export const looksLikeFeed = (body: string) =>
	/<(rss|feed|rdf:RDF)[\s>]/i.test(body.slice(0, 2000));

/** A feed's title, site and entries. Throws if it isn't a feed. */
export function parseFeed(xml: string, feedUrl: string): ParsedFeed {
	if (!looksLikeFeed(xml)) throw new Error('Not an RSS or Atom feed');
	const atom = /<feed[\s>]/i.test(xml.slice(0, 2000));
	const { head, blocks } = extractBlocks(xml, atom ? 'entry' : 'item');
	const headLower = head.toLowerCase();
	// A YouTube channel's uploads without Shorts (its UULF playlist) is titled
	// "Videos" with no page link, so it's named and linked after its channel.
	const author = /<yt:playlistId>UULF/.test(head) ? firstIn(head, headLower, 'author') : null;
	const rawSite = author
		? first(author, 'uri')
		: atom
			? atomLink(head)
			: firstIn(head, headLower, 'link');
	const siteUrl = rawSite ? absolute(text(rawSite), feedUrl) : null;

	const items: ParsedItem[] = [];
	for (const block of blocks) {
		const lower = block.toLowerCase();
		const rawUrl = atom
			? atomLink(block)
			: (firstIn(block, lower, 'link') ?? firstIn(block, lower, 'guid'));
		const url = rawUrl ? absolute(text(rawUrl), siteUrl ?? feedUrl) : null;
		if (!url || !/^https?:/.test(url)) continue;
		const guid = text(firstIn(block, lower, atom ? 'id' : 'guid') ?? '') || url;
		const title = text(firstIn(block, lower, 'title') ?? '') || url;
		const publishedAt = isoDate(
			atom
				? (firstIn(block, lower, 'published') ?? firstIn(block, lower, 'updated'))
				: (firstIn(block, lower, 'pubDate') ?? firstIn(block, lower, 'dc:date'))
		);
		const image = imageUrl(entryImage(block, lower), url);
		items.push({ guid, url, title, publishedAt, image });
	}
	const title = text((author ? first(author, 'name') : firstIn(head, headLower, 'title')) ?? '');
	return { title: title || hostTitle(feedUrl), siteUrl, items };
}

const hostTitle = (url: string) => new URL(url).hostname.replace(/^www\./, '');

/** The feed a web page points to (<link rel="alternate" type="application/rss+xml">). */
export function findFeedLink(html: string, pageUrl: string) {
	for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
		const type = attr(tag, 'type')?.toLowerCase() ?? '';
		const href = attr(tag, 'href');
		if (
			attr(tag, 'rel')?.toLowerCase().split(/\s+/).includes('alternate') &&
			href &&
			/(rss|atom)\+xml/.test(type)
		) {
			const url = absolute(href, pageUrl);
			if (url && /^https?:/.test(url)) return url;
		}
	}
	return null;
}

/** A saved link's title (og:title, else <title>) and image (og:image). */
export function pageInfo(html: string, pageUrl: string) {
	let title: string | null = null;
	let image: string | null = null;
	for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
		const key = attr(tag, 'property') ?? attr(tag, 'name');
		if (!title && (key === 'og:title' || key === 'twitter:title')) title = attr(tag, 'content');
		if (!image && (key === 'og:image' || key === 'twitter:image'))
			image = imageUrl(attr(tag, 'content'), pageUrl);
	}
	if (!title) {
		const raw = first(html, 'title');
		title = raw ? text(raw) || null : null;
	}
	return { title, image };
}
