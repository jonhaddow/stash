<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.ts';
	import { enhance } from '$app/forms';
	import { afterNavigate } from '$app/navigation';
	import { slide } from 'svelte/transition';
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
	let undo = $state<{ link: Saved; at: number; cancel: () => void }>();
	/** Links being saved from the box: shown at the top until the reload has them. */
	let adding = $state<string[]>([]);
	// Collapsed by default so the reading list starts near the top; opens on + or a form error.
	// svelte-ignore state_referenced_locally
	let showAdd = $state(!!form?.error);
	let showSearch = $state(false);
	let query = $state('');
	let editing = $state<Saved | null>(null);
	let editTitle = $state('');
	let editNote = $state('');
	let editError = $state<string | null>(null);
	let savingEdit = $state(false);
	let editDialog = $state<HTMLDialogElement>();
	const focusInput = (el: HTMLInputElement) => el.focus();
	const openDialog = (d: HTMLDialogElement) => d.showModal();
	const needle = $derived(query.trim().toLowerCase());
	const visible = $derived(
		needle
			? links.filter(
					(l) =>
						l.title.toLowerCase().includes(needle) ||
						l.url.toLowerCase().includes(needle) ||
						(l.note?.toLowerCase().includes(needle) ?? false)
				)
			: links
	);
	afterNavigate(() => {
		archived.clear();
		restored.clear();
		undo = undefined;
		editing = null;
	});

	function openEdit(link: Saved) {
		editing = link;
		editTitle = link.title;
		editNote = link.note ?? '';
		editError = null;
	}

	function archive(link: Saved) {
		let settled = false;
		let rejectRow: ((reason?: unknown) => void) | undefined;
		const cancelled = new Promise<never>((_, reject) => (rejectRow = reject));
		const shown = (undo = {
			link,
			at: links.indexOf(link),
			cancel: () => !settled && rejectRow?.(new Error('Undone'))
		});
		// Hidden once the row has slid off and collapsed (LinkRow), unless it's done or undone by then.
		setTimeout(() => settled || restored.has(link.id) || archived.add(link.id), 340);
		const request = act('?/archive', { id: link.id })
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
		return Promise.race([request, cancelled]);
	}

	async function undoArchive(shown: { link: Saved; at: number; cancel: () => void }) {
		undo = undefined;
		shown.cancel();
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
		<div class="title-row">
			<h1>Later</h1>
			<div class="end">
				<Button
					variant={showSearch ? 'default' : 'ghost'}
					size="sm"
					type="button"
					aria-label="Search Later"
					aria-expanded={showSearch}
					onclick={() => {
						showSearch = !showSearch;
						if (showSearch) showAdd = false;
						else query = '';
					}}
				>
					<svg
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2.2"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<circle cx="11" cy="11" r="7" />
						<path d="m20 20-3.5-3.5" />
					</svg>
				</Button>
				<Button
					variant={showAdd ? 'default' : 'ghost'}
					size="sm"
					type="button"
					aria-label="Add link"
					aria-expanded={showAdd}
					onclick={() => {
						showAdd = !showAdd;
						if (showAdd) {
							showSearch = false;
							query = '';
						}
					}}
				>
					<svg
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2.4"
						stroke-linecap="round"
						aria-hidden="true"
					>
						{#if showAdd}
							<path d="M18 6 6 18M6 6l12 12" />
						{:else}
							<path d="M12 5v14M5 12h14" />
						{/if}
					</svg>
					Add
				</Button>
				<OrderPicker list="later" order={data.order} />
			</div>
		</div>
		<p class="dateline muted">
			{#if needle}
				<span>
					{visible.length} of {links.length}
					{links.length === 1 ? what.slice(0, -1) : what}
				</span>
			{:else}
				<span>{links.length} {links.length === 1 ? what.slice(0, -1) : what}</span>
				{#if videoTime}
					<span aria-hidden="true">·</span>
					<span>{videoTime} to watch</span>
				{/if}
			{/if}
		</p>
	</header>

	{#if showSearch}
		<div class="search-tray" transition:slide={{ duration: 160 }}>
			<label class="sr" for="later-search">Search Later</label>
			<div class="search-wrap">
				<input
					{@attach focusInput}
					id="later-search"
					type="search"
					autocomplete="off"
					placeholder="Filter Later…"
					bind:value={query}
				/>
				{#if query}
					<button
						type="button"
						class="clear"
						aria-label="Clear search"
						onclick={() => (query = '')}
					>
						×
					</button>
				{/if}
			</div>
		</div>
	{/if}

	{#if showAdd}
		<div class="add-tray" transition:slide={{ duration: 160 }}>
			<form
				class="add"
				method="POST"
				action="?/add"
				use:enhance={({ formData, formElement }) => {
					const url = String(formData.get('url'));
					adding = [url, ...adding];
					formElement.reset();
					return async ({ result, update }) => {
						await update({ reset: false });
						adding = adding.filter((u) => u !== url);
						if (result.type === 'success') showAdd = false;
						else if (result.type === 'failure') showAdd = true;
					};
				}}
			>
				<label class="sr" for="add-url">Link to save</label>
				<input
					{@attach focusInput}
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
		</div>
	{/if}

	<KindFilter kind={data.kind} />

	{#if adding.length}
		<ul class="list adding">
			{#each adding as url (url)}
				<LinkRow {url} title={url} source="Saving…" at={new Date().toISOString()} />
			{/each}
		</ul>
	{/if}

	{#if visible.length}
		<ul class="list">
			{#each visible as link (link.id)}
				<LinkRow
					url={link.url}
					title={link.title}
					note={link.note}
					image={link.imageUrl}
					duration={link.duration}
					at={link.addedAt}
					left={{
						label: 'Edit',
						icon: 'edit',
						run: () => openEdit(link)
					}}
					right={{
						label: 'Archive',
						icon: 'archive',
						away: true,
						run: () => archive(link)
					}}
				/>
			{/each}
		</ul>
	{:else if needle}
		<p class="empty muted">No links match “{query.trim()}”.</p>
	{:else if !adding.length}
		<p class="empty muted">
			Nothing to read. Share a link to Stash from any app, or save one from Feeds.
		</p>
	{/if}
</main>

{#if editing}
	<dialog
		bind:this={editDialog}
		{@attach openDialog}
		aria-labelledby="edit-dialog-title"
		onclose={() => {
			editing = null;
			editError = null;
		}}
		onclick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
	>
		<form
			class="edit-form"
			method="POST"
			action="?/edit"
			use:enhance={() => {
				editError = null;
				savingEdit = true;
				return async ({ result, update }) => {
					savingEdit = false;
					if (result.type === 'success') {
						await update({ reset: false });
						editDialog?.close();
					} else if (result.type === 'failure') {
						editError =
							(result.data as { editError?: string } | undefined)?.editError ??
							'Couldn’t save changes';
					} else {
						editError = 'Couldn’t save changes';
					}
				};
			}}
		>
			<h2 id="edit-dialog-title">Edit link</h2>
			<input type="hidden" name="id" value={editing.id} />
			<label class="field">
				<span>Title</span>
				<input
					{@attach focusInput}
					name="title"
					type="text"
					autocomplete="off"
					bind:value={editTitle}
					required
				/>
			</label>
			<label class="field">
				<span>Note</span>
				<textarea name="note" rows="3" placeholder="Optional note…" bind:value={editNote}
				></textarea>
			</label>
			{#if editError}<p class="error" role="alert">{editError}</p>{/if}
			<div class="dialog-actions">
				<Button variant="secondary" size="sm" type="button" onclick={() => editDialog?.close()}>
					Cancel
				</Button>
				<Button size="sm" disabled={savingEdit}>{savingEdit ? 'Saving…' : 'Save'}</Button>
			</div>
		</form>
	</dialog>
{/if}

{#if undo}
	{#key undo}
		<UndoBar
			message="Archived: {undo.link.title}"
			onundo={() => undoArchive(undo!)}
			ondismiss={() => (undo = undefined)}
		/>
	{/key}
{/if}

<style>
	header {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.title-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.end {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.dateline {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 12px;
		font-weight: 600;
		letter-spacing: 0.3px;
	}
	.add-tray {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.add {
		display: flex;
		gap: 8px;
	}
	.add input {
		flex: 1;
		min-width: 0;
		min-height: 46px;
		padding: 10px 14px;
		border: 1.5px solid var(--field);
		border-radius: 4px;
		background: var(--bg);
		font-size: 16px;
		transition: border-color 0.15s;
	}
	.add input:focus,
	.search-wrap input:focus {
		outline: none;
		border-color: var(--ink);
	}
	.search-wrap {
		position: relative;
		display: flex;
		align-items: center;
	}
	.search-wrap input {
		width: 100%;
		min-height: 44px;
		padding: 8px 36px 8px 14px;
		border: 1.5px solid var(--field);
		border-radius: 4px;
		background: var(--bg);
		font-size: 16px;
		transition: border-color 0.15s;
	}
	.search-wrap input::-webkit-search-cancel-button {
		display: none;
	}
	.clear {
		position: absolute;
		right: 6px;
		width: 30px;
		height: 30px;
		border: 0;
		border-radius: 4px;
		background: none;
		color: var(--muted);
		font-size: 18px;
		line-height: 1;
		cursor: pointer;
	}
	.clear:hover {
		color: var(--ink);
	}
	.adding {
		opacity: 0.6;
	}
	.empty {
		text-align: center;
		padding: 32px 16px;
	}
	dialog {
		width: min(calc(100% - 32px), 460px);
		max-width: none;
		margin: auto;
		padding: 0;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: var(--bg);
		color: var(--ink);
		box-shadow: 0 20px 56px rgb(0 0 0 / 0.28);
		transition:
			opacity 0.16s ease-out,
			scale 0.18s ease-out;
	}
	dialog::backdrop {
		background: rgb(0 0 0 / 0.55);
		transition: opacity 0.16s ease-out;
	}
	@starting-style {
		dialog {
			opacity: 0;
			scale: 0.96;
		}
		dialog::backdrop {
			opacity: 0;
		}
	}
	.edit-form {
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding: 20px;
	}
	.edit-form h2 {
		margin: 0;
		font-family: var(--serif);
		font-size: 20px;
		font-weight: 600;
		line-height: 1.2;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.field span {
		font-size: 12px;
		font-weight: 700;
		letter-spacing: 0.4px;
		text-transform: uppercase;
		color: var(--muted);
	}
	.field input,
	.field textarea {
		width: 100%;
		padding: 10px 12px;
		border: 1.5px solid var(--field);
		border-radius: 4px;
		background: var(--bg);
		color: var(--ink);
		font: inherit;
		font-size: 16px;
		transition: border-color 0.15s;
	}
	.field textarea {
		resize: vertical;
		min-height: 84px;
		line-height: 1.4;
	}
	.field input:focus,
	.field textarea:focus {
		outline: none;
		border-color: var(--ink);
	}
	.dialog-actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 2px;
	}
	@media (prefers-reduced-motion: reduce) {
		dialog,
		dialog::backdrop {
			transition: none;
		}
	}
</style>
