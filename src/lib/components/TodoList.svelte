<script lang="ts" module>
	export type Todo = {
		href: string;
		name: string;
		/** A few words on it; in red when something is late. */
		note?: string;
		late?: boolean;
		amount?: string;
	};
</script>

<script lang="ts">
	import { ChevronRight } from '@lucide/svelte';

	let { items }: { items: Todo[] } = $props();
</script>

<!-- What waits for the owner, one line each, leading to where it is done. -->
<ul>
	{#each items as item (item.href)}
		<li>
			<a href={item.href}>
				<span class="text">
					<span class="name">{item.name}</span>
					{#if item.note}
						<span class={{ note: true, late: item.late }}>{item.note}</span>
					{/if}
				</span>
				{#if item.amount}
					<span class="amount figures">{item.amount}</span>
				{/if}
				<ChevronRight size={18} aria-hidden="true" />
			</a>
		</li>
	{/each}
</ul>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li + li {
		border-top: 1px solid var(--rule);
	}
	a {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: var(--tap);
		padding: 9px 0;
		color: var(--ink);
		text-decoration: none;
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 12px;
	}
	.name {
		font-weight: 650;
	}
	a:hover .name {
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.note {
		color: var(--muted);
		font-size: 0.9375rem;
	}
	.note.late {
		color: var(--serious);
	}
	.amount {
		font-weight: 700;
	}
	a :global(svg) {
		flex: none;
		color: var(--muted);
	}
</style>
