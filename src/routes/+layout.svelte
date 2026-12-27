<script lang="ts">
	import type { LayoutProps } from './$types';
	import { afterNavigate, beforeNavigate, refreshAll, onNavigate, snapshot } from '$app/navigation';
	import { navigating, page, updated } from '$app/state';
	import PullToRefresh from '#lib/components/PullToRefresh.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { setUnreadChange } from '#lib/unread.ts';
	// Served with the app (not Google Fonts): no extra connections before text shows.
	import '@fontsource-variable/manrope';
	import '@fontsource-variable/newsreader/standard.css';
	import '@fontsource-variable/newsreader/standard-italic.css';
	import font from '@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2?url';
	import serifFont from '@fontsource-variable/newsreader/files/newsreader-latin-standard-normal.woff2?url';
	import './app.css';

	let { data, children }: LayoutProps = $props();

	// The loaded count, changed by reads on the Feeds page until the next load.
	let unread = $derived(data.unread);
	setUnreadChange((by) => (unread = Math.max(0, unread + by)));

	// The tab being opened lights up on the tap, not when its page has loaded.
	const path = $derived((navigating.to?.url ?? page.url).pathname);
	const tabs = $derived([
		{ href: '/', label: 'Feeds', icon: 'feeds', active: path === '/' },
		{ href: '/later', label: 'Later', icon: 'later', active: path === '/later' },
		{
			href: '/settings',
			label: 'Settings',
			icon: 'settings',
			active: path.startsWith('/settings') || path === '/archive'
		}
	]);

	// Opening another tab (not a page within one): if its data takes over 100ms, its skeleton shows meanwhile.
	let loading = $state<string>();
	$effect(() => {
		const to = navigating.to?.url.pathname;
		const tab = tabs.find((t) => t.href === to);
		if (!tab || to === page.url.pathname) return;
		const timer = setTimeout(() => (loading = tab.label), 100);
		return () => {
			clearTimeout(timer);
			loading = undefined;
		};
	});

	// The pages scroll in here, not the window, so SvelteKit's own scroll handling
	// doesn't reach them: back and forward return to where the page was left, and
	// going somewhere new (or tapping a tab again) starts at the top. It also takes
	// the focus SvelteKit gives the body, so the keys (Space, arrows) scroll it.
	let scroller = $state<HTMLElement>();
	let leftAt: number | undefined;
	beforeNavigate(() => (leftAt ??= scroller?.scrollTop));
	snapshot({
		id: 'scroll',
		// Where it was when the navigation began: a skeleton may have replaced the page since.
		capture: () => leftAt ?? scroller?.scrollTop ?? 0,
		restore: (top: number) => scroller?.scrollTo(0, top)
	});
	afterNavigate(({ type, from, to }) => {
		leftAt = undefined;
		if (type === 'link' || (type === 'goto' && from?.url.href !== to?.url.href)) {
			scroller?.scrollTo(0, 0);
		}
		if (document.activeElement === document.body) scroller?.focus({ preventScroll: true });
	});

	// A new version was deployed: load it fully on the next tap.
	beforeNavigate(({ willUnload, to }) => {
		if (updated.current && !willUnload && to?.url) location.href = to.url.href;
	});

	// Pages crossfade into each other (app.css), where the browser can. The tabs stay put.
	onNavigate((navigation) => {
		if (!document.startViewTransition || navigation.to?.url.pathname === page.url.pathname) return;
		return new Promise((resolve) => {
			document.startViewTransition(async () => {
				resolve();
				await navigation.complete;
			});
		});
	});

	// Coming back to the app from the background: check for a new deploy and reload
	// the page's data in parallel so fresh numbers don't wait on the version check.
	// Not while a dialog is open, so a reload doesn't interrupt a playing video.
	function onVisible() {
		if (document.visibilityState !== 'visible' || document.querySelector('dialog[open]')) return;
		if (data.user) void refreshAll();
		void updated.check().then((changed) => {
			if (changed) location.reload();
		});
	}

	// The unread count on the home-screen icon too. iOS shows it only once
	// notifications are allowed (Settings), and it changes only while the app is open.
	$effect(() => {
		if (!('setAppBadge' in navigator)) return;
		const set = unread ? navigator.setAppBadge(unread) : navigator.clearAppBadge();
		set.catch(() => {});
	});
</script>

<svelte:head>
	<link rel="preload" href={font} as="font" type="font/woff2" crossorigin="anonymous" />
	<link rel="preload" href={serifFont} as="font" type="font/woff2" crossorigin="anonymous" />
</svelte:head>

<svelte:document onvisibilitychange={onVisible} />

