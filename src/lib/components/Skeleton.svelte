<script lang="ts">
	// A page still loading, after a tab is tapped: its heading straight away, and
	// grey rows where its list will be.
	let { title }: { title: string } = $props();
</script>

<main class="page" aria-busy="true">
	<header><h1>{title}</h1></header>
	{#if title === 'Settings'}
		<div class="settings-bones" aria-hidden="true">
			<span class="bar"></span>
			<span class="bar"></span>
			<span class="block"></span>
		</div>
	{:else}
		<span class="bar"></span>
		<ul class="list" aria-hidden="true">
			{#each { length: 6 }, i (i)}
				<li>
					<span class="text">
						<span class="line short"></span>
						<span class="line"></span>
					</span>
					<span class="thumb"></span>
				</li>
			{/each}
		</ul>
	{/if}
</main>

<style>
	li {
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 14px 0;
	}
	.text {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.settings-bones {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.line,
	.thumb,
	.bar,
	.block {
		display: block;
		border-radius: 4px;
		background: linear-gradient(90deg, var(--surface) 25%, var(--line) 50%, var(--surface) 75%);
		background-size: 200% 100%;
		animation: shimmer 1.4s ease-in-out infinite;
	}
	.line {
		height: 18px;
		width: 85%;
	}
	.short {
		height: 11px;
		width: 38%;
	}
	.thumb {
		width: 88px;
		aspect-ratio: 16 / 10;
	}
	.bar {
		height: 40px;
	}
	.block {
		height: 96px;
	}
	@keyframes shimmer {
		from {
			background-position: 200% 0;
		}
		to {
			background-position: -200% 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.line,
		.thumb,
		.bar,
		.block {
			animation: none;
		}
	}
</style>
