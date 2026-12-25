import { beforeEach, describe, expect, it } from 'vitest';
import { testDb } from './test-db.ts';
import { feed, item, pushSubscription } from './db/schema.ts';
import type { DB } from './db/index.ts';
import type { Fetch } from './http.ts';
import { b64url } from '../base64url.ts';
import { badgeShown, pushUnread, subscribe, validPushEndpoint } from './push.ts';

// RFC 8291, appendix A (valid P-256 subscription keys).
const testSubKeys = {
	p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
	auth: 'BTBZMqHH6r4Tts7J_aSIgg'
};

describe('pushUnread', () => {
	let db: DB;
	let keys: { publicKey: string; privateKey: string; subject: string };
	let sent: { url: string; headers: Headers }[];
	let status: number;
	const fetcher: Fetch = (input, init) => {
		sent.push({ url: String(input), headers: new Headers(init?.headers) });
		return Promise.resolve(new Response(null, { status }));
	};

	beforeEach(async () => {
		db = await testDb();
		sent = [];
		status = 201;
		const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
			'sign'
		])) as CryptoKeyPair;
		const raw = new Uint8Array(
			(await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer
		);
		const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
		keys = { publicKey: b64url(raw), privateKey: jwk.d!, subject: 'https://stash.example' };
		await subscribe(db, {
			endpoint: 'https://fcm.googleapis.com/fcm/send/a',
			...testSubKeys
		});
		const [f] = await db
			.insert(feed)
			.values({
				title: 'Blog',
				url: 'https://blog.example/feed',
				createdAt: '2026-10-20T00:00:00Z'
			})
			.returning();
		await db.insert(item).values(
			['a', 'b'].map((guid) => ({
				feedId: f.id,
				guid,
				url: `https://blog.example/${guid}`,
				title: guid,
				kind: 'article' as const,
				publishedAt: '2026-10-20T00:00:00Z'
			}))
		);
	});

	it('sends a changed count once, signed', async () => {
		expect(await pushUnread(db, keys, fetcher)).toEqual(['push: 201']);
		expect(sent[0].url).toBe('https://fcm.googleapis.com/fcm/send/a');
		expect(sent[0].headers.get('authorization')).toMatch(/^vapid t=.+\..+\..+, k=/);
		expect(sent[0].headers.get('topic')).toBe('unread');
		expect(await pushUnread(db, keys, fetcher)).toEqual([]);
		expect(sent).toHaveLength(1);
	});

	it('updates stored keys when re-subscribing the same endpoint', async () => {
		await subscribe(db, {
			endpoint: 'https://fcm.googleapis.com/fcm/send/a',
			p256dh: 'rotated-p256dh',
			auth: 'rotated-auth'
		});
		const rows = await db.select().from(pushSubscription);
		expect(rows).toHaveLength(1);
		expect(rows[0].p256dh).toBe('rotated-p256dh');
		expect(rows[0].auth).toBe('rotated-auth');
	});

	it('sends nothing when all is read', async () => {
		await db.update(item).set({ readAt: '2026-10-20T01:00:00Z' });
		expect(await pushUnread(db, keys, fetcher)).toEqual([]);
	});

	it('forgets a subscription that has gone', async () => {
		status = 410;
		await pushUnread(db, keys, fetcher);
		expect(await db.select().from(pushSubscription)).toEqual([]);
	});

	it('sends the count again once the app has shown another', async () => {
		await pushUnread(db, keys, fetcher);
		await badgeShown(db, 0);
		expect(await pushUnread(db, keys, fetcher)).toEqual(['push: 201']);
		await badgeShown(db, 2);
		expect(await pushUnread(db, keys, fetcher)).toEqual([]);
	});

	it('continues past failing subscriptions without throwing', async () => {
		await subscribe(db, {
			endpoint: 'https://invalid.example/bad',
			...testSubKeys
		});
		const results = await pushUnread(db, keys, fetcher);
		expect(results).toHaveLength(2);
		expect(results).toContain('push: 201');
		expect(results.some((r) => r.startsWith('push: error'))).toBe(true);
	});
});

describe('validPushEndpoint', () => {
	it('allows known HTTPS push services only', () => {
		expect(validPushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
		expect(validPushEndpoint('https://web.push.apple.com/abc')).toBe(true);
		expect(validPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/abc')).toBe(true);
		expect(validPushEndpoint('https://wns2-db5p.notify.windows.com/w/?token=x')).toBe(true);
		expect(validPushEndpoint('http://fcm.googleapis.com/fcm/send/abc')).toBe(false);
		expect(validPushEndpoint('https://storage.googleapis.com/bucket')).toBe(false);
		expect(validPushEndpoint('https://evil.example/push')).toBe(false);
		expect(validPushEndpoint('https://user:pass@fcm.googleapis.com/x')).toBe(false);
		expect(validPushEndpoint(null)).toBe(false);
	});
});
