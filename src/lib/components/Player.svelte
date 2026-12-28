<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.ts';
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import { isIos, youtubeAppUrl } from '#lib/kind.ts';
	import { positionOf, savePosition } from '#lib/positions.svelte.ts';

	// A YouTube video playing over the list; closing it stops the video. It starts where it
	// was left, and saves where it's got to as it plays, on closing and when the app's hidden.
	let {
		id,
		title,
		url,
		action,
		onclose
	}: {
		id: string;
		title: string;
		url: string;
		/** Optional one-tap action in the player bar (Archive on Later, Save to Later on Feeds). */
		action?: { label: string; active?: boolean; close?: boolean; run: () => void };
		onclose: () => void;
	} = $props();

	let dialog = $state<HTMLDialogElement>();

	const YOUTUBE = 'https://www.youtube-nocookie.com';
	// Read once (the row makes a new player for each play): saving the position as the video
	// plays mustn't reload it.
	const start = untrack(() => positionOf(id));
	let saved = start;
	let time = start ?? 0;
	let duration = 0;
	let ended = false;

	const open = (d: HTMLDialogElement) => d.showModal();

	// Near the end counts as finished (end screens, credits), which forgets the position.
	// The first few seconds aren't worth saving.
	function save() {
		const at = ended || (duration && time > duration - 20) ? null : Math.floor(time);
		if (at === saved || (at !== null && at < 10)) return;
		saved = at;
		savePosition(id, at);
	}

	// The embed's API without YouTube's script: once told we're listening, the player
	// posts its state (time, duration, playing or ended) several times a second.
	function listen(frame: HTMLIFrameElement) {
		const hello = () =>
			frame.contentWindow?.postMessage(
				JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }),
				YOUTUBE
			);
		const onmessage = (e: MessageEvent) => {
			if (e.origin !== YOUTUBE || e.source !== frame.contentWindow || typeof e.data !== 'string')
				return;
			let info: { duration?: unknown; currentTime?: unknown; playerState?: unknown } | undefined;
			try {
				info = (JSON.parse(e.data) as { info?: typeof info }).info;
			} catch {
				return;
			}
			if (!info) return;
			if (typeof info.duration === 'number') duration = info.duration;
			if (typeof info.currentTime === 'number') time = info.currentTime;
			if (typeof info.playerState === 'number') ended = info.playerState === 0;
			if (ended || Math.abs(time - (saved ?? 0)) >= 15) save();
		};
		const onvisibilitychange = () => document.hidden && save();
		frame.addEventListener('load', hello);
		addEventListener('message', onmessage);
		document.addEventListener('visibilitychange', onvisibilitychange);
		return () => {
			frame.removeEventListener('load', hello);
			removeEventListener('message', onmessage);
			document.removeEventListener('visibilitychange', onvisibilitychange);
		};
	}

	const src = untrack(
		() =>
			`${YOUTUBE}/embed/${id}?autoplay=1&playsinline=1&rel=0&enablejsapi=1&origin=${encodeURIComponent(page.url.origin)}${start ? `&start=${start}` : ''}`
	);

	// In an iOS standalone PWA, target="_blank" opens SFSafariViewController rather than
	// handing off to the YouTube app. Use the custom scheme instead, resuming where we got to.
	function openInYouTube(e: MouseEvent) {
		if (!isIos()) return;
		e.preventDefault();
		const app = youtubeAppUrl(id, time);
		save();
		dialog?.close();
		location.href = app;
	}
</script>

<!-- A tap on the backdrop (the dialog itself, not its contents) closes it. -->
<dialog
	bind:this={dialog}
	{@attach open}
	aria-label={title}
	onclose={() => {
		save();
		onclose();
	}}
	onclick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
>
	<!-- YouTube refuses to play embeds sent without a referrer (the site's policy is same-origin). -->
	<iframe
		{@attach listen}
		{src}
		{title}
		allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
		allowfullscreen
		referrerpolicy="strict-origin-when-cross-origin"
	></iframe>
	<div class="bar">
		<p>{title}</p>
		<div class="controls">
			{#if action}
				<Button
					variant={action.active ? 'secondary' : 'default'}
					size="sm"
					type="button"
					onclick={() => {
						const fn = action.run;
						if (action.close) dialog?.close();
						fn();
					}}
				>
					{action.label}
				</Button>
			{/if}
			<Button
				variant="secondary"
				size="sm"
				href={url}
				target="_blank"
				rel="noopener noreferrer"
				onclick={openInYouTube}
			>
				YouTube
			</Button>
			<form method="dialog"><Button variant="secondary" size="sm">Close</Button></form>
		</div>
	</div>
</dialog>

<style>
	dialog {
		/* Explicit dark tokens: iOS Safari resolves :root's light-dark() variables on :root,
		   ignoring this element's color-scheme: dark. */
		--bg: #141311;
		--ink: #f1ece4;
		--accent: #f2a25c;
		--on-accent: #2a1505;
		--surface: #2b2824;
		--line: #3a3630;
		width: min(100%, 960px);
		max-width: none;
		margin: auto;
		padding: 0;
		border: 0;
		background: var(--bg);
		color: var(--ink);
		color-scheme: dark;
		overflow: hidden;
		transition:
			opacity 0.18s ease-out,
			scale 0.2s ease-out;
	}
	dialog::backdrop {
		background: rgb(0 0 0 / 0.88);
		transition: opacity 0.18s ease-out;
	}
	@starting-style {
		dialog {
			opacity: 0;
			scale: 0.96;
		}
		dialog::backdrop {
			opacity: 0;
		}
	}
	@media (min-width: 640px) {
		dialog {
			width: min(calc(100% - 32px), 960px);
			border-radius: 8px;
			box-shadow: 0 24px 64px rgb(0 0 0 / 0.6);
		}
	}
	iframe {
		display: block;
		width: 100%;
		aspect-ratio: 16 / 9;
		border: 0;
		background: #000;
	}
	.bar {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 12px 14px;
		border-top: 1px solid #2c2925;
	}
	.controls {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 8px;
	}
	p {
		margin: 0;
		font-family: var(--serif);
		font-size: 16px;
		font-weight: 600;
		line-height: 1.3;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	@media (min-width: 640px) {
		.bar {
			flex-direction: row;
			align-items: center;
			gap: 14px;
			padding: 12px 16px;
		}
		p {
			flex: 1;
			min-width: 0;
			-webkit-line-clamp: 1;
			line-clamp: 1;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		dialog,
		dialog::backdrop {
			transition: none;
		}
	}
</style>
