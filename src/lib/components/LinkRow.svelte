<script lang="ts" module>
	/** What a swipe does: its label shows under the row; `away` slides the row off.
	 * On a computer it's a button on the row instead, with this icon. */
	export type Swipe = {
		label: string;
		icon: 'read' | 'unread' | 'later' | 'unlater' | 'archive';
		run: () => unknown;
		away?: boolean;
	};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import { hackUrl, hostOf, youtubeId } from '#lib/kind.ts';
	import { positionOf } from '#lib/positions.svelte.ts';
	import { ago, clock } from '#lib/time.ts';
	import IconButton from './IconButton.svelte';
	import Player from './Player.svelte';

	// A link in a list: title, where it's from and when, and a thumbnail, opening the original
	// page (YouTube videos play in the app instead; Hacker News threads open in Hack on iOS).
	// Swiping it right or left past the threshold does that side's action; with a mouse,
	// those are buttons that show when hovering over it. Buttons (the archive's) to its right.
	let {
		url,
		title,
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
	const hack = $derived(hackUrl(url));
	let playing = $state(false);
	const resume = $derived(video ? positionOf(video) : null);
	const thumb = $derived(image || (video ? `https://i.ytimg.com/vi/${video}/mqdefault.jpg` : null));
	// Images that fail to load (gone, or hotlinking refused) leave just the title.
	let broken = $state(false);

	const THRESHOLD = 80;
	let li: HTMLLIElement;
	let dx = $state(0);
	let dragging = $state(false);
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

	/** Does a swipe's action; `away` slides the row off that way. If it fails (offline, say), the row comes back. */
	function run(s: Swipe, way: number) {
		Promise.resolve(s.run()).catch(() => (dx = 0));
		if (s.away) dx = way * li.offsetWidth;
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
		} else if (hack && ios()) {
			e.preventDefault();
			location.href = hack;
		}
	}
</script>

<li
	bind:this={li}
	class="link-row"
	class:unread
	class:read={unread === false}
	class:mouse
	{onpointerenter}
	{onpointerdown}
	{onpointermove}
	{onpointerup}
	{onpointercancel}
>
	{#if swipe}
		<div class="under" class:left={dx < 0} class:armed={Math.abs(dx) >= THRESHOLD}>
			{swipe.label}
		</div>
	{/if}
	<a
		href={url}
		target="_blank"
		rel="noopener noreferrer"
		draggable="false"
		class:dragging
		class:swiping={dx !== 0}
		style:translate="{dx}px 0"
		{onclick}
	>
		<span class="text">
			<span class="title">{title}</span>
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
					onerror={() => (broken = true)}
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
		<Player id={video} {title} {url} onclose={() => (playing = false)} />
	{/if}
</li>

<style>
	li {
		position: relative;
		display: flex;
		align-items: center;
		/* Vertical drags scroll the page; sideways ones are swipes. */
		touch-action: pan-y;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
	}
	a {
		position: relative;
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 16px;
		padding: 16px 0;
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
		right: 3px;
		bottom: 3px;
		padding: 1px 4px;
		border-radius: 3px;
		background: rgb(0 0 0 / 0.75);
		color: #fff;
		font-size: 11px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	img {
		width: 76px;
		aspect-ratio: 1;
		object-fit: cover;
		background: var(--line);
		filter: saturate(0.6);
	}
	li.read img {
		opacity: 0.6;
	}
	a.dragging {
		transition: none;
	}
	/* A margin between the sliding row and the action under it. */
	a.swiping {
		box-shadow:
			-12px 0 var(--bg),
			12px 0 var(--bg);
	}
	/* Behind the row as it slides: what letting go will do. */
	.under {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		padding: 0 16px;
		background: var(--line);
		color: var(--muted);
		font-weight: 800;
	}
	.under.left {
		justify-content: flex-end;
	}
	.under.armed {
		background: var(--accent);
		color: var(--on-accent);
	}
	.title {
		font-family: var(--serif);
		font-size: 20px;
		font-weight: 500;
		line-height: 1.25;
		display: -webkit-box;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
		overflow-wrap: anywhere;
	}
	/* Read entries step back; unread ones are bold with a dot. */
	li.read .title {
		color: var(--muted);
		font-weight: 500;
	}
	.unread .title {
		font-weight: 700;
	}
	/* Above the title, like a newspaper's kicker. */
	.meta {
		order: -1;
		display: flex;
		align-items: center;
		gap: 4px;
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.8px;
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
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--accent);
	}
	.actions {
		display: flex;
		gap: 2px;
		padding-right: 6px;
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
			transition: background-color 0.15s;
		}
		li:hover {
			background: color-mix(in oklab, var(--bg), var(--ink) 4%);
		}
		a {
			background: inherit;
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
			font-size: 21px;
		}
	}
</style>
