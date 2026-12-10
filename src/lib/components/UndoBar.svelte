<script lang="ts">
	// "Archived: Some article. Undo", floating above the tabs after an action.
	// It shows as soon as the action is done here, before the server answers,
	// and dismisses itself after a few seconds (pausing while hovered or focused).
	let {
		message,
		onundo,
		ondismiss
	}: { message: string; onundo: () => void; ondismiss?: () => void } = $props();

	let hovered = $state(false);
	let focused = $state(false);
	const paused = $derived(hovered || focused);
	let remaining = 5000;
	$effect(() => {
		if (!ondismiss || paused) return;
		const started = Date.now();
		const timer = setTimeout(ondismiss, remaining);
		return () => {
			clearTimeout(timer);
			remaining = Math.max(0, remaining - (Date.now() - started));
		};
	});
</script>

<div
	class="undo"
	class:paused
	role="status"
	onpointerenter={() => (hovered = true)}
	onpointerleave={() => (hovered = false)}
	onfocusin={() => (focused = true)}
	onfocusout={() => (focused = false)}
>
	<span>{message}</span>
	<button type="button" onclick={onundo}>Undo</button>
	{#if ondismiss}<i class="timer" aria-hidden="true"></i>{/if}
</div>

<style>
	.undo {
		position: fixed;
		left: 50%;
		bottom: calc(var(--tabs) + 16px + env(safe-area-inset-bottom));
		translate: -50% 0;
		width: min(calc(100% - 32px), 448px);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 6px 6px 6px 16px;
		border-radius: 6px;
		overflow: hidden;
		background: var(--ink);
		color: var(--bg);
		font-size: 14px;
		font-weight: 600;
		box-shadow: 0 8px 28px rgb(0 0 0 / 0.22);
		animation: rise 0.2s ease-out;
		z-index: 2;
	}
	span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	button {
		min-height: 36px;
		padding: 0 14px;
		border: 0;
		border-radius: 4px;
		background: color-mix(in srgb, var(--bg) 16%, transparent);
		color: inherit;
		font-weight: 800;
		cursor: pointer;
		transition: background-color 0.1s;
	}
	button:active {
		background: color-mix(in srgb, var(--bg) 28%, transparent);
	}
	.timer {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		height: 2px;
		background: var(--accent);
		transform-origin: left;
		animation: drain 5s linear forwards;
	}
	.paused .timer {
		animation-play-state: paused;
	}
	/* On a laptop the tabs are along the top. */
	@media (min-width: 960px) {
		.undo {
			bottom: calc(24px + env(safe-area-inset-bottom));
		}
	}
	@keyframes rise {
		from {
			opacity: 0;
			translate: -50% 12px;
		}
	}
	@keyframes drain {
		to {
			scale: 0 1;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.undo,
		.timer {
			animation: none;
		}
	}
</style>
