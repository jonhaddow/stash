<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.ts';
	import ItemList from '#lib/components/ItemList.svelte';
	import KindFilter from '#lib/components/KindFilter.svelte';
	import OrderPicker from '#lib/components/OrderPicker.svelte';
	import { withParam } from '#lib/with-param.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Feeds · Stash</title>
</svelte:head>

<main class="page">
	<header>
		<h1>Feeds</h1>
		<div class="end">
			<Button variant="ghost" size="sm" href="/settings/feeds">Manage</Button>
			<OrderPicker list="feeds" order={data.order} />
		</div>
	</header>

	<div class="filters">
		<KindFilter kind={data.kind ?? null} />
		<a
			class="unread-toggle"
			class:on={data.unreadOnly}
			href={withParam('all', data.unreadOnly ? '1' : null)}
			aria-current={data.unreadOnly ? 'true' : undefined}
			data-sveltekit-replacestate
		>
			<span class="dot" aria-hidden="true"></span>
			Unread
		</a>
	</div>

	<ItemList items={data.items} order={data.order} more={data.more}>
		{#snippet empty()}
			{#if data.paged}
				<p class="empty muted">No more entries.</p>
			{:else if data.hasFeeds}
				<p class="empty muted">{data.unreadOnly ? 'All caught up.' : 'Nothing here.'}</p>
			{:else}
				<p class="empty muted">
					No feeds yet. <a href="/settings/feeds">Add one</a> from a site, YouTube channel or subreddit.
				</p>
			{/if}
		{/snippet}
	</ItemList>
</main>

<style>
	header {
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
	.filters {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.filters :global(.segments) {
		flex: 1;
	}
	/* Visually distinct from the mutually-exclusive Kind tabs: a pill toggle. */
	.unread-toggle {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 34px;
		padding: 0 12px;
		border: 1.5px solid var(--field);
		border-radius: 999px;
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.6px;
		text-transform: uppercase;
		color: var(--muted);
		text-decoration: none;
		transition:
			background-color 0.15s,
			border-color 0.15s,
			color 0.15s,
			opacity 0.1s;
	}
	.unread-toggle:active {
		opacity: 0.65;
	}
	.unread-toggle .dot {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--field);
		transition: background-color 0.15s;
	}
	.unread-toggle.on {
		background: var(--note-bg);
		border-color: color-mix(in oklab, var(--accent) 45%, transparent);
		color: var(--note-ink);
	}
	.unread-toggle.on .dot {
		background: var(--accent);
	}
	.empty {
		text-align: center;
		padding: 32px 16px;
	}
</style>
