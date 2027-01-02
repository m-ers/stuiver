import { error, fail, redirect } from '@sveltejs/kit';
import {
	addDays,
	isIsoDate,
	latestWhenPast,
	parseDateInput,
	todayInTheNetherlands,
	yearOf
} from '#lib/dates.ts';
import { texts } from '#lib/i18n/index.ts';
import { invoiceDocument } from '#lib/invoice-document.ts';
import {
	invoiceState,
	supplyDates,
	openAmount,
	owedBack,
	paymentsSeen,
	type Invoice
} from '#lib/invoice.ts';
import { formatAmountInput, formatMoney, parseMoney } from '#lib/money.ts';
import { getDb } from '#lib/server/db.ts';
import { invoicePdf } from '#lib/server/invoice-files.ts';
import { explainBlocker } from '#lib/server/invoice-form.ts';
import {
	copyInvoice,
	createCreditDraft,
	deleteInvoice,
	earlierPdfs,
	getInvoice,
	issueInvoice,
	numberSeries,
	standingOf,
	blockersOf,
	turnoverOfYear,
	turnoverPassed
} from '#lib/server/invoices.ts';
import { parseId } from '#lib/server/params.ts';
import { addPayment, removePayment } from '#lib/server/payments.ts';
import { unprintable } from '#lib/server/pdf/invoice-pdf.ts';
import { isFiled } from '#lib/server/vat-returns.ts';
import { korSaleExceedsLimit } from '#lib/tax/kor.ts';
import { rulesFor } from '#lib/tax/rules/index.ts';
import { invoiceVatDate } from '#lib/vat-period.ts';
import type { Actions, PageServerLoad } from './$types';

/** The invoice the address points to, or the "not found" page. */
function invoiceFrom(param: string): Invoice {
	const id = parseId(param);
	return (id !== null && getInvoice(getDb(), id)) || error(404);
}

const DONE = [
	'issued',
	'changed',
	'stale',
	'credit-removed',
	'payments-changed',
	'copied'
] as const;
/** Ten million euros: more than that is a typing mistake. */
const MAX_PAYMENT = 1_000_000_000;

export const load: PageServerLoad = ({ params, locals, url }) => {
	const db = getDb();
	const t = texts(locals.language);
	const invoice = invoiceFrom(params.id);
	const today = todayInTheNetherlands();
	const isCreditNote = invoice.creditFor !== null;
	const document = invoiceDocument(invoice, t);
	const standing = standingOf(invoice);
	// After a credit note, money that goes back is recorded on the invoice it corrects.
	const original = invoice.creditFor && getInvoice(db, invoice.creditFor.id)!;
	const originalOwes = original && invoice.number ? owedBack(standingOf(original)) : 0;

	let draft;
	if (invoice.status === 'draft') {
		const year = yearOf(invoice.invoiceDate);
		const rules = rulesFor(year);
		const series = numberSeries(db, year);
		const overKorLimit =
			invoice.seller.vatScheme === 'kor' &&
			((invoice.totals.subtotal > 0 && turnoverPassed(db, year, rules.korTurnoverLimit)) ||
				korSaleExceedsLimit(turnoverOfYear(db, year), invoice.totals.subtotal, rules));
		draft = {
			blockers: blockersOf(db, invoice).map((blocker) => explainBlocker(blocker, invoice, t)),
			// A number cannot be taken back once it is given. So before the first invoice of
			// the year, the screen says where the numbers start: the moment to count on from
			// invoices that were made in another program.
			firstNumber: series.lastUsed === null && year === yearOf(today) ? series.next : null,
			korWarning: overKorLimit
				? t.invoices.korLimit(formatMoney(rules.korTurnoverLimit, t.locale))
				: null
		};
	}

	// The invoice as it was before it was changed: what may have been sent is kept.
	const moment = new Intl.DateTimeFormat(t.locale, {
		dateStyle: 'long',
		timeStyle: 'short',
		timeZone: 'Europe/Amsterdam'
	});
	const earlier = earlierPdfs(db, invoice.id).map(({ revision, createdAt }) => ({
		revision,
		madeOn: moment.format(new Date(createdAt))
	}));

	// Changing an invoice of a filed quarter makes the return differ from what was filed.
	const filed =
		invoice.status === 'issued' &&
		supplyDates(invoice.lines, invoice.deliveryDate).some((deliveryDate) =>
			isFiled(db, invoiceVatDate({ ...invoice, deliveryDate, isCreditNote }))
		);

	return {
		filed,
		id: invoice.id,
		number: invoice.number,
		revision: invoice.revision,
		earlier,
		isCreditNote,
		client: { id: invoice.clientId, name: invoice.buyer.name },
		document,
		// Signs the PDF has no letter for: they would come out as empty boxes.
		unprintable: unprintable(document),
		state: invoiceState(standing, today),
		open: openAmount(standing),
		dueDate: invoice.dueDate,
		owedBack: owedBack(standing),
		payments: invoice.payments,
		seen: paymentsSeen(invoice.payments),
		// What the payment form starts with: all that is open, or all that goes back.
		suggested: formatAmountInput(openAmount(standing) || owedBack(standing), t.locale),
		originalOwes,
		creditFor: invoice.creditFor && { id: invoice.creditFor.id, number: invoice.creditFor.number },
		creditedBy: invoice.creditedBy && {
			id: invoice.creditedBy.id,
			number: invoice.creditedBy.number
		},
		draft,
		// Removing an invoice that is not the last one of its year leaves a gap in the numbers.
		leavesGap:
			invoice.number !== null &&
			numberSeries(db, yearOf(invoice.invoiceDate)).lastUsed !== invoice.number,
		today,
		done: DONE.find((what) => what === url.searchParams.get('done')) ?? null
	};
};

