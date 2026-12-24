<script lang="ts">
	import { Trash2, Upload } from '@lucide/svelte';
	import { enhance } from '$app/forms';
	import Field from '#lib/components/Field.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import Question from '#lib/components/Question.svelte';
	import { accountLabel, MAX_ACCOUNT_NAME } from '#lib/bank/account.ts';
	import { formatDate, formatDateShort, todayInTheNetherlands } from '#lib/dates.ts';
	import { formatIban } from '#lib/validation.ts';
	import { pageTexts } from '#lib/i18n/page.ts';
	import { formatMoney } from '#lib/money.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const t = $derived(pageTexts());
	const money = (cents: number) => formatMoney(cents, t.locale);
	const day = (date: string) => formatDateShort(date, t.locale);
	const today = todayInTheNetherlands();

	let busy = $state(false);
	let chosen = $state(0);
	let removing = $state<{ id: number; fileName: string } | null>(null);
	let unknown = $derived(form?.unknown ?? null);
	/** Which account a line or file is of only needs saying once there is more than one. */
	const several = $derived(data.accounts.length > 1);
	const label = (account: { name: string; iban: string }) => accountLabel(account, t.bank.account);
	const labelOf = (iban: string) => {
		const account = data.accounts.find((one) => one.iban === iban);
		return account ? label(account) : iban;
	};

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
					: t.bank.suggestion.cost(hint.cost);
</script>

<svelte:head>
	<title>{t.bank.title} – Stuiver</title>
</svelte:head>

<h1>{t.bank.title}</h1>