<div class="scroll" tabindex="-1" bind:this={scroller}>
	{#if loading}
		<Skeleton title={loading} />
	{:else}
		{@render children()}
	{/if}
</div>

{#if data.user}
	<PullToRefresh {scroller} />
	<!-- Each tab's code loads straight away, so the first tap only waits for data. -->
	<nav class="tabs" aria-label="Main" data-sveltekit-preload-code="eager">
		{#each tabs as tab (tab.href)}
			<a href={tab.href} class:active={tab.active} aria-current={tab.active ? 'page' : undefined}>
				<span class="icon">
					<svg
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="1.8"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						{#if tab.icon === 'later'}
							<!-- A bookmark. -->
							<path d="M7 3.5h10a1 1 0 0 1 1 1V21l-6-4-6 4V4.5a1 1 0 0 1 1-1Z" />
						{:else if tab.icon === 'feeds'}
							<!-- The RSS waves. -->
							<path d="M5 5a14 14 0 0 1 14 14M5 11a8 8 0 0 1 8 8" />
							<circle cx="6" cy="18" r="1.5" fill="currentColor" stroke="none" />
						{:else}
							<circle cx="12" cy="12" r="3" />
							<path
								d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4.9a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.5a7 7 0 0 0-2 1.2l-2.4-.9-2 3.4 2 1.6a7 7 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-.9a7 7 0 0 0 2 1.2L10 21h4l.5-2.5a7 7 0 0 0 2-1.2l2.4.9 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z"
							/>
						{/if}
					</svg>
					{#if tab.icon === 'feeds' && unread}
						<span class="badge">{unread > 99 ? '99+' : unread}</span>
					{:else if tab.icon === 'settings' && data.brokenFeeds}
						<span class="alert-dot" aria-hidden="true"></span>
					{/if}
				</span>
				<span class="label">{tab.label}</span>
				{#if tab.icon === 'feeds' && unread}
					<span class="sr">, {unread} unread</span>
				{:else if tab.icon === 'settings' && data.brokenFeeds}
					<span class="sr">
						, {data.brokenFeeds === 1 ? '1 failing feed' : `${data.brokenFeeds} failing feeds`}
					</span>
				{/if}
			</a>
		{/each}
	</nav>
{/if}

<style>
	.scroll {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		outline: none;
	}

	/* Along the bottom, under a subtle rule. */
	nav {
		flex: none;
		height: calc(var(--tabs) + env(safe-area-inset-bottom));
		padding-bottom: env(safe-area-inset-bottom);
		background: var(--bg);
		border-top: 1px solid var(--line);
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		view-transition-name: tabs;
	}
	nav a {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 3px;
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.7px;
		text-transform: uppercase;
		color: var(--muted);
		text-decoration: none;
		transition: color 0.15s;
	}
	.icon {
		position: relative;
		display: flex;
	}
	.icon svg {
		width: 22px;
		height: 22px;
		transition: scale 0.1s ease-out;
	}
	/* Pressed: the icon shrinks a little. */
	nav a:active .icon svg {
		scale: 0.85;
	}
	/* The open tab: dark, a bolder icon, and a centered accent pill along the top edge. */
	nav a.active {
		color: var(--ink);
	}
	nav a.active::after {
		content: '';
		position: absolute;
		top: 0;
		left: 50%;
		translate: -50% 0;
		width: 28px;
		height: 2.5px;
		border-radius: 0 0 2px 2px;
		background: var(--accent);
	}
	nav a.active .icon svg {
		stroke-width: 2.2;
		color: var(--accent);
	}
	.badge {
		position: absolute;
		top: -6px;
		left: 14px;
		min-width: 18px;
		height: 18px;
		padding: 0 5px;
		border-radius: 999px;
		border: 2px solid var(--bg);
		background: var(--accent);
		color: var(--on-accent);
		font-size: 10px;
		font-weight: 800;
		line-height: 14px;
		text-align: center;
	}
	.alert-dot {
		position: absolute;
		top: -2px;
		right: -2px;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		border: 2px solid var(--bg);
		background: var(--over);
	}

	/* On a laptop: a masthead along the top, words only. */
	@media (min-width: 960px) {
		nav {
			order: -1;
			height: 60px;
			/* In line with the page's column: 384px is half of .page's 832px, less its 32px padding. */
			padding: 0 max(32px, calc(50% - 384px));
			display: flex;
			align-items: center;
			gap: 28px;
			border-top: 0;
			border-bottom: 1px solid var(--line);
		}
		nav::before {
			content: 'Stash';
			margin-right: auto;
			font-family: var(--serif);
			font-size: 24px;
			font-weight: 600;
			font-style: italic;
			color: var(--ink);
		}
		nav a {
			flex-direction: row;
			gap: 6px;
			height: 100%;
			font-size: 12px;
		}
		nav a.active::after {
			top: auto;
			bottom: 0;
			width: 100%;
			height: 2.5px;
			border-radius: 2px 2px 0 0;
		}
		.icon {
			order: 1;
		}
		.icon svg {
			display: none;
		}
		.badge {
			position: static;
			border: 0;
			line-height: 18px;
			font-size: 11px;
		}
		.alert-dot {
			position: static;
			width: 7px;
			height: 7px;
			border: 0;
		}
	}
</style>
