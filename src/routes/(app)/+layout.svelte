<script lang="ts">
	import { page } from '$app/state';
	import Mark from '#lib/components/Mark.svelte';
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
	const t = $derived(pageTexts());

	// More entries (Facturen, Kosten, Btw) join this list as they are built.
	const links = $derived([
		{ href: '/', label: t.menu.overview, icon: 'M4 20V10M10 20V4M16 20v-7M22 20H2' },
		{
			href: '/settings',
			label: t.menu.settings,
			icon: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5'
		}
	]);

	const isCurrent = (href: string) =>
		href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href);
</script>

<a class="skip" href="#content">{t.menu.skipToContent}</a>

<div class="shell">
	<header class="top">
		<a class="mark" href="/" aria-label={t.menu.home}>
			<Mark size={28} />
			<span>Stuiver</span>
		</a>
		{#if data.companyName}
			<span class="company">{data.companyName}</span>
		{/if}
	</header>

	<nav aria-label={t.menu.label}>
		{#each links as link (link.href)}
			<a href={link.href} aria-current={isCurrent(link.href) ? 'page' : undefined}>
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d={link.icon} /></svg>
				{link.label}
			</a>
		{/each}
	</nav>

	<main id="content">
		{@render children()}
	</main>
</div>

<style>
	.skip {
		position: absolute;
		left: 12px;
		top: -60px;
		z-index: 10;
		background: var(--surface);
		padding: 10px 14px;
		border-radius: var(--radius);
	}
	.skip:focus {
		top: 12px;
	}

	.shell {
		min-height: 100dvh;
		display: grid;
		grid-template-rows: auto 1fr;
		/* minmax(0, …): long names are cut off or wrapped instead of widening the page. */
		grid-template-columns: minmax(0, 1fr);
	}

	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		padding: 12px 20px;
		padding-top: calc(12px + env(safe-area-inset-top));
		background: var(--surface);
		border-bottom: 1px solid var(--rule);
	}
	.mark {
		flex: none;
		display: flex;
		align-items: center;
		gap: 10px;
		color: var(--ink);
		text-decoration: none;
		font-size: 1.3125rem;
		font-weight: 800;
		letter-spacing: -0.02em;
	}
	.company {
		color: var(--muted);
		font-size: 0.9375rem;
		text-align: right;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	main {
		width: 100%;
		max-width: 44rem;
		padding: 24px 16px calc(104px + env(safe-area-inset-bottom));
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 20px;
		align-content: start;
	}

	/* Phone: the menu sits under your thumb. */
	nav {
		position: fixed;
		inset: auto 0 0 0;
		z-index: 5;
		display: flex;
		justify-content: space-around;
		background: var(--surface);
		border-top: 1px solid var(--rule);
		padding: 6px 8px calc(6px + env(safe-area-inset-bottom));
	}
	nav a {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 2px;
		min-width: 88px;
		min-height: var(--tap);
		padding: 6px 8px;
		border-radius: var(--radius);
		color: var(--muted);
		font-size: 0.8125rem;
		font-weight: 500;
		text-decoration: none;
	}
	nav a[aria-current] {
		color: var(--ink);
		font-weight: 700;
	}
	nav svg {
		width: 24px;
		height: 24px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	/* Wider screens: the menu moves to the side. */
	@media (min-width: 900px) {
		.shell {
			grid-template-columns: 232px minmax(0, 1fr);
		}
		.top {
			grid-column: 1 / -1;
			padding: 14px 28px;
		}
		nav {
			position: static;
			flex-direction: column;
			justify-content: flex-start;
			gap: 4px;
			border-top: 0;
			border-right: 1px solid var(--rule);
			padding: 20px 14px;
		}
		nav a {
			flex-direction: row;
			gap: 12px;
			min-width: 0;
			padding: 0 12px;
			font-size: 1rem;
		}
		nav a[aria-current] {
			background: var(--paper);
		}
		main {
			padding: 36px 40px 64px;
		}
	}
</style>