{#if form?.error}
	<Notice kind="serious"><p>{form.error}</p></Notice>
{:else if data.done === 'imported'}
	<Notice kind="good">
		<p>
			{t.bank.imported(data.result.added)}
			{#if data.result.known}{t.bank.alreadyKnown(data.result.known)}{/if}
			{#if data.result.other}{t.bank.otherSkipped(data.result.other)}{/if}
			{#if data.result.transfers}{t.bank.transfersFound(data.result.transfers)}{/if}
		</p>
	</Notice>
{:else if data.done === 'saved'}
	<Notice kind="good">
		<p>
			{t.bank.saved}
			{#if data.line}<a href="/bank/{data.line}">{t.bank.view}</a>{/if}
		</p>
	</Notice>
{:else if data.done === 'undone'}
	<Notice kind="good"><p>{t.bank.undone}</p></Notice>
{/if}

<form
	id="upload"
	class="card upload"
	method="POST"
	action="?/import"
	enctype="multipart/form-data"
	{@attach enhance(() => {
		busy = true;
		return async ({ update, result }) => {
			await update();
			busy = false;
			// After a question the files stay chosen, to be sent again with the answer.
			if (result.type !== 'failure') chosen = 0;
		};
	})}
>
	<label for="bank-file">{t.bank.chooseFiles}</label>
	<input
		id="bank-file"
		type="file"
		name="file"
		multiple
		accept=".xml,.csv,text/xml,application/xml,text/csv"
		aria-describedby="bank-formats"
		onchange={(event) => (chosen = event.currentTarget.files?.length ?? 0)}
	/>
	<button class={['button', { quiet: chosen === 0 }]} disabled={busy}>
		<Upload size={20} aria-hidden="true" />
		{t.bank.read}
	</button>
	<p class="muted small" id="bank-formats">{t.bank.formats}</p>
</form>

{#if unknown}
	<Question tone="caution" title={t.bank.unknownTitle} onclose={() => (unknown = null)}>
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
			/>
		{/each}
		<div class="answers">
			<button type="button" class="button quiet instead" onclick={() => (unknown = null)}>
				{t.cancel}
			</button>
			{#if unknown.length > 1}
				<button class="button" form="upload" disabled={busy}>{t.bank.readChosen}</button>
			{:else}
				<button class="button quiet" form="upload" disabled={busy}>{t.bank.noBusiness}</button>
				<button class="button" form="upload" name="business" value={unknown[0]} disabled={busy}>
					{t.bank.yesBusiness}
				</button>
			{/if}
		</div>
	</Question>
{/if}

{#if !data.any}
	<p class="muted">{t.bank.none}</p>
{:else}
	{#if several}
		<section>
			<h2>{t.bank.accounts}</h2>
			<ul class="card accounts">
				{#each data.accounts as account (account.id)}
					<li>
						<a href="/bank/opening?account={account.id}">
							<span class="account">{label(account)}</span>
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
						</a>
					</li>
				{/each}
				{#if data.onTheWay !== 0}
					<li class="row">
						<span>{t.bank.onTheWay}</span>
						<span class="figures sum">{money(data.onTheWay)}</span>
					</li>
				{/if}
				<li class="row total">
					<span>{t.bank.total}</span>
					<span class="figures big">{money(data.total)}</span>
				</li>
			</ul>
			<p><a href="/bank/accounts/new">{t.bank.addAccount}</a></p>
		</section>
	{:else}
		{#each data.accounts as account (account.id)}
			<dl class="card balances">
				<div>
					<dt>{t.bank.balanceStuiver}</dt>
					<dd class="figures big">{money(account.balance)}</dd>
				</div>
				{#if account.statement}
					<div>
						<dt>{t.bank.balanceBank(day(account.statement.date))}</dt>
						<dd class="figures">{money(account.statement.amount)}</dd>
					</div>
					{#if account.statement.stuiver !== null && account.statement.stuiver !== account.statement.amount}
						<div>
							<dt>{t.bank.balanceThen}</dt>
							<dd class="figures differs">{money(account.statement.stuiver)}</dd>
						</div>
					{/if}
				{/if}
				<div>
					<dt>{t.bank.opening}</dt>
					<dd>
						<a href="/bank/opening">
							{account.opening
								? `${money(account.opening.amount)} (${day(account.opening.date)})`
								: t.bank.setOpening}
						</a>
					</dd>
				</div>
			</dl>
		{/each}
		<p class="small"><a href="/bank/accounts/new">{t.bank.addAccount}</a></p>
	{/if}

	<nav class="tabs" aria-label={t.bank.show}>
		<a href="/bank" aria-current={data.show === 'open' ? 'page' : undefined}>
			{t.bank.open(data.openCount)}
		</a>
		<a href="/bank?show=done" aria-current={data.show === 'done' ? 'page' : undefined}>
			{t.bank.done}
		</a>
	</nav>

	{#if data.lines.length === 0}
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
				{#each data.lines as line (line.id)}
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
			</ul>
		</div>
	{/if}

	<section>
		<h2>{t.bank.files}</h2>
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
	.upload {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px 16px;
	}
	.upload label {
		font-weight: 600;
	}
	.upload input {
		flex: 1 1 16rem;
		min-width: 0;
		font: inherit;
		color: var(--ink);
	}
	.upload input::file-selector-button {
		min-height: var(--tap);
		margin-right: 12px;
		padding: 0 14px;
		border: 1px solid var(--field-edge);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		font-weight: 650;
		cursor: pointer;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: var(--tap);
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.upload p {
		flex-basis: 100%;
	}
	.small {
		font-size: 0.9375rem;
	}
	.balances {
		display: flex;
		flex-wrap: wrap;
		gap: 14px 40px;
		margin: 0;
	}
	.balances dt {
		color: var(--muted);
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
	.tabs {
		display: flex;
		gap: 4px;
		border-bottom: 1px solid var(--rule);
	}
	.tabs a {
		display: flex;
		align-items: center;
		min-height: var(--tap);
		padding: 0 14px;
		color: var(--muted);
		font-weight: 600;
		text-decoration: none;
		border-bottom: 3px solid transparent;
	}
	.tabs a[aria-current] {
		color: var(--ink);
		border-bottom-color: var(--action);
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
	.table li a {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		grid-template-areas: 'who amount' 'date amount' 'state state';
		gap: 0 12px;
		padding: 10px 16px;
		color: var(--ink);
		text-decoration: none;
	}
	.table li a:hover {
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
		.table li a {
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
	.accounts {
		padding: 0 20px;
	}
	.accounts a,
	.accounts .row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		grid-template-areas: none;
		align-items: baseline;
		gap: 2px 12px;
		padding: 12px 0;
		color: var(--ink);
		text-decoration: none;
	}
	.accounts a:hover {
		background: none;
	}
	.accounts a:hover .account {
		text-decoration: underline;
	}
	.account {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.sum {
		font-weight: 600;
		white-space: nowrap;
	}
	.wide {
		grid-column: 1 / -1;
	}
	.total {
		font-weight: 650;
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
