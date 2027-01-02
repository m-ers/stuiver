<script lang="ts">
	import { Check, ChevronDown, Trash2, Upload } from '@lucide/svelte';
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Question from '#lib/components/Question.svelte';
	import { accountLabel, MAX_ACCOUNT_NAME } from '#lib/bank/account.ts';
	import { formatDate, formatDateShort, todayInTheNetherlands } from '#lib/dates.ts';
	import { formatIban } from '#lib/validation.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney } from '#lib/money.ts';
	import { parsePeriod } from '#lib/vat-period.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const t = $derived(pageTexts());
	const money = (cents: number) => formatMoney(cents, t.locale);
	const day = (date: string) => formatDateShort(date, t.locale);
	const today = todayInTheNetherlands();

	let busy = $state(false);
	let input = $state<HTMLInputElement>();
	let yes = $state<HTMLButtonElement>();
	let removing = $state<{ id: number; fileName: string } | null>(null);
	let unknown = $derived(form?.unknown ?? null);
	/** Which account a line or file is of only needs saying once there is more than one. */
	const several = $derived(data.accounts.length > 1);
	const label = (account: { name: string; iban: string }) => accountLabel(account, t.bank.account);
	const labelOf = (iban: string) => {
		const account = data.accounts.find((one) => one.iban === iban);
		return account ? label(account) : iban;
	};

	/** Whether the bank says another balance than Stuiver, once all lines up to then are done. */
	const differs = $derived(
		data.accounts.some(
			({ statement }) => statement?.stuiver != null && statement.stuiver !== statement.amount
		)
	);

	/** Choosing or dropping a file is all it takes. */
	const send = () => input?.files?.length && input.form!.requestSubmit();
	/** Without this the same file could not be chosen again. */
	const forget = () => {
		if (input) input.value = '';
	};
	function refuse() {
		unknown = null;
		forget();
	}

	// A file can be dropped anywhere on the page.
	let over = $state(false);
	function dragged(event: DragEvent) {
		if (!event.dataTransfer?.types.includes('Files')) return;
		event.preventDefault();
		over = !busy && !unknown;
	}
	function left(event: DragEvent) {
		if (!event.relatedTarget) over = false;
	}
	function dropped(event: DragEvent) {
		if (!event.dataTransfer?.types.includes('Files')) return;
		event.preventDefault();
		if (over && input) {
			input.files = event.dataTransfer.files;
			send();
		}
		over = false;
	}

	type Line = (typeof data.lines)[number];
	function said(line: Line) {
		const b = t.bank.booked;
		if (line.kind === 'payment') {
			if (line.payments.length > 1) {
				const numbers = listed(line.payments.map((payment) => payment.number));
				return line.amount > 0 ? b.payments(numbers) : b.refunds(numbers);
			}
			const { number, clientName } = line.payments[0]!;
			return line.amount > 0 ? b.payment(number, clientName) : b.refund(number, clientName);
		}
		if (line.kind === 'cost') return b.cost(line.cost!.supplier);
		if (line.kind === 'transfer') {
			const other = data.accounts.find((one) => one.id === line.transferAccountId)!;
			return (line.amount > 0 ? t.bank.transferFrom : t.bank.transferTo)(label(other));
		}
		if (line.vatPeriod) return b.vat(t.vat.periodName(parsePeriod(line.vatPeriod)!));
		if (line.kind === 'vat') return line.amount > 0 ? t.bank.vatReceived : t.bank.vatPaid;
		if (line.kind === 'private') return line.amount > 0 ? t.bank.deposit : t.bank.withdrawal;
		return b.ignore;
	}
	const listed = (items: string[]) => new Intl.ListFormat(t.locale).format([...new Set(items)]);
	const hinted = (hint: NonNullable<Line['hint']>) =>
		'transfer' in hint
			? t.bank.suggestion.transfer
			: 'invoices' in hint
				? t.bank.suggestion.invoices(listed(hint.invoices!))
				: 'invoice' in hint
					? t.bank.suggestion.invoice(hint.invoice!)
					: 'vat' in hint
						? t.bank.suggestion.vat(t.vat.periodName(hint.vat!))
						: t.bank.suggestion.cost(hint.cost);
</script>

