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
		await setArchived(locals.db, Number((await request.formData()).get('id')), null);
	}
};
