<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.ts';
	import { enhance } from '$app/forms';
	import ItemList from '#lib/components/ItemList.svelte';
	import FeedOptions from '#lib/components/FeedOptions.svelte';
	import { asChannelFeed, asSubreddit } from '#lib/feed-url.ts';
	import SyncStatus from '#lib/components/SyncStatus.svelte';
	import { formatDateTime } from '#lib/time.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const f = $derived(data.feed);
	const reddit = $derived(asSubreddit(f.url));
	const youtube = $derived(asChannelFeed(f.url));
	let fetching = $state(false);
	let confirmingDelete = $state(false);

	const STATUS = { ok: 'OK', 'not-modified': 'No change', error: 'Failed' } as const;
</script>

<svelte:head>
	<title>{f.title} · Feeds · Stash</title>
</svelte:head>

<main class="page">
	<header class="masthead">
		<a class="back" href="/settings/feeds">‹ Feeds</a>
		<h1>{f.title}</h1>
		<p class="muted links">
			<a href={f.url} target="_blank" rel="noopener noreferrer">{f.url}</a>
		</p>
	</header>

	<form class="edit" method="POST" action="?/edit" use:enhance>
		<label class="field">
			Name
			<input name="title" value={f.title} required maxlength="200" />
		</label>
		{#key f.url}<FeedOptions {reddit} {youtube} />{/key}
		{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
		<Button>Save</Button>
	</form>

	<section class="group">
		<header>
			<h2>Sync log</h2>
			<form
				method="POST"
				action="?/fetch"
				use:enhance={() => {
					fetching = true;
					return async ({ update }) => {
						await update();
						fetching = false;
					};
				}}
			>
				<Button variant="secondary" size="sm" disabled={fetching}>
					{fetching ? 'Fetching…' : 'Fetch now'}
				</Button>
			</form>
		</header>
		{#if form?.fetched && form.fetched.status !== 'error'}
			<p class="note" role="status">
				{#if form.fetched.itemsAdded}
					Fetched +{form.fetched.itemsAdded} new {form.fetched.itemsAdded === 1
						? 'entry'
						: 'entries'}.
				{:else}
					Up to date — no new entries.
				{/if}
			</p>
		{/if}
		{#if f.lastError}<p class="error">{f.lastError}</p>{/if}
		{#if data.log.length}
			<ul class="list log">
				{#each data.log as l (l.id)}
					<li>
						<SyncStatus status={l.status} />
						<span class="at">{formatDateTime(l.at)}</span>
						<span class="what">
							{STATUS[l.status]}{#if l.itemsAdded}, +{l.itemsAdded}{/if}{#if l.error}&nbsp;<span
									class="muted"
								>
									· {l.error}
								</span>{/if}
						</span>
						<span class="muted ms">{(l.ms / 1000).toFixed(1)}s</span>
					</li>
				{/each}
			</ul>
		{:else if f.lastFetchedAt}
			<p class="muted">
				Last checked {formatDateTime(f.lastFetchedAt)} — no new entries or errors in the last 7 days.
			</p>
		{:else}
			<p class="muted">Not fetched in the last 7 days.</p>
		{/if}
	</section>

	<section class="group">
		<h2>Entries</h2>
		<ItemList items={data.items} order={data.order} more={data.more}>
			{#snippet empty()}<p class="muted">No entries.</p>{/snippet}
		</ItemList>
	</section>

	{#if confirmingDelete}
		<div class="confirm-delete">
			<p>Remove <strong>{f.title}</strong> and all its entries?</p>
			<div class="confirm-actions">
				<Button
					variant="secondary"
					size="sm"
					type="button"
					onclick={() => (confirmingDelete = false)}
				>
					Cancel
				</Button>
				<form method="POST" action="?/delete" use:enhance>
					<Button variant="destructive" size="sm">Remove</Button>
				</form>
			</div>
		</div>
	{:else}
		<Button
			variant="destructive"
			class="w-full"
			type="button"
			onclick={() => (confirmingDelete = true)}
		>
			Remove this feed
		</Button>
	{/if}
</main>

<style>
	.links a {
		overflow-wrap: anywhere;
		font-size: 14px;
	}
	.edit {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.group {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.masthead {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.group header {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	.log li {
		display: flex;
		align-items: baseline;
		gap: 10px;
		padding: 12px 0;
		font-size: 14px;
	}
	.log :global(.dot) {
		align-self: center;
	}
	.at {
		flex-shrink: 0;
		font-variant-numeric: tabular-nums;
	}
	.what {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.ms {
		flex-shrink: 0;
	}
	.confirm-delete {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 14px;
		border-radius: 6px;
		background: var(--alert-bg);
		color: var(--alert-ink);
		font-size: 14px;
	}
	.confirm-actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
	}
</style>
