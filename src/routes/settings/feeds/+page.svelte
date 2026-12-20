<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.ts';
	import { enhance } from '$app/forms';
	import { slide } from 'svelte/transition';
	import FeedOptions from '#lib/components/FeedOptions.svelte';
	import { feedType, searches, subredditNamed } from '#lib/feed-url.ts';
	import SyncStatus from '#lib/components/SyncStatus.svelte';
	import { ago } from '#lib/time.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let busy = $state('');
	let retryingId = $state<number | null>(null);
	// svelte-ignore state_referenced_locally
	let showAdd = $state(data.count === 0 || !!(form?.error || form?.found));
	// svelte-ignore state_referenced_locally
	let text = $state(form?.url ?? '');
	// svelte-ignore state_referenced_locally
	let type = $state(feedType(form?.type));
	const search = $derived(searches(type, text));
	const reddit = $derived(type === 'reddit' ? subredditNamed(text) : null);
	// Results for what's in the box now, not for something typed before.
	const found = $derived(
		form?.found && form.url === text.trim() && form.type === type ? form.found : null
	);
	const failing = $derived(
		data.groups.flatMap((g) => g.feeds).filter((f) => f.lastStatus === 'error')
	);

	const TYPES = [
		{
			value: 'youtube',
			label: 'YouTube',
			field: 'Channel name, @handle or link',
			placeholder: 'e.g. veritasium'
		},
		{ value: 'reddit', label: 'Reddit', field: 'Subreddit', placeholder: 'e.g. rust' },
		{
			value: 'rss',
			label: 'RSS',
			field: 'Site or feed link, or a name',
			placeholder: 'e.g. daringfireball.net'
		}
	] as const;
	const current = $derived(TYPES.find((t) => t.value === type)!);
</script>

<svelte:head>
	<title>Feeds · Settings · Stash</title>
</svelte:head>

