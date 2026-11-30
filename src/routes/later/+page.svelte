<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.ts';
	import { enhance } from '$app/forms';
	import { act } from '#lib/act.ts';
	import KindFilter from '#lib/components/KindFilter.svelte';
	import LinkRow from '#lib/components/LinkRow.svelte';
	import OrderPicker from '#lib/components/OrderPicker.svelte';
	import UndoBar from '#lib/components/UndoBar.svelte';
	import { youtubeId } from '#lib/kind.ts';
	import type { Saved } from '#lib/server/db/schema.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// Videos started and not finished go first, last watched at the top. Split by the
	// positions loaded with the page, so a row doesn't jump (and its player restart) mid-play.
	const rank = $derived(new Map(data.started.map((id, i) => [id, i])));
	const rankOf = (link: Saved) => rank.get(youtubeId(link.url) ?? '');
	const watching = $derived(
		data.links.filter((l) => rankOf(l) !== undefined).sort((a, b) => rankOf(a)! - rankOf(b)!)
	);
	const rest = $derived(data.links.filter((l) => rankOf(l) === undefined));

	// Time to watch, in total, from the lengths YouTube gave when they were saved.
	const videoSeconds = $derived(data.links.reduce((sum, l) => sum + (l.duration ?? 0), 0));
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
				<span>{data.links.length} {data.links.length === 1 ? what.slice(0, -1) : what}</span>
				{#if videoTime}<span>{videoTime} to watch</span>{/if}
			</p>
			<OrderPicker list="later" order={data.order} />
		</div>
	</header>

	<form class="add" method="POST" action="?/add" use:enhance>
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

	{#snippet rows(links: Saved[])}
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
						run: () => act('?/archive', { id: link.id, title: link.title })
					}}
				/>
			{/each}
		</ul>
	{/snippet}

	{#if watching.length}
		<section aria-labelledby="watching">
			<h2 id="watching">Continue watching</h2>
			{@render rows(watching)}
		</section>
		{#if rest.length}
			<section aria-labelledby="not-started">
				<h2 id="not-started">Not started</h2>
				{@render rows(rest)}
			</section>
		{/if}
	{:else if rest.length}
		{@render rows(rest)}
	{:else}
		<p class="empty muted">
			Nothing to read. Share a link to Stash from any app, or save one from Feeds.
		</p>
	{/if}
</main>

{#if form?.archived}
	{#key form.archived.id}
		<UndoBar
			message="Archived: {form.archived.title}"
			action="?/undo"
			fields={{ id: form.archived.id }}
		/>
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
	h2 {
		margin: 0 0 4px;
		font-size: 13px;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--muted);
	}
	.empty {
		text-align: center;
		padding: 32px 16px;
	}
</style>