export const actions: Actions = {
	issue: async ({ params, request, locals }) => {
		const db = getDb();
		const invoice = invoiceFrom(params.id);
		// Only the draft that was on the screen is issued, not one that was changed since.
		const shown = (await request.formData()).get('revision');
		const revision = parseId(typeof shown === 'string' ? shown : null) ?? 0;
		const result = issueInvoice(db, invoice.id, { revision });
		if (!result.ok && result.reason === 'changed-meanwhile') {
			redirect(303, `/invoices/${invoice.id}?done=stale`);
		}
		// Something is missing, or it was issued in another window: the screen shows which.
		if (!result.ok) redirect(303, `/invoices/${invoice.id}`);
		// The PDF is drawn now and kept, so that it stays as it is until the invoice changes.
		await invoicePdf(db, getInvoice(db, invoice.id)!, texts(locals.language));
		redirect(303, `/invoices/${invoice.id}?done=issued`);
	},

	delete: async ({ params, request }) => {
		const invoice = invoiceFrom(params.id);
		// Only the invoice that was on the screen is removed, not one that was changed since.
		const form = await request.formData();
		const shown = form.get('revision');
		const revision = parseId(typeof shown === 'string' ? shown : null) ?? 0;
		const seen = String(form.get('seen') ?? '');
		const result = deleteInvoice(getDb(), invoice.id, { revision, seen });
		// It was changed or got a credit note in another window: the screen shows how it is.
		if (!result.ok) redirect(303, `/invoices/${invoice.id}`);
		// A credit note leads back to the invoice it was for. Either way the next screen says
		// what was removed.
		if (invoice.creditFor) redirect(303, `/invoices/${invoice.creditFor.id}?done=credit-removed`);
		redirect(303, `/invoices?removed=${invoice.number ?? 'draft'}`);
	},

	pay: async ({ params, request, locals }) => {
		const t = texts(locals.language);
		const invoice = invoiceFrom(params.id);
		const form = await request.formData();
		const text = (name: string) => {
			const value = form.get(name);
			return typeof value === 'string' ? value.trim() : '';
		};
		const direction = text('direction') === 'refund' ? 'refund' : 'received';
		// The date as it was typed: "23-12-2026". The amount is typed without a minus sign,
		// also for money that goes back: the keypad of a phone has none.
		const today = todayInTheNetherlands();
		const paidOn = parseDateInput(text('paidOn'), today, latestWhenPast(today));
		const amount = parseMoney(text('amount'));
		const back = { direction, paidOn: paidOn ?? '', amount: text('amount') };
		let paidOnError: string | undefined;
		if (!isIsoDate(paidOn)) paidOnError = t.invoices.invalid.date;
		else if (paidOn > today) paidOnError = t.invoices.dateInFuture;
		// Paying ahead happens; a year ahead is a slip of the keys, such as 1927 for 2027.
		else if (paidOn < addDays(invoice.invoiceDate, -366)) paidOnError = t.invoices.dateTooEarly;
		const amountError =
			amount === null || amount <= 0 || amount > MAX_PAYMENT
				? t.invoices.invalid.paymentAmount
				: undefined;
		if (paidOnError || amountError) return fail(400, { ...back, paidOnError, amountError });

		const result = addPayment(
			getDb(),
			invoice.id,
			{ paidOn: paidOn!, amount: direction === 'refund' ? -amount! : amount! },
			{ seen: text('seen'), confirmed: text('over') }
		);
		if (!result.ok && result.reason === 'more-than-open') {
			return fail(400, { ...back, question: { over: [result.over], confirm: result.confirm } });
		}
		if (!result.ok && result.reason === 'changed-meanwhile') {
			redirect(303, `/invoices/${invoice.id}?done=payments-changed`);
		}
		if (!result.ok && result.reason === 'more-than-owed') {
			const owed = owedBack(standingOf(invoice));
			// Nothing is owed back any more: the refund form is gone, so say it on the page.
			if (owed <= 0) redirect(303, `/invoices/${invoice.id}?done=payments-changed`);
			const most = formatMoney(owed, t.locale);
			return fail(400, { ...back, amountError: t.invoices.invalid.refundTooLarge(most) });
		}
		redirect(303, `/invoices/${invoice.id}`);
	},

	removePayment: async ({ params, request }) => {
		const invoice = invoiceFrom(params.id);
		const given = (await request.formData()).get('payment');
		const payment = parseId(typeof given === 'string' ? given : null);
		if (payment !== null) removePayment(getDb(), invoice.id, payment);
		redirect(303, `/invoices/${invoice.id}`);
	},

	copy: ({ params, locals }) => {
		const invoice = invoiceFrom(params.id);
		const today = todayInTheNetherlands();
		const result = copyInvoice(getDb(), invoice.id, today);
		if (result.ok) redirect(303, `/invoices/${result.id}?done=copied`);
		if (result.reason === 'year-unknown') {
			const t = texts(locals.language);
			return fail(400, { copyError: t.invoices.invalid.yearUnknown(yearOf(today)) });
		}
		redirect(303, `/invoices/${invoice.id}`);
	},

	credit: ({ params, locals }) => {
		const t = texts(locals.language);
		const invoice = invoiceFrom(params.id);
		const today = todayInTheNetherlands();
		const result = createCreditDraft(getDb(), invoice.id, today);
		if (result.ok || result.reason === 'exists') redirect(303, `/invoices/${result.id}`);
		if (result.reason === 'year-unknown') {
			return fail(400, { creditError: t.invoices.invalid.yearUnknown(yearOf(today)) });
		}
		redirect(303, `/invoices/${invoice.id}`);
	}
};