<svelte:head>
	<title>{t.bank.title} – Stuiver</title>
</svelte:head>

<svelte:window ondragover={dragged} ondragleave={left} ondrop={dropped} />

{#snippet upload()}
	<form
		id="upload"
		class="upload"
		method="POST"
		action="?/import"
		enctype="multipart/form-data"
		{@attach enhance(() => {
			busy = true;
			return async ({ update, result }) => {
				await update();
				busy = false;
				// After a question the files stay chosen, to be sent again with the answer.
				if (result.type !== 'failure' || !result.data?.unknown) forget();
			};
		})}
	>
		<label class={data.any ? ['button', { quiet: data.certain > 1 }] : 'place'}>
			<Upload size={data.any ? 18 : 22} aria-hidden="true" />
			<span>{busy ? t.bank.reading : t.bank.import}</span>
			<input
				bind:this={input}
				class="sr"
				type="file"
				name="file"
				multiple
				accept=".xml,.csv,text/xml,application/xml,text/csv"
				onchange={send}
			/>
			{#if !data.any}<span class="muted small">{t.bank.formats}</span>{/if}
		</label>
		<noscript><button class="button quiet">{t.bank.read}</button></noscript>
	</form>
{/snippet}

{#if over}<p class="drop">{t.bank.drop}</p>{/if}

<div class="page-head">
	<h1>{t.bank.title}</h1>
	{#if data.any}{@render upload()}{/if}
</div>

{#if form?.error}
	<Notice kind="serious"><p>{form.error}</p></Notice>
{:else if data.imported}
	<Notice kind="good">
		<p>
			{t.bank.imported(data.result.added)}
			{#if data.result.known}{t.bank.alreadyKnown(data.result.known)}{/if}
			{#if data.result.other}{t.bank.otherSkipped(data.result.other)}{/if}
			{#if data.result.transfers}{t.bank.transfersFound(data.result.transfers)}{/if}
		</p>
	</Notice>
{:else if data.confirmed}
	{#if data.confirmed.booked > 0}
		<Notice kind="good"><p>{t.bank.confirmed(data.confirmed.booked)}</p></Notice>
	{/if}
	{#if data.confirmed.refused.length > 0}
		<Notice kind="warn">
			<p>
				{t.bank.refused(
					data.confirmed.refused
						.map((line) => `${line.name || t.bank.noName} (${day(line.date)})`)
						.join(', ')
				)}
			</p>
		</Notice>
	{/if}
{/if}

{#snippet justDone({ id, undone, undoable, decidedAt }: NonNullable<typeof data.said>)}
	<div class="said" id="here" role="status">
		<Check size={18} aria-hidden="true" />
		<p>
			{undone ? t.bank.undone : t.bank.saved}
			{#if data.openCount > 0}{t.bank.leftToDo(data.openCount)}{/if}
		</p>
		{#if !undone}<a href="/bank/{id}">{t.bank.view}</a>{/if}
		{#if undoable}
			<form method="POST" action="/bank/{id}?/undo">
				<input type="hidden" name="seen" value={decidedAt} />
				<button>{t.bank.undo}</button>
			</form>
		{/if}
	</div>
{/snippet}

{#if unknown}
	<Question tone="caution" title={t.bank.unknownTitle} onclose={refuse}>
		<p>
			{unknown.length > 1 ? t.bank.unknownSeveral : t.bank.unknownQuestion(formatIban(unknown[0]!))}
		</p>
		<p class="muted">{t.bank.unknownPrivate}</p>
		{#each unknown as iban (iban)}
			<input type="hidden" name="asked" value={iban} form="upload" />
			{#if unknown.length > 1}
				<label class="check">
					<input type="checkbox" name="business" value={iban} form="upload" />
					{t.bank.isBusiness(formatIban(iban))}
				</label>
			{/if}
			<Field
				label={t.bank.accountName}
				note={t.optional}
				name="name:{iban}"
				maxlength={MAX_ACCOUNT_NAME}
				autocomplete="off"
				form="upload"
				onkeydown={(event) => {
					// Who types a name means yes. The browser would press the first button: no.
					if (event.key !== 'Enter' || !yes) return;
					event.preventDefault();
					yes.form!.requestSubmit(yes);
				}}
			/>
		{/each}
		<div class="answers">
			<button type="button" class="button quiet instead" onclick={refuse}>
				{t.cancel}
			</button>
			{#if unknown.length > 1}
				<button class="button" form="upload" disabled={busy}>{t.bank.readChosen}</button>
			{:else}
				<button class="button quiet" form="upload" disabled={busy}>{t.bank.noBusiness}</button>
				<button
					bind:this={yes}
					class="button"
					form="upload"
					name="business"
					value={unknown[0]}
					disabled={busy}
				>
					{t.bank.yesBusiness}
				</button>
			{/if}
		</div>
	</Question>
{/if}

{#if !data.any}
	<p class="muted">{t.bank.none}</p>
	{@render upload()}
{:else}
	<!-- On a phone one line with the total, so that what has to be done is in sight. -->
	<details class="accounts">
		<summary>
			<span>
				{several ? t.bank.accounts : t.bank.balance}
				{#if differs}<span class="differs small">{t.bank.differs}</span>{/if}
			</span>
			<span class="figures big">{money(data.total)}</span>
			<ChevronDown size={18} aria-hidden="true" />
		</summary>
		<div class="inside">
			{#if several}
				<ul>
					{#each data.accounts as account (account.id)}
						<li>
							<a href="/bank/opening?account={account.id}">{label(account)}</a>
							<span class="figures sum">{money(account.balance)}</span>
							{#if account.statement}
								<span class="muted small wide">
									{t.bank.bankSays(day(account.statement.date), money(account.statement.amount))}
								</span>
								{#if account.statement.stuiver !== null && account.statement.stuiver !== account.statement.amount}
									<span class="differs small wide">
										{t.bank.stuiverThen(money(account.statement.stuiver))}
									</span>
								{/if}
							{/if}
						</li>
					{/each}
					{#if data.onTheWay !== 0}
						<li>
							<span class="muted">{t.bank.onTheWay}</span>
							<span class="figures sum">{money(data.onTheWay)}</span>
						</li>
					{/if}
					<li>
						<span class="muted">{t.bank.total}</span>
						<span class="figures sum big">{money(data.total)}</span>
					</li>
				</ul>
			{:else}
				{#each data.accounts as account (account.id)}
					<ul>
						<li>
							<span class="muted">{t.bank.balanceStuiver}</span>
							<span class="figures sum big">{money(account.balance)}</span>
						</li>
						{#if account.statement}
							<li>
								<span class="muted">{t.bank.balanceBank(day(account.statement.date))}</span>
								<span class="figures sum">{money(account.statement.amount)}</span>
							</li>
							{#if account.statement.stuiver !== null && account.statement.stuiver !== account.statement.amount}
								<li>
									<span class="muted">{t.bank.balanceThen}</span>
									<span class="figures sum differs">{money(account.statement.stuiver)}</span>
								</li>
							{/if}
						{/if}
						<li>
							<span class="muted">{t.bank.opening}</span>
							<a href="/bank/opening">
								{account.opening
									? `${money(account.opening.amount)} (${day(account.opening.date)})`
									: t.bank.setOpening}
							</a>
						</li>
					</ul>
				{/each}
			{/if}
			<a class="small" href="/bank/accounts/new">{t.bank.addAccount}</a>
		</div>
	</details>

	<div class="list-bar">
		<nav class="tabs" aria-label={t.bank.show}>
			<a href="/bank" aria-current={data.show === 'open' ? 'page' : undefined}>
				{t.bank.open(data.openCount)}
			</a>
			<a href="/bank?show=done" aria-current={data.show === 'done' ? 'page' : undefined}>
				{t.bank.done}
			</a>
		</nav>
		{#if data.certain > 1}
			<a class="button check-all" href="/bank/confirm">{t.bank.check(data.certain)}</a>
		{/if}
	</div>

	{#if data.lines.length === 0}
		{#if data.said}{@render justDone(data.said)}{/if}
		<p class="muted">{data.show === 'open' ? t.bank.nothingOpen : t.bank.nothingDone}</p>
	{:else}
		<div class="table">
			<div class="head" aria-hidden="true">
				<span>{t.bank.columns.date}</span>
				<span>{t.bank.columns.name}</span>
				<span>{t.bank.columns.state}</span>
				<span class="right">{t.bank.columns.amount}</span>
			</div>
			<ul>
				{#each data.lines as line, index (line.id)}
					{#if data.said?.before === index}<li>{@render justDone(data.said)}</li>{/if}
					<li>
						<a href="/bank/{line.id}">
							<span class="date muted">{day(line.date)}</span>
							<span class="who">
								<span class="name">{line.name || line.description || t.bank.noName}</span>
								{#if line.name && line.description}
									<span class="text muted">{line.description}</span>
								{/if}
								{#if several}<span class="muted small">{labelOf(line.iban)}</span>{/if}
							</span>
							<span class="state">
								{#if line.kind}{said(line)}{:else if line.hint}{hinted(line.hint)}{/if}
							</span>
							<span class={['amount figures', { incoming: line.amount > 0 }]}>
								{line.amount > 0 ? '+ ' : ''}{money(line.amount)}
							</span>
						</a>
					</li>
				{/each}
				{#if data.said?.before === -1}<li>{@render justDone(data.said)}</li>{/if}
			</ul>
		</div>
	{/if}

	<section>
		<h2>{t.bank.files}</h2>
		<p class="muted small">{t.bank.formats}</p>
		<ul class="card files">
			{#each data.imports as file (file.id)}
				<li>
					<div>
						<p class="file">{file.fileName}</p>
						<p class="muted small">
							{#if several}{labelOf(file.iban)} ·{/if}
							{t.bank.fileLine(file.lines, day(file.from), day(file.to))} ·
							{formatDate(todayInTheNetherlands(new Date(file.importedAt)), t.locale)}
						</p>
						{#if file.booked}<p class="muted small">{t.bank.fileInUse}</p>{/if}
					</div>
					{#if !file.booked}
						<button
							type="button"
							class="button danger bin"
							aria-label={t.bank.removeFile(file.fileName)}
							title={t.bank.removeFileTitle}
							aria-haspopup="dialog"
							onclick={() => (removing = file)}
						>
							<Trash2 size={20} aria-hidden="true" />
						</button>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
{/if}

{#if removing}
	<Question tone="serious" title={t.bank.removeFileTitle} onclose={() => (removing = null)}>
		<p>{t.bank.removeFileQuestion(removing.fileName)}</p>
		<form class="answers" method="POST" action="?/removeFile">
			<input type="hidden" name="import" value={removing.id} />
			<button type="button" class="button quiet" onclick={() => (removing = null)}>
				{t.cancel}
			</button>
			<button class="button danger sure">{t.bank.removeFileConfirm}</button>
		</form>
	</Question>
{/if}

<style>
	/* Beside the title, also on a phone, where the button of a form is as wide as the page. */
	.upload .button {
		width: auto;
	}
	.upload :is(.button, .place):focus-within {
		outline: 2px solid var(--link);
		outline-offset: 2px;
	}
	.upload label {
		position: relative;
	}
	.place {
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 4px;
		min-height: 12rem;
		padding: 20px;
		border: 1px dashed var(--field-edge);
		border-radius: var(--radius-card);
		background: var(--surface);
		font-weight: 650;
		text-align: center;
		cursor: pointer;
	}
	.place .muted {
		font-weight: 400;
	}
	.place:hover {
		border-color: var(--link);
		background: var(--good-wash);
	}
	.drop {
		position: fixed;
		inset: 12px;
		z-index: 20;
		display: grid;
		place-content: center;
		border: 2px dashed var(--link);
		border-radius: var(--radius-card);
		background: color-mix(in srgb, var(--good-wash) 92%, transparent);
		color: var(--link);
		font-size: 1.1875rem;
		font-weight: 650;
		pointer-events: none;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: var(--tap);
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.small {
		font-size: 0.9375rem;
	}
	.big {
		font-size: 1.3125rem;
		font-weight: 700;
	}
	.differs {
		color: var(--warn);
		font-weight: 650;
	}
	.accounts {
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
		background: var(--surface);
	}
	summary {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: var(--row);
		padding: 8px 16px;
		cursor: pointer;
		list-style: none;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	summary > :first-child {
		display: grid;
		margin-right: auto;
	}
	summary :global(svg) {
		flex: none;
		color: var(--muted);
	}
	.accounts[open] summary :global(svg) {
		rotate: 180deg;
	}
	.inside {
		display: grid;
		gap: 12px;
		padding: 0 16px 14px;
	}
	.inside li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: baseline;
		gap: 2px 12px;
		padding: 10px 0;
		border-top: 1px solid var(--rule);
		overflow-wrap: anywhere;
	}
	.sum {
		font-weight: 600;
		white-space: nowrap;
	}
	.sum.big {
		font-weight: 700;
	}
	.wide {
		grid-column: 1 / -1;
	}
	/* With room for it the balances stand beside each other, always open. A browser that
	   cannot open them from here keeps the line to press. */
	@container page (min-width: 48rem) {
		@supports selector(::details-content) {
			summary {
				display: none;
			}
			.accounts::details-content {
				content-visibility: visible;
			}
			.inside {
				padding-top: 16px;
			}
		}
		.inside {
			display: flex;
			align-items: start;
			gap: 20px 40px;
			padding-inline: 20px;
		}
		.inside ul {
			display: flex;
			flex: 1;
			flex-wrap: wrap;
			gap: 14px 40px;
		}
		.inside li {
			grid-template-columns: minmax(0, 1fr);
			align-content: start;
			gap: 0;
			padding: 0;
			border: 0;
		}
		.inside .big {
			line-height: 1.2;
		}
	}
	@media (max-width: 599px) {
		.check-all {
			width: 100%;
		}
	}
	/* Stands where the line stood that was just done, above the next one. */
	.said {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 16px;
		min-height: var(--row);
		padding: 2px 16px;
		background: var(--good-wash);
		color: var(--good);
		scroll-margin-top: 35vh;
	}
	.said > :global(svg) {
		flex: none;
		margin-right: -8px;
	}
	/* On a phone the text has a line of its own, with both links under it. */
	.said p {
		flex: 1 1 16rem;
	}
	@media (max-width: 599px) {
		.said {
			padding-block: 8px 2px;
			font-size: 0.9375rem;
		}
	}
	.said :is(a, button) {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		font-weight: 600;
		text-decoration: underline;
		text-underline-offset: 3px;
		cursor: pointer;
	}
	.table {
		background: var(--surface);
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li + li {
		border-top: 1px solid var(--rule);
	}
	.head {
		display: none;
	}
	.table li > a {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		grid-template-areas: 'who amount' 'date amount' 'state state';
		gap: 0 12px;
		padding: 10px 16px;
		color: var(--ink);
		text-decoration: none;
	}
	.table li > a:hover {
		background: var(--paper);
	}
	.date {
		grid-area: date;
		font-size: 0.9375rem;
	}
	.who {
		grid-area: who;
		display: grid;
		min-width: 0;
	}
	.name {
		font-weight: 600;
	}
	.name,
	.text {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.text {
		display: none;
		font-size: 0.9375rem;
	}
	.state {
		grid-area: state;
		color: var(--link);
		font-size: 0.9375rem;
	}
	.state:empty {
		display: none;
	}
	.amount {
		grid-area: amount;
		text-align: right;
		white-space: nowrap;
		font-weight: 600;
	}
	.incoming {
		color: var(--good);
	}
	@container page (min-width: 48rem) {
		.head,
		.table li > a {
			display: grid;
			grid-template-columns: 7.5rem minmax(0, 1.4fr) minmax(0, 1fr) 8rem;
			grid-template-areas: 'date who state amount';
			align-items: center;
			gap: 16px;
			min-height: var(--row);
			padding: 6px 16px;
		}
		.head {
			color: var(--muted);
			font-size: 0.875rem;
			font-weight: 600;
			border-bottom: 1px solid var(--rule);
		}
		.head span {
			grid-area: auto;
		}
		.text,
		.state:empty {
			display: block;
		}
	}
	.right {
		text-align: right;
	}
	section {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 10px;
	}
	.files {
		padding: 0 20px;
	}
	.files li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		padding: 12px 0;
	}
	.files li > div {
		min-width: 0;
	}
	.file {
		overflow-wrap: anywhere;
		font-weight: 600;
	}
	.bin {
		flex: none;
		width: var(--tap);
		padding: 0;
	}
</style>
