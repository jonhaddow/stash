// Swipe actions on feed entries, for every page that lists them (Feeds, and a feed's own page).
import { env } from 'cloudflare:workers';
import { error, fail } from '@sveltejs/kit';
import { getItem, setRead } from './feeds.ts';
import { parseId } from './forms.ts';
import { saveLink, setArchived } from './saved.ts';
import type { Action } from '@sveltejs/kit';

export const itemActions = {
	// Swipe left. Saving an entry marks it read too; the answer is the Later link's id, for Undo and Out of Later.
	save: async ({ request, locals }) => {
		const id = parseId((await request.formData()).get('id'));
		if (!id) return fail(400, { error: 'Invalid id' });
		const it = await getItem(locals.db, id);
		if (!it) error(404);
		const row = await saveLink(
			locals.db,
			it.url,
			{ title: it.title, image: it.imageUrl, duration: it.duration },
			{ youtubeKey: env.YOUTUBE_API_KEY }
		);
		await setRead(locals.db, it.id, true);
		return { savedId: row.id };
	},
	/** Back to unread, and out of Later. */
	undo: async ({ request, locals }) => {
		const form = await request.formData();
		const id = parseId(form.get('id'));
		if (!id) return fail(400, { error: 'Invalid id' });
		const rawSavedId = form.get('savedId');
		const hasSavedId = rawSavedId !== null && rawSavedId !== '';
		const savedId = hasSavedId ? parseId(rawSavedId) : null;
		if (hasSavedId && !savedId) return fail(400, { error: 'Invalid id' });
		await setRead(locals.db, id, false);
		if (savedId) await setArchived(locals.db, savedId, new Date().toISOString());
		return { undone: true };
	},
	unsave: async ({ request, locals }) => {
		const savedId = parseId((await request.formData()).get('savedId'));
		if (!savedId) return fail(400, { error: 'Invalid id' });
		await setArchived(locals.db, savedId, new Date().toISOString());
		return { unsaved: true };
	}
} satisfies Record<string, Action>;
