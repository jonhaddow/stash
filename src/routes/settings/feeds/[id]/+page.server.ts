import { error, fail, redirect } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { orderOf } from '#lib/kind.ts';
import {
	PAGE,
	deleteFeed,
	feedLog,
	getFeed,
	listItems,
	syncFeed,
	updateFeed
} from '#lib/server/feeds.ts';
import { urlWithOptions } from '#lib/server/feed-form.ts';
import { parseId } from '#lib/server/forms.ts';
import { itemActions } from '#lib/server/item-actions.ts';
import type { DB } from '#lib/server/db/index.ts';
import type { Actions, PageServerLoad } from './$types';

function requireFeedId(raw: string) {
	const id = parseId(raw);
	if (!id) error(404, 'No such feed');
	return id;
}

async function requireFeed(db: DB, raw: string) {
	const feed = await getFeed(db, requireFeedId(raw));
	if (!feed) error(404, 'No such feed');
	return feed;
}

export const load: PageServerLoad = async ({ locals, params, url, cookies }) => {
	const feed = await requireFeed(locals.db, params.id);
	// Read ones too: this page is for checking the feed works, and un-reading.
	const order = orderOf(cookies.get('order-feeds'));
	const [log, items] = await Promise.all([
		feedLog(locals.db, feed.id),
		listItems(locals.db, { feedId: feed.id, order, from: url.searchParams.get('from') })
	]);
	return {
		feed,
		log,
		order,
		items,
		more: items.length === PAGE ? items.at(-1)!.publishedAt : null
	};
};

export const actions: Actions = {
	...itemActions,
	edit: async ({ request, locals, params }) => {
		const form = await request.formData();
		const title = String(form.get('title') ?? '').trim();
		if (!title) return fail(400, { error: 'It needs a name' });
		const feed = await requireFeed(locals.db, params.id);
		try {
			await updateFeed(locals.db, feed.id, {
				title,
				url: urlWithOptions(feed.url, form)
			});
		} catch (e) {
			return fail(400, { error: e instanceof Error ? e.message : 'Couldn’t save that' });
		}
		redirect(303, '/settings/feeds');
	},
	fetch: async ({ locals, params }) => {
		const feed = await requireFeed(locals.db, params.id);
		return { fetched: await syncFeed(locals.db, feed, { youtubeKey: env.YOUTUBE_API_KEY }) };
	},
	delete: async ({ locals, params }) => {
		await deleteFeed(locals.db, requireFeedId(params.id));
		redirect(303, '/settings/feeds');
	}
};
