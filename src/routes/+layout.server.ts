import { waitUntil } from 'cloudflare:workers';
import { brokenFeedCount, unreadCount } from '#lib/server/feeds.ts';
import { listPositions } from '#lib/server/positions.ts';
import { badgeShown } from '#lib/server/push.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	if (!locals.user) return { user: null, unread: 0, brokenFeeds: 0, positions: {} };
	const [unread, brokenFeeds, positions] = await Promise.all([
		unreadCount(locals.db),
		brokenFeedCount(locals.db),
		listPositions(locals.db)
	]);
	// The page puts this count on the app icon; record it without blocking the load.
	waitUntil(badgeShown(locals.db, unread).catch((e) => console.error('Badge update failed', e)));
	return {
		user: { name: locals.user.name, email: locals.user.email },
		unread,
		brokenFeeds,
		positions
	};
};
