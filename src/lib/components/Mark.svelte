<script lang="ts">
	// Stuiver's mark: a coin with two straight notches. What remains reads as the S of
	// Stuiver, and just as well as a 5: a stuiver was worth five cents.
	let { size = 28 }: { size?: number } = $props();
	const id = $props.id();
</script>

<svg class="mark" width={size} height={size} viewBox="2 2 60 60" aria-hidden="true">
	<mask id="{id}-notches">
		<circle cx="32" cy="32" r="30" fill="#fff" />
		<rect x="20" y="19" width="60" height="8" rx="4" fill="#000" />
		<rect x="-16" y="37" width="60" height="8" rx="4" fill="#000" />
	</mask>
	<rect width="64" height="64" mask="url(#{id}-notches)" />
</svg>

<style>
	.mark {
		flex: none;
		display: block;
		fill: var(--mark);
	}
</style>
