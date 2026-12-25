import { fail } from '@sveltejs/kit';
import { parseId } from '#lib/server/forms.ts';
import { listSaved, setArchived } from '#lib/server/saved.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const q = url.searchParams.get('q')?.trim() ?? '';
	return {
		q,
		links: await listSaved(locals.db, { archived: true, query: q })
	};
};

export const actions: Actions = {
	restore: async ({ request, locals }) => {
		const id = parseId((await request.formData()).get('id'));
		if (!id) return fail(400, { error: 'Invalid id' });
		await setArchived(locals.db, id, null);
	}
};
