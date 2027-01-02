-- Filing a return and paying it are two things, each on a day of its own. Empty while the
-- amount is still to be paid or to come back. A movement on the bank that is tied to the
-- return has the day itself, as with a cost.
ALTER TABLE vat_return ADD COLUMN paid_on TEXT;

-- Of a return whose due date has passed nobody said whether it was paid. '' stands for that:
-- it is taken as settled, so that old quarters do not ask for anything.
UPDATE vat_return SET paid_on = ''
WHERE date('now') > CASE
	WHEN period LIKE '%-y' THEN (substr(period, 1, 4) + 1) || '-03-31'
	ELSE date(
		printf(
			'%s-%02d-01',
			substr(period, 1, 4),
			CASE WHEN period LIKE '%-m%' THEN substr(period, 7) ELSE substr(period, 6) * 3 END
		),
		'+2 months', '-1 day'
	)
END;

-- The return that a movement of the kind 'vat' paid, when the owner said which.
ALTER TABLE bank_line ADD COLUMN vat_period TEXT REFERENCES vat_return (period)
	CHECK (vat_period IS NULL OR kind IS 'vat');
CREATE UNIQUE INDEX bank_line_vat_period ON bank_line (vat_period);

-- From which year on the return is filed per month, quarter or year, so that a new choice
-- leaves the years before it as they were. The column company.vat_period stays the one that
-- was chosen last: that of the last row.
CREATE TABLE vat_period (
	since INTEGER PRIMARY KEY,
	period TEXT NOT NULL CHECK (period IN ('month', 'quarter', 'year'))
) STRICT;

-- What an existing installation has counts for every year, as it did until now.
INSERT INTO vat_period (since, period) SELECT 0, vat_period FROM company;
