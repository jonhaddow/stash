<script lang="ts">
	// Feed entries with their swipes (read, Later) and paging, on Feeds and a feed's own page.
	// The page's actions are `itemActions` (item-actions.ts).
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { Snippet } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { withParam } from '#lib/with-param.ts';
	import { SvelteMap } from 'svelte/reactivity';
	import { act } from '#lib/act.ts';
	import type { Order } from '#lib/kind.ts';
	import LinkRow from './LinkRow.svelte';
	import UndoBar from './UndoBar.svelte';
	import { getUnreadChange } from '#lib/unread.ts';

	type Item = {
		id: number;
		url: string;
		title: string;
		imageUrl: string | null;
		publishedAt: string;
		readAt: string | null;
		feedTitle: string;
		savedId: number | null;
	};

	let {
		items: loaded,
		order,
		more,
		unreadInView = $bindable(0),
		empty
	}: {
		items: Item[];
		order: Order;
		/** Where the next page starts, if there is one. */
		more: string | null;
		/** Live count of unread items currently shown in this list. */
		unreadInView?: number;
		/** Shown when there are none. */
		empty: Snippet;
	} = $props();

	// Read or unread here (opened or swiped): shown straight away, before the next load says so.
	const readNow = new SvelteMap<number, boolean>();
	const isUnread = (it: Item) => !(readNow.get(it.id) ?? !!it.readAt);

	// Entries read here stay in the list (the unread one reloads without them) until it's
	// refreshed or its filters change.
	const kept = new SvelteMap<number, Item>();
	afterNavigate(() => {
		kept.clear();
		readNow.clear();
		savedNow.clear();
		undo = undefined;
	});
	const items = $derived.by(() => {
		const ids = new Set(loaded.map((it) => it.id));
		const gone = [...kept.values()].filter((it) => !ids.has(it.id));
		if (!gone.length) return loaded;
		const sign = order === 'oldest' ? 1 : -1;
		return [...loaded, ...gone].sort(
			(a, b) => sign * (a.publishedAt.localeCompare(b.publishedAt) || a.id - b.id)
		);
	});
	const keep = (it: Item) =>
		kept.set(it.id, { ...it, readAt: it.readAt ?? new Date().toISOString() });

	$effect(() => {
		unreadInView = items.filter(isUnread).length;
	});

	const changeUnread = getUnreadChange();

	function setRead(it: Item, read: boolean) {
		setReadHere(it, read);
		if (read) keep(it);
		// keepalive: the request outlives the page if the link replaces it.
		void fetch(`/items/${it.id}/read`, { method: read ? 'POST' : 'DELETE', keepalive: true });
	}

	// In Later or not, as changed here: shown straight away, before the server answers.
	const savedNow = new SvelteMap<number, boolean>();
	const isSaved = (it: Item) => savedNow.get(it.id) ?? !!it.savedId;
	/** The Later link an entry was saved as here, once the server says. */
	const savedIds = new SvelteMap<number, Promise<number>>();

	let undo = $state<{ message: string; run: () => void }>();

	/** Swiped left: in Later and read straight away; put back if the server fails. */
	function save(it: Item) {
		const wasUnread = isUnread(it);
		if (wasUnread) changeUnread(-1);
		readNow.set(it.id, true);
		savedNow.set(it.id, true);
		keep(it);
		const saving = act(actionHere('save'), { id: it.id }).then((result) => {
			if (result.type !== 'success') throw new Error('Not saved');
			return (result.data as { savedId: number }).savedId;
		});
		savedIds.set(it.id, saving);
		const shown = (undo = {
			message: `In Later: ${it.title}`,
			run: () => void undoSave(it, saving)
		});
		saving.catch(() => {
			savedNow.set(it.id, false);
			if (wasUnread) setReadHere(it, false);
			if (undo === shown) undo = undefined;
		});
		return saving;
	}

	/** Undo of a save: out of Later and unread again. */
	async function undoSave(it: Item, saving: Promise<number>) {
		undo = undefined;
		savedNow.set(it.id, false);
		setReadHere(it, false);
		const savedId = await saving.catch(() => null);
		if (savedId) await act(actionHere('undo'), { id: it.id, savedId });
	}

	async function unsave(it: Item) {
		savedNow.set(it.id, false);
		try {
			const savedId = await (savedIds.get(it.id) ?? it.savedId!);
			const result = await act(actionHere('unsave'), { savedId });
			if (result.type !== 'success') throw new Error('Not unsaved');
		} catch (e) {
			savedNow.set(it.id, true);
			throw e;
		}
	}

	/** Read or unread on screen only (the server does it with the action). */
	function setReadHere(it: Item, read: boolean) {
		if (isUnread(it) === read) changeUnread(read ? -1 : 1);
		readNow.set(it.id, read);
	}

	/** Marks every unread item matching the active view as read, with Undo. */
	let markingAll = false;
	export function markAll(label: string, params: { feedId?: number; kind?: string | null }) {
		if (markingAll) return;
		const target = items.filter(isUnread);
		if (!target.length) return;
		markingAll = true;
		for (const it of target) {
			readNow.set(it.id, true);
			keep(it);
		}
		changeUnread(-target.length);
		const marking = act(actionHere('markAllRead'), {
			feed: params.feedId ?? '',
			kind: params.kind ?? ''
		})
			.then((result) => {
				if (result.type !== 'success') throw new Error('Not marked read');
				const ids = (result.data as { ids: number[] }).ids;
				if (ids.length > target.length) changeUnread(-(ids.length - target.length));
				return ids;
			})
			.finally(() => (markingAll = false));
		const shown = (undo = {
			message: label,
			run: () => void undoMarkAll(target, marking)
		});
		marking.catch(() => {
			for (const it of target) readNow.set(it.id, false);
			changeUnread(target.length);
			if (undo === shown) undo = undefined;
		});
	}

	async function undoMarkAll(target: Item[], marking: Promise<number[]>) {
		undo = undefined;
		for (const it of target) readNow.set(it.id, false);
		changeUnread(target.length);
		const ids = await marking.catch(() => null);
		if (ids?.length) {
			if (ids.length > target.length) changeUnread(ids.length - target.length);
			await act(actionHere('undoMarkAllRead'), { ids: ids.join(',') });
		}
	}

	/** A form action on this page's URL, keeping its filters ("?/name" alone would drop them). */
	const actionHere = (name: string) =>
		page.url.search ? `${page.url.search}&/${name}` : `?/${name}`;
</script>

{#if items.length}
	<ul class="list">
		{#each items as it (it.id)}
			{@const unread = isUnread(it)}
			<LinkRow
				url={it.url}
				title={it.title}
				image={it.imageUrl}
				source={it.feedTitle}
				at={it.publishedAt}
				{unread}
				saved={isSaved(it)}
				onopen={() => setRead(it, true)}
				right={unread
					? { label: 'Read', icon: 'read', run: () => setRead(it, true) }
					: { label: 'Unread', icon: 'unread', run: () => setRead(it, false) }}
				left={isSaved(it)
					? { label: 'Out of Later', icon: 'unlater', run: () => unsave(it) }
					: { label: 'Later', icon: 'later', run: () => save(it) }}
			/>
		{/each}
	</ul>
	{#if more}
		<Button variant="secondary" class="self-center" href={withParam('from', more)}>
			{order === 'oldest' ? 'Newer' : 'Older'}
		</Button>
	{/if}
{:else}
	{@render empty()}
{/if}

{#if undo}
	{#key undo}
		<UndoBar message={undo.message} onundo={undo.run} ondismiss={() => (undo = undefined)} />
	{/key}
{/if}
