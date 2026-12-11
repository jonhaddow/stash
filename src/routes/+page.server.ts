import { sourceOf } from '#lib/feed-url.ts';
import { kindParam, orderOf } from '#lib/kind.ts';
import { PAGE, listFeeds, listItems, markAllRead, markManyUnread } from '#lib/server/feeds.ts';
import { itemActions } from '#lib/server/item-actions.ts';
import type { Actions, PageServerLoad } from './$types';

const GROUPS = ['Reddit', 'YouTube', 'Other'] as const;

function parseFeedId(raw: string | null) {
	return raw && /^\d+$/.test(raw) ? Number(raw) : undefined;
}

export const load: PageServerLoad = async ({ locals, url, cookies }) => {
	const kind = kindParam(url.searchParams);
	// Unread ones by default; ?all=1 shows read ones too.
	const unreadOnly = url.searchParams.get('all') !== '1';
	const order = orderOf(cookies.get('order-feeds'));
	const from = url.searchParams.get('from');
	const feedId = parseFeedId(url.searchParams.get('feed'));
	const [feeds, items] = await Promise.all([
		listFeeds(locals.db),
		listItems(locals.db, { feedId, kind, unreadOnly, order, from })
	]);
	const feedGroups = GROUPS.map((name) => ({
		name,
		feeds: feeds.filter((f) => sourceOf(f.url, f.siteUrl) === name)
	})).filter((g) => g.feeds.length);
	const activeFeed = feedId !== undefined ? (feeds.find((f) => f.id === feedId) ?? null) : null;
	return {
		kind,
		unreadOnly,
		order,
		paged: !!from,
		hasFeeds: feeds.length > 0,
		feedGroups,
		activeFeed,
		items,
		more: items.length === PAGE ? items.at(-1)!.publishedAt : null
	};
};

export const actions: Actions = {
	...itemActions,
	markAllRead: async ({ request, locals }) => {
		const form = await request.formData();
		const rawKind = String(form.get('kind') ?? '');
		const kind = rawKind === 'article' || rawKind === 'video' ? rawKind : null;
		const feedId = parseFeedId(String(form.get('feed') ?? ''));
		const ids = await markAllRead(locals.db, { feedId, kind });
		return { ids };
	},
	undoMarkAllRead: async ({ request, locals }) => {
		const form = await request.formData();
		const ids = String(form.get('ids') ?? '')
			.split(',')
			.map(Number)
			.filter((n) => Number.isInteger(n) && n > 0);
		if (ids.length) await markManyUnread(locals.db, ids);
		return { undone: true };
	}
};
