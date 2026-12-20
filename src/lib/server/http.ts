// Fetching other sites: feeds, and pages for a saved link's title.

export type Fetch = typeof fetch;

/** Workers' fetch, called unbound (`this.fetch` throws "Illegal invocation"). */
export const workersFetch: Fetch = (input, init) => fetch(input, init);

/** Some sites (Reddit especially) refuse requests without a descriptive User-Agent. */
export const USER_AGENT = 'Stash/1.0 (personal feed reader; +https://stash.app.haddow.me)';
const TIMEOUT_MS = 10_000;
/** Big enough for any sensible feed; a page's <head> is well within it. */
const MAX_BYTES = 3_000_000;
const MAX_REDIRECTS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function isPrivateIpv4(host: string) {
	const parts = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
	if (!parts) return false;
	const [a, b] = [Number(parts[1]), Number(parts[2])];
	return (
		a === 0 ||
		a === 10 ||
		a === 127 ||
		(a === 100 && b >= 64 && b <= 127) ||
		(a === 169 && b === 254) ||
		(a === 172 && b >= 16 && b <= 31) ||
		(a === 192 && b === 168) ||
		(a === 198 && (b === 18 || b === 19)) ||
		a >= 224
	);
}

/** True for public http(s) URLs only (blocks loopback, private, link-local, metadata, and IPv6 literals). */
export function isPublicHttpUrl(raw: string): boolean {
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		return false;
	}
	if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
	if (url.username || url.password) return false;
	const host = url.hostname.toLowerCase().replace(/\.+$/, '');
	if (!host || !host.includes('.') || host.startsWith('[')) return false;
	if (
		host === 'localhost' ||
		host.endsWith('.localhost') ||
		host.endsWith('.local') ||
		host.endsWith('.internal')
	)
		return false;
	return !isPrivateIpv4(host);
}

export async function get(fetcher: Fetch, url: string, headers: Record<string, string> = {}) {
	const reqHeaders = {
		'user-agent': USER_AGENT,
		accept:
			'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.8',
		...headers
	};
	let current = url;
	for (let hops = 0; ; hops++) {
		if (!isPublicHttpUrl(current)) throw new Error('Blocked URL');
		const res = await fetcher(current, {
			headers: reqHeaders,
			redirect: 'manual',
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
		const location = res.headers.get('location');
		if (REDIRECT_STATUSES.has(res.status) && location) {
			await res.body?.cancel();
			if (hops >= MAX_REDIRECTS) throw new Error('Too many redirects');
			current = new URL(location, current).href;
			continue;
		}
		if (!res.url) {
			try {
				Object.defineProperty(res, 'url', { value: current });
			} catch {
				// Non-configurable mock response.
			}
		}
		return res;
	}
}

/** A response's text, cut off at MAX_BYTES (or `limit`). */
export async function readText(res: Response, limit = MAX_BYTES) {
	if (!res.body) return '';
	const reader = res.body.getReader();
	const decoder = new TextDecoder();
	let out = '';
	let bytes = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		bytes += value.byteLength;
		out += decoder.decode(value, { stream: true });
		if (bytes >= limit) {
			await reader.cancel();
			break;
		}
	}
	return out + decoder.decode();
}
