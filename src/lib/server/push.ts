// Web Push, to keep the app icon's unread count current while the app is closed.
// iOS allows no silent pushes, so the service worker shows a quiet notification
// with each one (Jon has banners and the lock screen off for Stash).
import { buildPushPayload, type VapidKeys } from '@block65/webcrypto-web-push';
import { eq, sql } from 'drizzle-orm';
import { pushSubscription } from './db/schema.ts';
import type { DB } from './db/index.ts';
import { workersFetch, type Fetch } from './http.ts';
import { unreadCount } from './feeds.ts';

export type { VapidKeys };

export type Subscription = { endpoint: string; p256dh: string; auth: string };

/** Push services Apple, Google, Mozilla and Microsoft use; anything else is refused. */
const PUSH_HOSTS = [
	/\.push\.apple\.com$/,
	/^fcm\.googleapis\.com$/,
	/\.push\.services\.mozilla\.com$/,
	/\.notify\.windows\.com$/
];

const PUSH_TIMEOUT_MS = 10_000;

export function validPushEndpoint(endpoint: unknown): endpoint is string {
	if (typeof endpoint !== 'string') return false;
	try {
		const url = new URL(endpoint);
		return (
			url.protocol === 'https:' &&
			!url.username &&
			!url.password &&
			PUSH_HOSTS.some((h) => h.test(url.hostname))
		);
	} catch {
		return false;
	}
}

/** Sends one message. Returns the push service's status (404 or 410: the subscription is gone). */
export async function send(
	sub: Subscription,
	message: { unread: number },
	keys: VapidKeys,
	fetcher: Fetch = workersFetch
) {
	if (!validPushEndpoint(sub.endpoint)) throw new Error('Invalid push endpoint');
	const req = await buildPushPayload(
		{
			data: message,
			// A newer count replaces one not yet delivered.
			options: { ttl: 24 * 3600, topic: 'unread' }
		},
		{ endpoint: sub.endpoint, expirationTime: null, keys: { p256dh: sub.p256dh, auth: sub.auth } },
		keys
	);
	const res = await fetcher(sub.endpoint, {
		...req,
		redirect: 'error',
		signal: AbortSignal.timeout(PUSH_TIMEOUT_MS)
	});
	return res.status;
}

/** Keeps a device's subscription (the Settings page, once notifications are allowed). */
export async function subscribe(db: DB, sub: Subscription) {
	await db
		.insert(pushSubscription)
		.values(sub)
		.onConflictDoUpdate({
			target: pushSubscription.endpoint,
			set: { p256dh: sub.p256dh, auth: sub.auth }
		});
}

/**
 * The app has just set the badge itself (the layout's count, or one changed by a
 * read on the Feeds page), so the next push is only needed once the count changes.
 */
export async function badgeShown(db: DB, unread: number) {
	await db
		.update(pushSubscription)
		.set({ sentUnread: unread })
		.where(sql`${pushSubscription.sentUnread} is not ${unread}`);
}

/**
 * After each sync: sends the unread count to each device whose icon shows a
 * different one. A count of 0 isn't sent (that would be a notification for
 * nothing); opening the app clears the badge.
 */
export async function pushUnread(db: DB, keys: VapidKeys, fetcher: Fetch = workersFetch) {
	const subs = await db.select().from(pushSubscription);
	if (!subs.length) return [];
	const unread = await unreadCount(db);
	const results = [];
	for (const sub of subs) {
		if (!unread || unread === sub.sentUnread) continue;
		try {
			const status = await send(sub, { unread }, keys, fetcher);
			results.push(`push: ${status}`);
			const where = eq(pushSubscription.endpoint, sub.endpoint);
			if (status === 404 || status === 410) await db.delete(pushSubscription).where(where);
			else if (status < 300)
				await db.update(pushSubscription).set({ sentUnread: unread }).where(where);
		} catch (e) {
			results.push(`push: error (${e instanceof Error ? e.name : 'unknown'})`);
		}
	}
	return results;
}
