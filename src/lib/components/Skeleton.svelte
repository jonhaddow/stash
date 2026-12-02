<script lang="ts">
	// A page still loading, after a tab is tapped: its heading straight away, and
	// grey rows where its list will be.
	let { title }: { title: string } = $props();
</script>

<main class="page" aria-busy="true">
	<header><h1>{title}</h1></header>
	<span class="bar"></span>
	<ul class="list" aria-hidden="true">
		{#each { length: 6 }, i (i)}
			<li>
				<span class="text">
					<span class="line"></span>
					<span class="line short"></span>
				</span>
				<span class="thumb"></span>
			</li>
		{/each}
	</ul>
</main>

<style>
	li {
		display: flex;
		align-items: center;
		gap: 16px;
		padding: 16px 0;
	}
	.text {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.line,
	.thumb,
	.bar {
		display: block;
		background: var(--line);
		animation: pulse 1.2s ease-in-out infinite alternate;
	}
	.line {
		height: 16px;
		width: 85%;
	}
	.short {
		height: 12px;
		width: 40%;
	}
	.thumb {
		width: 76px;
		aspect-ratio: 1;
	}
	.bar {
		height: 46px;
	}
	@keyframes pulse {
		to {
			opacity: 0.45;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.line,
		.thumb,
		.bar {
			animation: none;
		}
	}
</style>
