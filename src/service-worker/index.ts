// Service worker: makes Stash open quickly, and open at all without signal.
// - The built app's code, CSS and font are kept when it installs (their names
//   change with every build, so they can't go stale).
// - Pages and their data come from the network when it answers in time, and
//   are kept; with no signal, or a slow one, the last copy is shown instead,
//   and the layout reloads the data when the app is next opened.
// Both live in one cache per build: a kept page names that build's files.
import { version } from '$app/env';
import { immutable } from '$app/manifest';
import { self } from '$app/service-worker';

const CACHE = `app-${version}`;
const BUILT = immutable.map((f) => new URL(f.path, self.location.origin).pathname);
const BUILT_SET = new Set(BUILT);
/** How long a page waits for the network before showing its last copy. */
const PATIENCE_MS = 3000;

self.addEventListener('install', (event) =>
	event.waitUntil(
		(async () => {
			const cache = await caches.open(CACHE);
			await cache.addAll(BUILT);
			await self.skipWaiting();
		})()
	)
);
self.addEventListener('activate', (event) =>
	event.waitUntil(
		(async () => {
			// Earlier builds' files are gone from the server too.
			for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
			await self.clients.claim();
		})()
	)
);

self.addEventListener('fetch', (event) => {
	const { request } = event;
	const url = new URL(request.url);
	if (request.method !== 'GET' || url.origin !== self.location.origin) return;
	if (BUILT_SET.has(url.pathname)) event.respondWith(fromCache(request));
	else if (request.mode === 'navigate' || url.pathname.endsWith('/__data.json'))
		event.respondWith(fromNetwork(request, event));
});

async function fromCache(request: Request) {
	const cache = await caches.open(CACHE);
	const hit = await cache.match(request);
	if (hit) return hit;
	const response = await fetch(request);
	if (response.ok) await cache.put(request, response.clone());
	return response;
}

/** The network's answer, or the last copy if it fails or keeps us waiting. */
async function fromNetwork(request: Request, event: FetchEvent) {
	const cache = await caches.open(CACHE);
	const network = fetch(request).then((response) => {
		// Redirects (to sign in, or after /save) are left out: navigations get them opaque.
		if (response.ok && !response.redirected) event.waitUntil(cache.put(request, response.clone()));
		return response;
	});
	const late = new Promise<undefined>((resolve) => setTimeout(resolve, PATIENCE_MS));
	const first = await Promise.race([network.catch(() => undefined), late]);
	if (first) return first;
	return (await cache.match(request)) ?? network;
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
