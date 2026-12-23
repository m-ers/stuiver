export type PartOfDay = 'morning' | 'afternoon' | 'evening';

/** The part of the day in the Netherlands, to pick the greeting that fits. */
export function partOfDay(now: Date): PartOfDay {
	const hour = Number(
		new Intl.DateTimeFormat('en-GB', {
			hour: '2-digit',
			hourCycle: 'h23',
			timeZone: 'Europe/Amsterdam'
		}).format(now)
	);
	if (hour >= 6 && hour < 12) return 'morning';
	if (hour >= 12 && hour < 18) return 'afternoon';
	return 'evening';
}
