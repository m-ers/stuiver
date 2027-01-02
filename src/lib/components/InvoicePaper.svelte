<script lang="ts">
	import type { InvoiceDocument } from '#lib/invoice-document.ts';
	import { logoBox } from '#lib/logo.ts';

	type Props = {
		/** The same data the PDF is drawn from, so both always say the same. */
		document: InvoiceDocument;
		/** For a logo that has no address yet, because it is not saved. */
		logoSource?: string;
		/** What the logo is called; on an invoice the name is written under it. */
		logoName?: string;
	};
	// Renamed, so that `document` keeps meaning the browser's document.
	let { document: invoice, logoSource, logoName = '' }: Props = $props();
	const box = $derived(logoBox(invoice.logoSize));
</script>

<article class="paper" aria-label="{invoice.title} {invoice.number}">
	{#if invoice.draft}
		<div class="mark" aria-hidden="true"><span>{invoice.number}</span></div>
	{/if}

	<header>
		<div>
			{#if invoice.logo !== null}
				<img
					class="logo"
					src={logoSource ?? `/logo/${invoice.logo}`}
					alt={logoName}
					style:--logo-width={box.width}
					style:--logo-height={box.height}
				/>
			{/if}
			<p class="name">{invoice.seller.name}</p>
		</div>
		<div class="details">
			{#each invoice.seller.details as detail, index (index)}
				<p>{detail}</p>
			{/each}
		</div>
	</header>

	<div class="buyer">
		{#each invoice.buyer as line, index (index)}
			<p>{line}</p>
		{/each}
	</div>

	<h2>{invoice.title}</h2>

	<dl class="facts">
		{#each invoice.facts as fact, index (index)}
			<div>
				<dt>{fact.label}</dt>
				<dd>{fact.value}</dd>
			</div>
		{/each}
	</dl>

	<!-- The roles repeat what the elements already are: browsers drop the table meaning
	     once CSS gives the parts another display, as happens on a phone. -->
	<!-- svelte-ignore a11y_no_redundant_roles -->
	<table role="table">
		<thead role="rowgroup">
			<tr role="row">
				<th scope="col" role="columnheader">{invoice.columns.description}</th>
				<th scope="col" role="columnheader" class="figures">{invoice.columns.quantity}</th>
				<th scope="col" role="columnheader" class="figures">{invoice.columns.unitPrice}</th>
				{#if invoice.columns.vat !== null}
					<th scope="col" role="columnheader" class="figures">{invoice.columns.vat}</th>
				{/if}
				<th scope="col" role="columnheader" class="figures">{invoice.columns.amount}</th>
			</tr>
		</thead>
		<tbody role="rowgroup">
			{#each invoice.rows as row, index (index)}
				<tr role="row">
					<td role="cell" class="description">
						{row.description}{#if row.period}<span class="period">{row.period}</span>{/if}
					</td>
					<td role="cell" class="figures">{row.quantity}</td>
					<td role="cell" class="figures price">{row.unitPrice}</td>
					{#if invoice.columns.vat !== null}
						<td role="cell" class="figures vat">{row.vat}</td>
					{/if}
					<td role="cell" class="figures amount">{row.amount}</td>
				</tr>
			{/each}
		</tbody>
	</table>

	<dl class="totals">
		{#each invoice.totals as total, index (index)}
			<div class={{ strong: total.strong }}>
				<dt>{total.label}</dt>
				<dd class="figures">{total.value}</dd>
			</div>
		{/each}
	</dl>

	{#if invoice.remarks.length > 0}
		<div class="remarks">
			{#each invoice.remarks as remark, index (index)}
				<p>{remark}</p>
			{/each}
		</div>
	{/if}
</article>

<style>
	/* Paper stays white with dark ink, in dark mode too: these replace the app's colours. */
	.paper {
		--ink: #15262b;
		--muted: #56646a;
		--rule: #d3dbda;
		--house: #07805b;
		--background: #ffffff;
		color-scheme: light;
		position: relative;
		/* Keeps the draft mark, which lies behind the text, above the white of the sheet. */
		isolation: isolate;
		overflow: hidden;
		min-width: 0;
		padding: 20px;
		border: 1px solid var(--rule);
		/* A sheet of paper has corners. */
		border-radius: 3px;
		box-shadow: 0 1px 3px rgb(21 38 43 / 0.08);
		background: var(--background);
		color: var(--ink);
		font-size: 1rem;
		overflow-wrap: anywhere;
	}

	.mark {
		position: absolute;
		inset: 0;
		z-index: -1;
		display: grid;
		place-content: center;
		pointer-events: none;
		user-select: none;
		-webkit-user-select: none;
	}
	.mark span {
		font-size: clamp(4.5rem, 22vw, 10rem);
		font-weight: 700;
		line-height: 1;
		white-space: nowrap;
		opacity: 0.055;
		transform: rotate(-32deg);
	}

	/* So that the logo can be measured against the width of the sheet. */
	header {
		container-type: inline-size;
	}
	/*
	  As large on the sheet as on paper: the text of the PDF is 483 points wide. A narrow sheet
	  is not a small page (its text stays readable), so there a point stays at least a pixel.
	  The height follows the shape of the picture; a tall one is held by the largest height.
	*/
	.logo {
		--pt: max(100cqw / 483, 1px);
		display: block;
		width: calc(var(--logo-width) * var(--pt));
		max-width: 100%;
		height: auto;
		max-height: calc(var(--logo-height) * var(--pt));
		margin-bottom: 10px;
		object-fit: contain;
		object-position: left top;
	}
	.name {
		font-size: 1.25rem;
		font-weight: 700;
		line-height: 1.3;
	}
	.details {
		margin-top: 6px;
		color: var(--muted);
		font-size: 0.875rem;
	}

	.buyer {
		margin-top: 28px;
	}
	.buyer p:first-child {
		font-weight: 600;
	}

	h2 {
		margin-top: 32px;
		font-size: 1.75rem;
		font-weight: 700;
		line-height: 1.15;
		letter-spacing: -0.015em;
	}
	h2::before {
		content: '';
		display: block;
		width: 40px;
		height: 4px;
		margin-bottom: 14px;
		background: var(--house);
	}

	.facts {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 14px 16px;
		margin-top: 16px;
	}
	dt {
		color: var(--muted);
	}
	.facts dt {
		font-size: 0.875rem;
	}
	.facts dd {
		font-weight: 600;
		line-height: 1.35;
	}

	table {
		width: 100%;
		margin-top: 28px;
		border-collapse: collapse;
	}
	th {
		color: var(--muted);
		font-size: 0.875rem;
		font-weight: 400;
		text-align: left;
	}
	.description {
		white-space: pre-line;
	}
	.period {
		display: block;
		color: var(--muted);
		font-size: 0.875rem;
	}

	.totals {
		margin-top: 14px;
	}
	.totals div {
		display: flex;
		justify-content: space-between;
		gap: 16px;
		padding: 3px 0;
	}
	.totals dt {
		min-width: 0;
	}
	.totals dd {
		flex: none;
		max-width: 100%;
		text-align: right;
	}
	.totals .strong {
		margin-top: 8px;
		padding-top: 10px;
		border-top: 1.5px solid var(--ink);
		font-size: 1.125rem;
		font-weight: 600;
	}
	.strong dt {
		color: var(--ink);
	}

	.remarks {
		display: grid;
		gap: 12px;
		max-width: 36rem;
		margin-top: 28px;
	}
	.remarks p {
		white-space: pre-line;
	}

	/*
	  The table on a phone. Each row becomes a wrapping flex box: the description takes a
	  full line, so quantity, price and VAT start the next one and the automatic margin
	  pushes the amount to the right. If the figures do not fit, the amount wraps to a line
	  of its own. The head stays in the page for screen readers only.
	*/
	@media (max-width: 559.98px) {
		table,
		tbody {
			display: block;
		}
		thead {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
		tbody {
			border-top: 1.5px solid var(--ink);
		}
		tbody tr {
			display: flex;
			flex-wrap: wrap;
			align-items: baseline;
			gap: 2px 0.25em;
			padding: 10px 0;
			border-bottom: 1px solid var(--rule);
		}
		td {
			padding: 0;
			color: var(--muted);
			font-size: 0.875rem;
		}
		.description {
			flex: 0 0 100%;
			color: var(--ink);
			font-size: 1rem;
		}
		.amount {
			margin-left: auto;
			color: var(--ink);
			font-size: 1rem;
		}
		/* Signs between the figures, for the eye only: the empty text after the slash
		   keeps them from being read aloud. Older browsers use the first line. */
		.price::before {
			content: '× ';
			content: '× ' / '';
		}
		.vat:not(:empty)::before {
			content: '· ';
			content: '· ' / '';
		}
	}

	@media (min-width: 560px) {
		header {
			display: grid;
			/* The columns of the PDF: the name and logo, and the details. */
			grid-template-columns: minmax(0, 250fr) minmax(0, 210fr);
			column-gap: 4.8%;
		}
		.details {
			margin-top: 2px;
			text-align: right;
		}
		/* Each as wide as its text, spread over the sheet: a date then stays on one line. */
		.facts {
			grid-template-columns: repeat(4, minmax(0, auto));
			justify-content: space-between;
		}
		th {
			padding: 0 0 6px;
			border-bottom: 1.5px solid var(--ink);
		}
		td {
			padding: 10px 0;
			border-bottom: 1px solid var(--rule);
			vertical-align: top;
		}
		th.figures,
		td.figures {
			padding-left: 20px;
			text-align: right;
			white-space: nowrap;
		}
		.totals {
			width: 18rem;
			max-width: 100%;
			margin-left: auto;
		}
	}

	@media (min-width: 700px) {
		.paper {
			padding: 40px;
		}
		.buyer {
			margin-top: 36px;
		}
		h2 {
			margin-top: 44px;
		}
	}

	/* A fact alone on the last row may use its whole width: a reference can be long. */
	@media (max-width: 559.98px) {
		.facts div:last-child:nth-child(2n + 1) {
			grid-column: 1 / -1;
		}
	}
	@media (min-width: 560px) {
		.facts div:last-child:nth-child(4n + 1) {
			grid-column: 1 / -1;
		}
	}
</style>
