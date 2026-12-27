import { env } from 'cloudflare:workers';
import { fail } from '@sveltejs/kit';
import { kindParam, laterOrderOf } from '#lib/kind.ts';
import { parseId } from '#lib/server/forms.ts';
import { cleanUrl, listSaved, saveLink, setArchived, updateSaved } from '#lib/server/saved.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, cookies }) => {
	const kind = kindParam(url.searchParams);
	const order = laterOrderOf(cookies.get('order-later'));
	return { kind, order, links: await listSaved(locals.db, { kind, order }) };
};

export const actions: Actions = {
	add: async ({ request, locals }) => {
		const raw = (await request.formData()).get('url');
		const url = cleanUrl(raw);
		if (!url) return fail(400, { error: 'That doesn’t look like a link', url: String(raw ?? '') });
		await saveLink(locals.db, url, {}, { youtubeKey: env.YOUTUBE_API_KEY });
		return { added: true };
	},
	archive: async ({ request, locals }) => {
		const id = parseId((await request.formData()).get('id'));
		if (!id) return fail(400, { error: 'Invalid id' });
		await setArchived(locals.db, id, new Date().toISOString());
	},
	undo: async ({ request, locals }) => {
		const id = parseId((await request.formData()).get('id'));
		if (!id) return fail(400, { error: 'Invalid id' });
		await setArchived(locals.db, id, null);
		return { undone: true };
	},
	edit: async ({ request, locals }) => {
		const form = await request.formData();
		const id = parseId(form.get('id'));
		if (!id) return fail(400, { editError: 'Invalid id' });
		const title = String(form.get('title') ?? '').trim();
		if (!title) return fail(400, { editError: 'Title can’t be empty' });
		const note = String(form.get('note') ?? '');
		await updateSaved(locals.db, id, { title, note });
		return { edited: true };
	}
};
