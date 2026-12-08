<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.ts';
	import { enhance } from '$app/forms';
	import { afterNavigate } from '$app/navigation';
	import { act } from '#lib/act.ts';
	import KindFilter from '#lib/components/KindFilter.svelte';
	import LinkRow from '#lib/components/LinkRow.svelte';
	import OrderPicker from '#lib/components/OrderPicker.svelte';
	import UndoBar from '#lib/components/UndoBar.svelte';
	import type { Saved } from '#lib/server/db/schema.ts';
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// Archive, Undo and Save show straight away, before the server answers, and are
	// put back if it fails. A link archived here is hidden until the reload drops it; one
	// brought back shows where it was until the reload has it again.
	const archived = new SvelteSet<number>();
	const restored = new SvelteMap<number, { link: Saved; at: number }>();
	const links = $derived.by(() => {
		const list = data.links.filter((l) => !archived.has(l.id));
		const ids = new Set(list.map((l) => l.id));
		for (const { link, at } of restored.values())
			if (!ids.has(link.id)) list.splice(Math.min(at, list.length), 0, link);
		return list;
	});
	let undo = $state<{ link: Saved; at: number }>();
	/** Links being saved from the box: shown at the top until the reload has them. */
	let adding = $state<string[]>([]);
	afterNavigate(() => {
		archived.clear();
		restored.clear();
		undo = undefined;
	});

	function archive(link: Saved) {
		const shown = (undo = { link, at: links.indexOf(link) });
		// Hidden once the row has slid off (LinkRow), unless it's done or undone by then.
		let settled = false;
		setTimeout(() => settled || restored.has(link.id) || archived.add(link.id), 200);
		return act('?/archive', { id: link.id })
			.then((result) => {
				if (result.type !== 'success') throw new Error('Not archived');
			})
			.catch((e) => {
				if (undo === shown) undo = undefined;
				throw e;
			})
			.finally(() => {
				// Either way the reload has settled it (and saving it again must show it).
				settled = true;
				archived.delete(link.id);
			});
	}

	async function undoArchive(shown: { link: Saved; at: number }) {
		undo = undefined;
		const { id } = shown.link;
		archived.delete(id);
		restored.set(id, shown);
		// Done or not, the reload now says where it is.
		await act('?/undo', { id }).finally(() => restored.delete(id));
	}

	// Time to watch, in total, from the lengths YouTube gave when they were saved.
	const videoSeconds = $derived(links.reduce((sum, l) => sum + (l.duration ?? 0), 0));
	const videoTime = $derived(
		videoSeconds >= 3600
			? `${Math.round(videoSeconds / 3600)}h`
			: videoSeconds >= 60
				? `${Math.round(videoSeconds / 60)}m`
				: null
	);

	const what = $derived(
		data.kind === 'video' ? 'videos' : data.kind === 'article' ? 'articles' : 'links'
	);
</script>

<svelte:head>
	<title>Later · Stash</title>
</svelte:head>

<main class="page">
	<header>
		<h1>Later</h1>
		<div class="end">
			<p class="muted count">
				<span>{links.length} {links.length === 1 ? what.slice(0, -1) : what}</span>
				{#if videoTime}<span>{videoTime} to watch</span>{/if}
			</p>
			<OrderPicker list="later" order={data.order} />
		</div>
	</header>

	<form
		class="add"
		method="POST"
		action="?/add"
		use:enhance={({ formData, formElement }) => {
			const url = String(formData.get('url'));
			adding = [url, ...adding];
			formElement.reset();
			return async ({ update }) => {
				await update({ reset: false });
				adding = adding.filter((u) => u !== url);
			};
		}}
	>
		<label class="sr" for="add-url">Link to save</label>
		<input
			id="add-url"
			name="url"
			type="url"
			inputmode="url"
			autocomplete="off"
			placeholder="Paste a link"
			value={form?.url ?? ''}
			required
		/>
		<Button>Save</Button>
	</form>
	{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}

	<KindFilter kind={data.kind} />

	{#if adding.length}
		<ul class="list adding">
			{#each adding as url (url)}
				<LinkRow {url} title={url} source="Saving…" at={new Date().toISOString()} />
			{/each}
		</ul>
	{/if}

	{#if links.length}
		<ul class="list">
			{#each links as link (link.id)}
				<LinkRow
					url={link.url}
					title={link.title}
					image={link.imageUrl}
					duration={link.duration}
					at={link.addedAt}
					right={{
						label: 'Archive',
						icon: 'archive',
						away: true,
						run: () => archive(link)
					}}
				/>
			{/each}
		</ul>
	{:else if !adding.length}
		<p class="empty muted">
			Nothing to read. Share a link to Stash from any app, or save one from Feeds.
		</p>
	{/if}
</main>

{#if undo}
	{#key undo}
		<UndoBar message="Archived: {undo.link.title}" onundo={() => undoArchive(undo!)} />
	{/key}
{/if}

<style>
	header {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
	}
	.end {
		display: flex;
		align-items: baseline;
		gap: 12px;
	}
	.count {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		line-height: 1.25;
		white-space: nowrap;
	}
	.add {
		display: flex;
		gap: 8px;
	}
	.add input {
		flex: 1;
		min-width: 0;
		min-height: 48px;
		padding: 10px 14px;
		border: 1.5px solid var(--field);
		background: var(--bg);
		font-size: 16px;
	}
	.adding {
		opacity: 0.6;
	}
	.empty {
		text-align: center;
		padding: 32px 16px;
	}
</style>
