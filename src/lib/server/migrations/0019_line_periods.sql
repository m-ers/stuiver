-- When what a line charges for was delivered: one day (both the same) or a stretch of days.
-- Empty: on the delivery date of the invoice.
ALTER TABLE invoice_line ADD COLUMN period_from TEXT NOT NULL DEFAULT '';
ALTER TABLE invoice_line ADD COLUMN period_to TEXT NOT NULL DEFAULT ''
	CHECK ((period_from = '') = (period_to = '') AND period_from <= period_to);
