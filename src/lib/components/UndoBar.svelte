<script lang="ts">
	// "Archived: Some article. Undo", floating above the tabs after an action.
	// It shows as soon as the action is done here, before the server answers.
	let { message, onundo }: { message: string; onundo: () => void } = $props();
</script>

<div class="undo" role="status">
	<span>{message}</span>
	<button type="button" onclick={onundo}>Undo</button>
</div>

<style>
	.undo {
		position: fixed;
		left: 50%;
		bottom: calc(var(--tabs) + 24px + env(safe-area-inset-bottom));
		translate: -50% 0;
		width: min(calc(100% - 32px), 448px);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 6px 6px 6px 16px;
		background: var(--ink);
		color: var(--bg);
		font-weight: 600;
		box-shadow: 0 8px 28px rgb(0 0 0 / 0.18);
		animation: rise 0.2s ease-out;
		z-index: 2;
	}
	span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	button {
		min-height: 40px;
		padding: 0 16px;
		border: 0;
		background: color-mix(in srgb, var(--bg) 18%, transparent);
		color: inherit;
		font-weight: 800;
		cursor: pointer;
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
</style>
