// Service worker: makes Stash open quickly, and open at all without signal.
// - The built app's code, CSS and font are kept when it installs (their names
//   change with every build, so they can't go stale).
// - Pages and their data are kept as they load. A page whose network fails,
//   or takes over 3s, shows its last copy; the layout reloads the data when
//   the app is next brought back. Data alone falls back only when the network
//   fails: a slow reload after a swipe mustn't bring back the list before it.
// - Each data load also refreshes its page's copy, so a kept page is as recent
//   as the last list seen, not the last cold start.
// All of it lives in one cache per build: a kept page names that build's files.
import { version } from '$app/env';
import { immutable } from '$app/manifest';
import { self } from '$app/service-worker';

const CACHE = `app-${version}`;
const BUILT = new Set(immutable.map((f) => new URL(f.path, self.location.origin).pathname));
const DATA = '/__data.json';
/** How long a page waits for the network before showing its last copy. */
const PATIENCE_MS = 3000;

self.addEventListener('install', (event) =>
	event.waitUntil(
		(async () => {
			await (await caches.open(CACHE)).addAll([...BUILT]);
			await self.skipWaiting();
		})()
	)
);
self.addEventListener('activate', (event) =>
	event.waitUntil(
		(async () => {
			for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
			await self.clients.claim();
		})()
	)
);

self.addEventListener('fetch', (event) => {
	const { request } = event;
	const url = new URL(request.url);
	if (request.method !== 'GET' || url.origin !== self.location.origin) return;
	if (BUILT.has(url.pathname))
		event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request)));
	else if (request.mode === 'navigate') event.respondWith(fromNetwork(request, event, PATIENCE_MS));
	else if (url.pathname.endsWith(DATA)) {
		event.respondWith(fromNetwork(request, event));
		event.waitUntil(refreshPage(url));
	}
});

/** The network's answer, kept; or the last copy if the network fails or takes over `patience` ms. */
async function fromNetwork(request: Request, event: FetchEvent, patience = Infinity) {
	const network = fetch(request).then((response) => {
		event.waitUntil(keep(request, response.clone()));
		return response;
	});
	const late = new Promise<undefined>((resolve) => {
		if (patience < Infinity) setTimeout(resolve, patience);
	});
	const first = await Promise.race([network.catch(() => undefined), late]);
	return first ?? (await caches.match(request, { cacheName: CACHE })) ?? network;
}

/** Keeps a page or its data, but not redirects (to sign in, or after /save). */
async function keep(request: Request | string, response: Response) {
	if (response.ok && !response.redirected) await (await caches.open(CACHE)).put(request, response);
}

/** Fetches and keeps the page a data load belongs to. */
async function refreshPage(data: URL) {
	const page = new URL(data.pathname.slice(0, -DATA.length) || '/', data);
	for (const [name, value] of data.searchParams)
		if (!name.startsWith('x-sveltekit-')) page.searchParams.append(name, value);
	await keep(page.href, await fetch(page).catch(() => Response.error()));
}

// The unread count, pushed by the cron after each sync (push.ts). iOS needs a
// notification for every push; one tag means each replaces the last.
self.addEventListener('push', (event) => {
	const { unread } = event.data!.json() as { unread: number };
	event.waitUntil(
		Promise.all([
			self.navigator.setAppBadge(unread),
			self.registration.showNotification(`${unread} unread in Stash`, {
				tag: 'unread',
				silent: true
			})
		])
	);
});

self.addEventListener('notificationclick', (event) => {
	event.notification.close();
	event.waitUntil(self.clients.openWindow('/'));
});
