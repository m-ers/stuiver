import type Database from 'better-sqlite3';
import { todayInTheNetherlands, yearOf } from '../dates.ts';
import { ledgerYears } from '../ledger/year.ts';
import { readBookings } from './ledger.ts';

/**
 * The bookings, for the pages of one year. Null when the address names a year there is
 * nothing to show of.
 */
export function readYear(db: Database.Database, param: string) {
	const today = todayInTheNetherlands();
	const bookings = readBookings(db);
	const years = ledgerYears(bookings, yearOf(today));
	const year = years.find((one) => String(one) === param);
	if (year === undefined) return null;
	return {
		year,
		years,
		/** Whether the year is over. */
		over: year < yearOf(today),
		/** Oldest first. */
		bookings: bookings.filter((booking) => yearOf(booking.date) === year),
		allBookings: bookings
	};
}
