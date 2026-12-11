<script lang="ts">
	import { withParam } from '#lib/with-param.ts';
	import SyncStatus from './SyncStatus.svelte';

	type PickerFeed = {
		id: number;
		title: string;
		lastStatus: 'ok' | 'not-modified' | 'error' | null;
		unread: number;
	};

	let {
		groups,
		active,
		totalUnread
	}: {
		groups: { name: string; feeds: PickerFeed[] }[];
		active: { id: number; title: string } | null;
		totalUnread: number;
	} = $props();

	let open = $state(false);
	const show = (d: HTMLDialogElement) => d.showModal();
</script>

<button
	type="button"
	class="feed-pill"
	class:filtered={!!active}
	aria-haspopup="dialog"
	onclick={() => (open = true)}
>
	<span class="label">{active ? active.title : 'All feeds'}</span>
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
		<path d="m6 9 6 6 6-6" />
	</svg>
</button>

{#if open}
	<dialog
		{@attach show}
		aria-label="Filter by feed"
		onclose={() => (open = false)}
		onclick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
	>
		<div class="sheet">
			<div class="handle" aria-hidden="true"></div>
			<header class="sheet-head">
				<h2>Filter by feed</h2>
				<form method="dialog"><button class="done">Done</button></form>
			</header>

			<div class="body">
				<a
					class="row"
					class:active={!active}
					href={withParam('feed', null)}
					data-sveltekit-replacestate
					onclick={() => (open = false)}
				>
					<span class="name">All feeds</span>
					<span class="count" class:has={totalUnread > 0}>{totalUnread}</span>
				</a>

				{#each groups as g (g.name)}
					<p class="group-label">{g.name}</p>
					{#each g.feeds as f (f.id)}
						<a
							class="row"
							class:active={active?.id === f.id}
							href={withParam('feed', String(f.id))}
							data-sveltekit-replacestate
							onclick={() => (open = false)}
						>
							<SyncStatus status={f.lastStatus} />
							<span class="name">{f.title}</span>
							<span class="count" class:has={f.unread > 0}>{f.unread}</span>
						</a>
					{/each}
				{/each}
			</div>
		</div>
	</dialog>
{/if}

<style>
	.feed-pill {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		max-width: 180px;
		min-height: 28px;
		padding: 0 10px;
		border: 1px solid var(--field);
		border-radius: 999px;
		background: var(--bg);
		color: var(--ink);
		font-size: 12px;
		font-weight: 700;
		cursor: pointer;
		transition:
			background-color 0.15s,
			border-color 0.15s,
			opacity 0.1s;
	}
	.feed-pill:active {
		opacity: 0.7;
	}
	.feed-pill.filtered {
		background: var(--note-bg);
		border-color: color-mix(in oklab, var(--accent) 45%, transparent);
		color: var(--note-ink);
	}
	.label {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.feed-pill svg {
		width: 13px;
		height: 13px;
		flex-shrink: 0;
	}

	dialog {
		width: 100%;
		max-width: none;
		margin: auto 0 0;
		padding: 0;
		border: 0;
		border-top: 1px solid var(--line);
		border-radius: 14px 14px 0 0;
		background: var(--bg);
		color: var(--ink);
		overflow: hidden;
		transition:
			opacity 0.16s ease-out,
			translate 0.2s ease-out;
	}
	dialog::backdrop {
		background: rgb(0 0 0 / 0.45);
		transition: opacity 0.16s ease-out;
	}
	@starting-style {
		dialog {
			opacity: 0;
			translate: 0 24px;
		}
		dialog::backdrop {
			opacity: 0;
		}
	}
	@media (min-width: 640px) {
		dialog {
			width: min(calc(100% - 32px), 420px);
			margin: auto;
			border: 1px solid var(--line);
			border-radius: 10px;
		}
		.handle {
			display: none;
		}
	}
	.sheet {
		display: flex;
		flex-direction: column;
		max-height: 75dvh;
		padding: 10px 16px calc(16px + env(safe-area-inset-bottom));
	}
	.handle {
		width: 36px;
		height: 4px;
		border-radius: 999px;
		background: var(--field);
		margin: 0 auto 8px;
		flex-shrink: 0;
	}
	.sheet-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-bottom: 10px;
		border-bottom: 1px solid var(--line);
		flex-shrink: 0;
	}
	.done {
		border: 0;
		background: none;
		color: var(--accent);
		font-size: 14px;
		font-weight: 700;
		padding: 6px 4px;
		cursor: pointer;
	}
	.body {
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding-top: 8px;
	}
	.group-label {
		margin: 10px 0 2px;
		padding: 0 8px;
		font-size: 11px;
		font-weight: 800;
		letter-spacing: 0.8px;
		text-transform: uppercase;
		color: var(--muted);
	}
	.row {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 44px;
		padding: 0 10px;
		border-radius: 6px;
		text-decoration: none;
		font-size: 15px;
		font-weight: 600;
		transition: background-color 0.1s;
	}
	.row:hover,
	.row:active {
		background: var(--surface);
	}
	.row.active {
		background: var(--note-bg);
		color: var(--note-ink);
	}
	.name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.count {
		flex-shrink: 0;
		min-width: 22px;
		padding: 1px 7px;
		border-radius: 999px;
		background: var(--surface);
		color: var(--muted);
		font-size: 12px;
		font-weight: 800;
		text-align: center;
	}
	.count.has {
		background: var(--accent);
		color: var(--on-accent);
	}
	@media (prefers-reduced-motion: reduce) {
		dialog,
		dialog::backdrop {
			transition: none;
		}
	}
</style>
