<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.ts';
	import { enhance } from '$app/forms';
	import FeedOptions from '#lib/components/FeedOptions.svelte';
	import { feedType, searches, subredditNamed } from '#lib/feed-url.ts';
	import SyncStatus from '#lib/components/SyncStatus.svelte';
	import { ago } from '#lib/time.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let busy = $state('');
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
		<h1>Feeds</h1>
	</header>

	<form
		class="add"
		method="POST"
		action="?/add"
		use:enhance={({ action }) => {
			busy = action.search.includes('search') ? 'Searching…' : 'Finding the feed…';
			return async ({ result, update }) => {
				await update({ reset: false });
				if (result.type === 'success' && result.data?.added) text = '';
				busy = '';
			};
		}}
	>
		<h2 id="add">Add a feed</h2>
		<div class="segments" role="radiogroup" aria-label="Kind of feed">
			{#each TYPES as t (t.value)}
				<label><input type="radio" name="type" value={t.value} bind:group={type} />{t.label}</label>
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
		{#if form?.added}<p class="note" role="status">Added {form.added}</p>{/if}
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

	{#each data.groups as g (g.name)}
		<section class="group">
			<h2>{g.name}</h2>
			<ul class="list">
				{#each g.feeds as f (f.id)}
					<li>
						<a href="/settings/feeds/{f.id}">
							<SyncStatus status={f.lastStatus} />
							<span class="name">{f.title}</span>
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
	.add {
		display: flex;
		flex-direction: column;
		gap: 14px;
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
		gap: 10px;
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
	.when {
		font-size: 13px;
		flex-shrink: 0;
	}
</style>
