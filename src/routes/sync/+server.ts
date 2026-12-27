import { error, json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { syncDue } from '#lib/server/feeds.ts';
import { pushUnread } from '#lib/server/push.ts';
import type { RequestHandler } from './$types';

/** Compares secrets without leaking where they differ (or their length) through timing. */
async function safeEqual(a: string, b: string) {
	const enc = new TextEncoder();
	const [ha, hb] = await Promise.all([
		crypto.subtle.digest('SHA-256', enc.encode(a)),
		crypto.subtle.digest('SHA-256', enc.encode(b))
	]);
	const x = new Uint8Array(ha);
	const y = new Uint8Array(hb);
	let diff = 0;
	for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
	return diff === 0;
}

/** The cron (worker/entry.js): fetches the feeds that are due, then updates the icon badges. */
export const POST: RequestHandler = async ({ request, locals }) => {
	const secret = request.headers.get('x-cron-secret') ?? '';
	if (!env.CRON_SECRET || !(await safeEqual(secret, env.CRON_SECRET))) error(404);
	const results = await syncDue(locals.db, { youtubeKey: env.YOUTUBE_API_KEY });
	const pushed =
		env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.APP_ORIGIN
			? await pushUnread(locals.db, {
					publicKey: env.VAPID_PUBLIC_KEY,
					privateKey: env.VAPID_PRIVATE_KEY,
					subject: env.APP_ORIGIN
				})
			: [];
	return json([
		...results.map((r) => `${r.feed}: ${r.status}${r.itemsAdded ? ` +${r.itemsAdded}` : ''}`),
		...pushed
	]);
};
