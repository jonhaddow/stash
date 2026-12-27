<script lang="ts" module>
	/** What a swipe does: its label shows under the row; `away` slides the row off.
	 * On a computer it's a button on the row instead, with this icon. */
	export type Swipe = {
		label: string;
		icon: 'read' | 'unread' | 'later' | 'unlater' | 'archive' | 'edit';
		run: () => unknown;
		away?: boolean;
	};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import { hackUrl, hostOf, redditAppUrl, youtubeId } from '#lib/kind.ts';
	import { positionOf } from '#lib/positions.svelte.ts';
	import { ago, clock } from '#lib/time.ts';
	import IconButton from './IconButton.svelte';
	import Player from './Player.svelte';

	// A link in a list: title, where it's from and when, and a thumbnail, opening the original
	// page (YouTube videos play in the app instead; Hacker News and Reddit links open in Hack / Reddit on iOS).
	// Swiping it right or left past the threshold does that side's action; with a mouse,
	// those are buttons that show when hovering over it. Buttons (the archive's) to its right.
	let {
		url,
		title,
		note,
		image,
		duration,
		source,
		at,
		unread,
		saved,
		onopen,
		right,
		left,
		actions
	}: {
		url: string;
		title: string;
		/** Optional short note shown subtly beneath the title. */
		note?: string | null;
		/** A thumbnail; YouTube videos without one get the video's own. */
		image?: string | null;
		/** A video's length in seconds, shown on its thumbnail. */
		duration?: number | null;
		/** Where it's from; the link's site if not given. */
		source?: string;
		at: string;
		/** Feed entries only; saved links have no read state. */
		unread?: boolean;
		/** A feed entry that's in Later. */
		saved?: boolean;
		onopen?: () => void;
		right?: Swipe;
		left?: Swipe;
		actions?: Snippet;
	} = $props();

	const video = $derived(youtubeId(url));
	const app = $derived(hackUrl(url) ?? redditAppUrl(url));
	let playing = $state(false);
	const resume = $derived(video ? positionOf(video) : null);
	const thumb = $derived(image || (video ? `https://i.ytimg.com/vi/${video}/mqdefault.jpg` : null));
	// Images that fail to load (gone, or hotlinking refused) leave just the title.
	// Listened for here, not with onerror: server-rendered, that's an inline handler
	// the CSP blocks, and an image can fail before the page hydrates.
	let broken = $state(false);
	const watchLoad = (img: HTMLImageElement) => {
		const fail = () => (broken = true);
		if (img.complete && !img.naturalWidth) fail();
		img.addEventListener('error', fail);
		return () => img.removeEventListener('error', fail);
	};

	const THRESHOLD = 80;
	let li: HTMLLIElement;
	let dx = $state(0);
	let dragging = $state(false);
	let away = $state(false);
	let start: { x: number; y: number } | null = null;
	// A drag ends with a click on the link, which mustn't open it.
	let swiped = false;
	const swipe = $derived(dx > 0 ? right : dx < 0 ? left : undefined);

	// The buttons show only for a mouse: on a touchscreen laptop a tap also hovers.
	let mouse = $state(false);
	const onpointerenter = (e: PointerEvent) => (mouse = e.pointerType === 'mouse');

	function onpointerdown(e: PointerEvent) {
		mouse = e.pointerType === 'mouse';
		swiped = false;
		// On a computer, a mouse uses the buttons instead: dragging with one is awkward.
		const computer = e.pointerType === 'mouse' && matchMedia('(pointer: fine)').matches;
		if (e.button === 0 && !computer && (right || left)) start = { x: e.clientX, y: e.clientY };
	}

	/** Does a swipe's action; `away` slides the row off and collapses it. If it fails, it comes back. */
	function run(s: Swipe, way: number) {
		Promise.resolve(s.run()).catch(() => {
			dx = 0;
			away = false;
		});
		if (s.away) {
			dx = way * li.offsetWidth;
			away = true;
		}
	}

	function onpointermove(e: PointerEvent) {
		if (!start) return;
		const x = e.clientX - start.x;
		if (!dragging) {
			const y = e.clientY - start.y;
			if (Math.abs(y) > 10 && Math.abs(y) > Math.abs(x)) start = null; // scrolling
			if (!start || Math.abs(x) < 10) return;
			dragging = true;
			li.setPointerCapture(e.pointerId);
		}
		dx = (x > 0 && right) || (x < 0 && left) ? x : 0;
	}

	function onpointerup() {
		start = null;
		if (!dragging) return;
		dragging = false;
		swiped = true;
		if (swipe && Math.abs(dx) >= THRESHOLD) {
			run(swipe, Math.sign(dx));
			if (swipe.away) return;
		}
		dx = 0;
	}

	function onpointercancel() {
		start = null;
		dragging = false;
		dx = 0;
	}

	// iPads say they're Macs, but Macs have no touch screen.
	const ios = () =>
		/iPhone|iPad/.test(navigator.userAgent) ||
		(/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

	function onclick(e: MouseEvent) {
		if (swiped) {
			e.preventDefault();
			return;
		}
		onopen?.();
		if (video) {
			e.preventDefault();
			playing = true;
		} else if (app && ios()) {
			e.preventDefault();
			location.href = app;
		}
	}
</script>

<li
	bind:this={li}
	class="link-row"
	class:unread
	class:read={unread === false}
	class:mouse
	class:away
	{onpointerenter}
	{onpointerdown}
	{onpointermove}
	{onpointerup}
	{onpointercancel}
>
	{#if swipe}
		<div class="under" class:left={dx < 0} class:armed={Math.abs(dx) >= THRESHOLD}>
			<svg
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2.2"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				{#if swipe.icon === 'read'}
					<path d="M5 12.5l4.5 4.5L19 7.5" />
				{:else if swipe.icon === 'unread'}
					<circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />
				{:else if swipe.icon === 'later' || swipe.icon === 'unlater'}
					<path
						d="M7 3.5h10a1 1 0 0 1 1 1V21l-6-4-6 4V4.5a1 1 0 0 1 1-1Z"
						fill={swipe.icon === 'later' ? 'currentColor' : 'none'}
					/>
				{:else if swipe.icon === 'edit'}
					<path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
				{:else}
					<path d="M3.5 4.5h17v4h-17zM5 8.5V19.5h14V8.5M10 12.5h4" />
				{/if}
			</svg>
			<span>{swipe.label}</span>
		</div>
	{/if}
	<a
		href={url}
		target="_blank"
		rel="noopener noreferrer"
		draggable="false"
		class:dragging
		style:translate="{dx}px 0"
		{onclick}
	>
		<span class="text">
			<span class="title">{title}</span>
			{#if note}<span class="note">{note}</span>{/if}
			<span class="meta">
				{#if unread}<span class="dot" aria-label="Unread"></span>{/if}
				<span class="source">{source ?? hostOf(url)}</span>
				<span>· {ago(at)}</span>
				{#if saved}<span class="saved">· In Later</span>{/if}
				{#if resume}<span>· {clock(resume)} in</span>{/if}
			</span>
		</span>
		{#if thumb && !broken}
			<span class="thumb">
				<img
					src={thumb}
					alt=""
					loading="lazy"
					referrerpolicy="no-referrer"
					draggable="false"
					{@attach watchLoad}
				/>
				{#if duration}<span class="length">{clock(duration)}</span>{/if}
				{#if resume && duration}
					<span class="progress" style:width="{Math.min(100, (resume / duration) * 100)}%"></span>
				{/if}
			</span>
		{/if}
	</a>
	{#if left || right}
		<div class="buttons">
			{#if left}<IconButton
					label={left.label}
					icon={left.icon}
					onclick={() => run(left, -1)}
				/>{/if}
			{#if right}<IconButton
					label={right.label}
					icon={right.icon}
					onclick={() => run(right, 1)}
				/>{/if}
		</div>
	{/if}
	{#if actions}<div class="actions">{@render actions()}</div>{/if}
	{#if playing && video}
		<Player
			id={video}
			{title}
			{url}
			action={right?.icon === 'archive'
				? { label: 'Archive', close: true, run: () => run(right, 1) }
				: left && (left.icon === 'later' || left.icon === 'unlater')
					? {
							label: left.icon === 'later' ? 'Save to Later' : 'In Later',
							active: left.icon === 'unlater',
							run: () => run(left, -1)
						}
					: undefined}
			onclose={() => (playing = false)}
		/>
	{/if}
</li>

<style>
	/* Bleed rows edge-to-edge on mobile so swipes don't clip 16px inside the screen. */
	:global(.list:has(> .link-row)) {
		margin-inline: -16px;
	}
	li {
		position: relative;
		display: flex;
		align-items: center;
		max-height: 240px;
		overflow: hidden;
		/* Vertical drags scroll the page; sideways ones are swipes. */
		touch-action: pan-y;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
		transition:
			max-height 180ms ease-out 140ms,
			opacity 160ms ease-out 140ms;
	}
	li.away {
		max-height: 0;
		opacity: 0;
		border-top-color: transparent;
	}
	a {
		position: relative;
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 14px 16px;
		text-decoration: none;
		background: var(--bg);
		transition:
			translate 0.2s ease-out,
			background-color 0.15s;
	}
	/* Pressed, and not being swiped: shaded a touch. */
	a:active:not(.dragging) {
		background: color-mix(in oklab, var(--bg), var(--ink) 5%);
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.thumb {
		position: relative;
		flex-shrink: 0;
		display: flex;
		border-radius: 4px;
		overflow: hidden;
		background: var(--surface);
		box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--ink) 8%, transparent);
	}
	/* How far into a started video, along the thumbnail's foot. */
	.progress {
		position: absolute;
		left: 0;
		bottom: 0;
		height: 3px;
		background: #e00;
	}
	/* In the corner, as on YouTube. */
	.length {
		position: absolute;
		right: 4px;
		bottom: 4px;
		padding: 1px 5px;
		border-radius: 2px;
		background: rgb(0 0 0 / 0.78);
		color: #fff;
		font-size: 10px;
		font-weight: 700;
		line-height: 1.4;
		font-variant-numeric: tabular-nums;
	}
	img {
		width: 88px;
		aspect-ratio: 16 / 10;
		object-fit: cover;
		background: var(--surface);
	}
	li.read img {
		opacity: 0.55;
	}
	a.dragging {
		transition: none;
	}
	/* Behind the row as it slides: what letting go will do. */
	.under {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 0 20px;
		background: var(--surface);
		color: var(--muted);
		font-size: 13px;
		font-weight: 700;
		letter-spacing: 0.3px;
		transition:
			background-color 0.14s ease-out,
			color 0.14s ease-out;
	}
	.under svg {
		width: 18px;
		height: 18px;
		flex-shrink: 0;
		transition: scale 0.16s cubic-bezier(0.34, 1.56, 0.64, 1);
	}
	/* row-reverse flips the main axis, so flex-start aligns the icon+label to the right edge. */
	.under.left {
		flex-direction: row-reverse;
		justify-content: flex-start;
	}
	.under.armed {
		background: var(--accent);
		color: var(--on-accent);
	}
	.under.armed svg {
		scale: 1.15;
	}
	.title {
		font-family: var(--serif);
		font-size: 19px;
		font-weight: 450;
		line-height: 1.25;
		font-optical-sizing: auto;
		display: -webkit-box;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
		overflow-wrap: anywhere;
	}
	.note {
		font-size: 13.5px;
		line-height: 1.4;
		color: var(--muted);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		overflow-wrap: anywhere;
	}
	/* Read entries step back; unread ones are bold with a dot. */
	li.read .title {
		color: var(--muted);
		font-weight: 420;
	}
	.unread .title {
		font-weight: 650;
	}
	/* Above the title, like a newspaper's kicker. */
	.meta {
		order: -1;
		display: flex;
		align-items: center;
		gap: 5px;
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.6px;
		text-transform: uppercase;
		color: var(--muted);
		min-width: 0;
	}
	.source {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.meta > span:not(.source) {
		flex-shrink: 0;
	}
	.dot {
		flex-shrink: 0;
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--accent);
	}
	.actions {
		display: flex;
		gap: 2px;
		padding-right: 10px;
	}
	.saved {
		color: var(--accent);
		font-weight: 700;
	}
	/* Swipes' buttons, for a mouse: they show while hovering over the row (or tabbing to them). */
	.buttons {
		display: none;
	}
	@media (hover: hover) and (pointer: fine) {
		/* The shade reaches past the column's edge, so the text stays in line with the header. */
		:global(.list:has(> .link-row)) {
			margin-inline: -12px;
		}
		li {
			padding: 0 12px;
			background: var(--bg);
			border-radius: 4px;
			transition:
				background-color 0.15s,
				max-height 180ms ease-out 140ms,
				opacity 160ms ease-out 140ms;
		}
		li:hover {
			background: color-mix(in oklab, var(--bg), var(--ink) 4%);
		}
		a {
			padding: 14px 0;
			background: inherit;
		}
		.actions {
			padding-right: 0;
		}
		.buttons {
			display: flex;
			gap: 2px;
			margin-left: 12px;
			opacity: 0;
			pointer-events: none;
			transition: opacity 0.15s;
		}
		li.mouse:hover .buttons,
		.buttons:focus-within {
			opacity: 1;
			pointer-events: auto;
		}
	}
	/* Laptops: bigger pictures. */
	@media (min-width: 960px) {
		img {
			width: 128px;
			aspect-ratio: 16 / 10;
		}
		.title {
			font-size: 20px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		li {
			transition: none;
		}
	}
</style>
