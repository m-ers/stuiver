<script lang="ts">
	let { children } = $props();
</script>

<div class="settings">
	{@render children()}
</div>

<style>
	.settings {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 20px;
	}
</style>
