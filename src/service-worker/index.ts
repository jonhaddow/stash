// Service worker: makes Stash quick to open. It caches only the built app's
// code, CSS and font (their names change with every build, so they can't go
// stale); pages and data always come from the network, so lists are fresh.
import { version } from '$app/env';
import { immutable } from '$app/manifest';
import { self } from '$app/service-worker';

const CACHE = `app-${version}`;
const BUILT = new Set(immutable.map((f) => new URL(f.path, self.location.origin).pathname));

self.addEventListener('install', () => self.skipWaiting());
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
	const url = new URL(event.request.url);
	if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
	if (!BUILT.has(url.pathname)) return;
	// Kept the first time each is used.
	event.respondWith(
		(async () => {
			const cache = await caches.open(CACHE);
			const hit = await cache.match(event.request);
			if (hit) return hit;
			const response = await fetch(event.request);
			if (response.ok) event.waitUntil(cache.put(event.request, response.clone()));
			return response;
		})()
	);
});

async function setBadge(count: number) {
	const nav = self.navigator as {
		setAppBadge?(n: number): Promise<void>;
		clearAppBadge?(): Promise<void>;
	};
	try {
		if (count > 0) await nav.setAppBadge?.(count);
		else await nav.clearAppBadge?.();
	} catch {
		// Badging isn't supported everywhere.
	}
}

// The unread count, pushed by the cron after each sync (push.ts). iOS needs a
// notification for every push; one tag means each replaces the last.
self.addEventListener('push', (event) => {
	const data = (event.data?.json() ?? {}) as { unread?: number };
	const unread = data.unread ?? 0;
	event.waitUntil(
		Promise.all([
			setBadge(unread),
			self.registration.showNotification(`${unread} unread in Stash`, {
				tag: 'unread',
				silent: true
			})
		])
	);
});

self.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const url = new URL('/', self.location.origin).href;
	event.waitUntil(
		(async () => {
			const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
			const open = windows.find(
				(w: { url: string }) => new URL(w.url).origin === self.location.origin
			);
			if (open) {
				try {
					// Navigate first: focusing fires the layout's version check, whose
					// reload would cancel the navigation.
					const client = open.url === url ? open : await open.navigate(url);
					return await (client ?? open).focus();
				} catch {
					return self.clients.openWindow(url);
				}
			}
			return self.clients.openWindow(url);
		})()
	);
});