<main class="page">
	<header>
		<a class="back" href="/settings">‹ Settings</a>
		<div class="title-row">
			<h1>Feeds</h1>
			<Button
				variant={showAdd ? 'secondary' : 'default'}
				size="sm"
				type="button"
				aria-expanded={showAdd}
				onclick={() => (showAdd = !showAdd)}
			>
				{showAdd ? 'Close' : '+ Add feed'}
			</Button>
		</div>
	</header>

	{#if form?.added}<p class="note" role="status">Added {form.added}</p>{/if}
	{#if form?.fetched}
		{#if form.fetched.status === 'error'}
			<p class="error" role="alert">
				Couldn’t sync {form.fetched.title}: {form.fetched.error ?? 'Unknown error'}
			</p>
		{:else}
			<p class="note" role="status">
				{form.fetched.title}: {form.fetched.itemsAdded
					? `+${form.fetched.itemsAdded} new`
					: 'up to date'}
			</p>
		{/if}
	{/if}

	{#if showAdd}
		<form
			class="add"
			method="POST"
			action="?/add"
			transition:slide={{ duration: 160 }}
			use:enhance={({ action }) => {
				busy = action.search.includes('search') ? 'Searching…' : 'Finding the feed…';
				return async ({ result, update }) => {
					await update({ reset: false });
					if (result.type === 'success' && result.data?.added) {
						text = '';
						showAdd = false;
					} else if (result.type === 'failure') {
						showAdd = true;
					}
					busy = '';
				};
			}}
		>
			<h2 id="add">Add a feed</h2>
			<div class="segments" role="radiogroup" aria-label="Kind of feed">
				{#each TYPES as t (t.value)}
					<label>
						<input type="radio" name="type" value={t.value} bind:group={type} />{t.label}
					</label>
				{/each}
			</div>
			<label class="field">
				{current.field}
				<input
					name="url"
					autocomplete="off"
					autocapitalize="off"
					spellcheck="false"
					enterkeyhint={search ? 'search' : 'go'}
					placeholder={current.placeholder}
					bind:value={text}
					required
				/>
			</label>
			<!-- Restarts with a pasted link's options, not as a name is typed. -->
			{#key reddit && `${reddit.sort} ${reddit.t} ${reddit.limit}`}
				<FeedOptions {reddit} youtube={type === 'youtube' ? { shorts: true } : null} />
			{/key}
			{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
			{#if search}
				<Button formaction="?/search" disabled={!!busy}>{busy || 'Search'}</Button>
			{:else}
				<Button disabled={!!busy}>{busy || 'Add'}</Button>
			{/if}
			{#if found}
				{#if found.length}
					<ul class="list found">
						{#each found as r (r.url)}
							<li>
								{#if r.icon}<img
										src={r.icon}
										alt=""
										width="40"
										height="40"
										loading="lazy"
										referrerpolicy="no-referrer"
									/>{:else}<span class="icon"></span>{/if}
								<span class="what">
									<span class="name">{r.title}</span>
									<span class="muted detail">{r.detail}</span>
								</span>
								<Button
									variant="secondary"
									size="sm"
									name="pick"
									value={r.url}
									disabled={!!busy}
									aria-label="Add {r.title}"
								>
									Add
								</Button>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="muted">Nothing found. Try a link to the site instead.</p>
				{/if}
			{/if}
		</form>
	{/if}

	{#if failing.length}
		<section class="failing" aria-label="Failing feeds">
			<p class="failing-head">
				<SyncStatus status="error" />
				{failing.length === 1 ? '1 feed failed to sync' : `${failing.length} feeds failed to sync`}
			</p>
			{#each failing as f (f.id)}
				<div class="failing-row">
					<div class="failing-info">
						<span class="failing-name">{f.title}</span>
						{#if f.lastError}<span class="failing-err">· {f.lastError}</span>{/if}
					</div>
					<form
						method="POST"
						action="?/fetch"
						use:enhance={() => {
							retryingId = f.id;
							return async ({ update }) => {
								await update();
								retryingId = null;
							};
						}}
					>
						<input type="hidden" name="id" value={f.id} />
						<Button variant="secondary" size="sm" disabled={retryingId === f.id}>
							{retryingId === f.id ? 'Retrying…' : 'Retry'}
						</Button>
					</form>
				</div>
			{/each}
		</section>
	{/if}

	{#each data.groups as g (g.name)}
		<section class="group">
			<h2>{g.name}</h2>
			<ul class="list">
				{#each g.feeds as f (f.id)}
					<li>
						<a href="/settings/feeds/{f.id}">
							<SyncStatus status={f.lastStatus} />
							<span class="name">{f.title}</span>
							{#if f.unread}
								<span class="count" aria-label="{f.unread} unread">{f.unread}</span>
							{/if}
							<span class="muted when">
								{#if f.lastStatus === 'error'}<span class="over">
										failed
									</span>{:else if f.lastFetchedAt}{ago(f.lastFetchedAt)}{/if}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/each}
</main>

<style>
	header {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.title-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.add {
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding: 14px;
		border-radius: 6px;
		background: var(--surface);
	}
	.failing {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 12px 14px;
		border-radius: 6px;
		background: var(--alert-bg);
		color: var(--alert-ink);
	}
	.failing-head {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 13px;
		font-weight: 700;
	}
	.failing-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
	}
	.failing-info {
		flex: 1;
		min-width: 0;
		font-size: 13px;
		text-decoration: none;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.failing-name {
		font-weight: 700;
	}
	.failing-err {
		opacity: 0.85;
	}
	.found li {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 10px 0;
	}
	.found img,
	.found .icon {
		width: 40px;
		height: 40px;
		flex-shrink: 0;
		border-radius: 4px;
		object-fit: cover;
		background: var(--line);
	}
	.what {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.detail {
		font-size: 13px;
	}
	.group {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.list a {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 14px 0;
		text-decoration: none;
	}
	.name {
		flex: 1;
		min-width: 0;
		font-weight: 650;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.count {
		flex-shrink: 0;
		min-width: 22px;
		padding: 1px 7px;
		border-radius: 999px;
		background: var(--accent);
		color: var(--on-accent);
		font-size: 11px;
		font-weight: 800;
		text-align: center;
	}
	.when {
		font-size: 13px;
		flex-shrink: 0;
	}
</style>
