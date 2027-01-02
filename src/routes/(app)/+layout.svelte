<script lang="ts">
	import { Settings } from '@lucide/svelte';
	import { page } from '$app/state';
	import Mark from '#lib/components/Mark.svelte';
	import { pageTexts } from '#lib/i18n/page.ts';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
	const t = $derived(pageTexts());

	const links = $derived([
		{ href: '/', label: t.menu.overview, icon: 'M4 20V10M10 20V4M16 20v-7M22 20H2' },
		{
			href: '/invoices',
			label: t.menu.invoices,
			icon: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6'
		},
		{
			href: '/costs',
			label: t.menu.costs,
			icon: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9.5 8h5M9.5 12h5'
		},
		{
			href: '/bank',
			label: t.menu.bank,
			icon: 'M3 10 12 4l9 6M5 10h14M6 10v8M10 10v8M14 10v8M18 10v8M3 21h18'
		},
		{
			href: '/vat',
			label: t.menu.vat,
			icon: 'M5 19 19 5M8 9.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM16 18.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z'
		},
		{
			href: '/year',
			label: t.menu.year,
			icon: 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4',
			// A phone has no room for a seventh item; the overview leads there.
			wideOnly: true
		},
		{
			href: '/contacts',
			label: t.menu.clients,
			icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5c1.2-3.4 4-5 7.5-5s6.3 1.6 7.5 5'
		},
		{
			href: '/settings',
			// On a phone there is no room for it in the menu: it stands at the top.
			top: true,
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
		<a
			class="gear"
			href="/settings"
			aria-label={t.menu.settings}
			aria-current={isCurrent('/settings') ? 'page' : undefined}
		>
			<Settings size={24} aria-hidden="true" />
		</a>
	</header>

	<nav aria-label={t.menu.label}>
		{#each links as link (link.href)}
			<a
				href={link.href}
				class={{ wide: link.wideOnly, 'at-top': link.top }}
				aria-current={isCurrent(link.href) ? 'page' : undefined}
			>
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
		--top: 53px;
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
		background: var(--paper);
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

	.gear {
		flex: none;
		display: grid;
		place-items: center;
		width: var(--tap);
		height: var(--tap);
		margin: -10px -10px -10px 0;
		color: var(--muted);
	}
	.gear[aria-current] {
		color: var(--ink);
	}
	.company {
		margin-left: auto;
	}
	.mark + .gear {
		margin-left: auto;
	}
	@media (max-width: 899px) {
		nav a.at-top {
			display: none;
		}
	}

	main {
		width: 100%;
		/* Pages use the width of the screen, up to where lines of a table get too long to
		   follow. They can ask how much room they got: see "@container page". */
		max-width: 88rem;
		container: page / inline-size;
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
		flex: 1 1 0;
		max-width: 120px;
		min-width: 0;
		min-height: var(--tap);
		padding: 6px 8px;
		border-radius: var(--radius);
		color: var(--muted);
		font-size: 0.8125rem;
		font-weight: 500;
		text-decoration: none;
	}
	nav a.wide {
		display: none;
	}
	nav a[aria-current] {
		color: var(--link);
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

	/* The narrowest phones: smaller words, and each as wide as it needs. */
	@media (max-width: 374px) {
		nav {
			padding-inline: 4px;
			gap: 4px;
		}
		nav a {
			flex-basis: auto;
			padding-inline: 0;
			font-size: 0.6875rem;
		}
	}

	/* Wider screens: the menu moves to the side. */
	@media (min-width: 900px) {
		.gear {
			display: none;
		}
		.shell {
			grid-template-columns: 232px minmax(0, 1fr);
		}
		/* The top bar and the menu stay where they are while the page scrolls. */
		.top {
			grid-column: 1 / -1;
			position: sticky;
			top: 0;
			z-index: 6;
			box-sizing: border-box;
			height: var(--top);
			padding: 0 28px;
		}
		nav {
			position: sticky;
			inset: var(--top) auto auto auto;
			align-self: start;
			height: calc(100dvh - var(--top));
			overflow-y: auto;
			flex-direction: column;
			justify-content: flex-start;
			gap: 4px;
			border-top: 0;
			background: none;
			padding: 16px 12px;
		}
		nav a,
		nav a.wide {
			display: flex;
			flex: none;
			flex-direction: row;
			gap: 12px;
			max-width: none;
			min-width: 0;
			padding: 0 12px;
			font-size: 1rem;
		}
		nav a:hover {
			color: var(--ink);
		}
		nav a[aria-current] {
			background: var(--surface);
			color: var(--link);
		}
		main {
			padding: 28px 32px 56px;
		}
	}
</style>
