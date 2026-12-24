import type { IsoDate } from '../dates.ts';
import type { Cents } from '../money.ts';

/*
  Transfers between two accounts of the business. Each account's statement shows its own
  side, so the two sides have to be found again.
*/

/** One side of a transfer: a movement on `account` that the owner tied to `other`. */
export type TransferSide = {
	id: number;
	date: IsoDate;
	amount: Cents;
	account: number;
	other: number;
};

/** How many days the other bank may take to show its side. */
const NEAR = 5;

export const transferDaysApart = (a: IsoDate, b: IsoDate) =>
	Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

export const nearEnough = (a: IsoDate, b: IsoDate) => transferDaysApart(a, b) <= NEAR;

/** The ids of the sides whose other side is there too, each used once. The nearest first. */
export function pairedTransfers(sides: readonly TransferSide[]): Set<number> {
	const out = sides.filter((one) => one.amount < 0);
	const into = sides.filter((one) => one.amount > 0);
	const pairs = out.flatMap((a) =>
		into
			.filter(
				(b) =>
					a.account === b.other &&
					a.other === b.account &&
					a.amount === -b.amount &&
					nearEnough(a.date, b.date)
			)
			.map((b) => ({ a, b, apart: transferDaysApart(a.date, b.date) }))
	);
	pairs.sort((x, y) => x.apart - y.apart || x.a.date.localeCompare(y.a.date) || x.a.id - y.a.id);
	const paired = new Set<number>();
	for (const { a, b } of pairs) {
		if (paired.has(a.id) || paired.has(b.id)) continue;
		paired.add(a.id).add(b.id);
	}
	return paired;
}
