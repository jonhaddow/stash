<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import IconButton from '#lib/components/IconButton.svelte';
	import LinkRow from '#lib/components/LinkRow.svelte';
	import { Button } from '#lib/components/ui/button/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let q = $derived(data.q);

	const needle = $derived(q.trim().toLowerCase());
	// Client-filter only over the full (unqueried) list; once `?q=` is active, submitting updates it.
	const links = $derived(
		!data.q && needle
			? data.links.filter(
					(l) =>
						l.title.toLowerCase().includes(needle) ||
						l.url.toLowerCase().includes(needle) ||
						(l.note?.toLowerCase().includes(needle) ?? false)
				)
			: data.links
	);

	function clear() {
		q = '';
		if (data.q) void goto('/archive', { replaceState: true });
	}
</script>

<svelte:head>
	<title>Archive · Stash</title>
</svelte:head>

<main class="page">
	<header>
		<a class="back" href="/settings">‹ Settings</a>
		<h1>Archive</h1>
		<p class="muted subtitle">Links you’ve finished, latest first.</p>
	</header>

	<form class="search" method="GET" action="/archive" data-sveltekit-replacestate>
		<label class="sr" for="archive-search">Search archive</label>
		<div class="input-wrap">
			<svg
				class="search-icon"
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
			<input
				id="archive-search"
				name="q"
				type="search"
				autocomplete="off"
				placeholder="Search archive"
				bind:value={q}
			/>
			{#if q || data.q}
				<button type="button" class="clear" aria-label="Clear search" onclick={clear}>×</button>
			{/if}
		</div>
		<Button variant="secondary" size="sm">Search</Button>
	</form>

	{#if links.length}
		<ul class="list">
			{#each links as link (link.id)}
				<LinkRow
					url={link.url}
					title={link.title}
					note={link.note}
					image={link.imageUrl}
					at={link.archivedAt!}
				>
					{#snippet actions()}
						<form method="POST" use:enhance>
							<input type="hidden" name="id" value={link.id} />
							<IconButton
								icon="restore"
								label="Back to Later: {link.title}"
								formaction="?/restore"
							/>
						</form>
					{/snippet}
				</LinkRow>
			{/each}
		</ul>
	{:else if data.q || needle}
		<p class="empty muted">No archived links match “{(data.q || q).trim()}”.</p>
	{:else}
		<p class="empty muted">Nothing archived yet.</p>
	{/if}
</main>

<style>
	header {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.subtitle {
		font-size: 13px;
	}
	.search {
		display: flex;
		gap: 8px;
	}
	.input-wrap {
		position: relative;
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
	}
	.search-icon {
		position: absolute;
		left: 12px;
		width: 16px;
		height: 16px;
		color: var(--muted);
		pointer-events: none;
	}
	input {
		width: 100%;
		min-height: 40px;
		padding: 8px 34px 8px 36px;
		border: 1.5px solid var(--field);
		border-radius: 4px;
		background: var(--bg);
		font-size: 16px;
		transition: border-color 0.15s;
	}
	input:focus {
		outline: none;
		border-color: var(--ink);
	}
	input::-webkit-search-cancel-button {
		display: none;
	}
	.clear {
		position: absolute;
		right: 4px;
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
	.empty {
		text-align: center;
		padding: 32px 16px;
	}
</style>
