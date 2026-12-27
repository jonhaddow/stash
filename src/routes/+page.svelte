<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.ts';
	import FeedPicker from '#lib/components/FeedPicker.svelte';
	import ItemList from '#lib/components/ItemList.svelte';
	import KindFilter from '#lib/components/KindFilter.svelte';
	import OrderPicker from '#lib/components/OrderPicker.svelte';
	import { withParam } from '#lib/with-param.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let itemList = $state<{
		markAll: (label: string, params: { feedId?: number; kind?: string | null }) => void;
	}>();
	// Optimistic delta over `data`, reset automatically whenever `data` reloads.
	let unreadDelta = $derived((void data, 0));

	const totalUnread = $derived(
		data.feedGroups.reduce((sum, g) => sum + g.feeds.reduce((s, f) => s + f.unread, 0), 0)
	);
	const baseUnread = $derived(
		data.kind
			? data.items.filter((i) => !i.readAt).length
			: (data.activeFeed?.unread ?? totalUnread)
	);
	const unreadInView = $derived(Math.max(0, baseUnread + unreadDelta));
	const capped = $derived(!!(data.kind && data.more));

	function markAllRead() {
		const label = data.activeFeed
			? `Marked ${data.activeFeed.title} read`
			: capped
				? 'Marked all read'
				: `Marked ${unreadInView} read`;
		itemList?.markAll(label, { feedId: data.activeFeed?.id, kind: data.kind });
	}
</script>

<svelte:head>
	<title>{data.activeFeed ? `${data.activeFeed.title} · ` : ''}Feeds · Stash</title>
</svelte:head>

<main class="page">
	<header>
		<div class="title-row">
			<h1>Feeds</h1>
			<div class="end">
				<Button variant="ghost" size="sm" href="/settings/feeds">
					Manage
					{#if data.brokenFeeds}
						<span class="broken-dot" aria-hidden="true"></span>
						<span class="sr">
							, {data.brokenFeeds === 1 ? '1 failing feed' : `${data.brokenFeeds} failing feeds`}
						</span>
					{/if}
				</Button>
				<OrderPicker list="feeds" order={data.order} />
			</div>
		</div>
		{#if data.hasFeeds}
			<div class="dateline">
				<div class="dateline-left">
					<FeedPicker groups={data.feedGroups} active={data.activeFeed} {totalUnread} />
					<span class="muted">{unreadInView}{capped ? '+' : ''} unread</span>
				</div>
				{#if unreadInView > 0}
					<button type="button" class="mark-all" onclick={markAllRead}>Mark all read</button>
				{/if}
			</div>
		{/if}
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

	<ItemList
		bind:this={itemList}
		onunread={(by: number) => {
			unreadDelta += by;
		}}
		items={data.items}
		order={data.order}
		more={data.more}
	>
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
		flex-direction: column;
		gap: 8px;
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
	.broken-dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--over);
	}
	.dateline {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		font-size: 12px;
		font-weight: 600;
	}
	.dateline-left {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}
	.mark-all {
		border: 0;
		background: none;
		padding: 4px 0;
		color: var(--accent);
		font-size: 12px;
		font-weight: 700;
		cursor: pointer;
		white-space: nowrap;
		transition: opacity 0.1s;
	}
	.mark-all:active {
		opacity: 0.6;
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
