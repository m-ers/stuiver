-- Several business accounts side by side. Until now there was one opening balance for all
-- that was read in, and the accounts were only the IBANs of the lines.

CREATE TABLE bank_account (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	-- '' for an opening balance that was given before anything was read in, while the
	-- business details had no IBAN: the first account that is read in takes it over.
	iban TEXT NOT NULL UNIQUE,
	name TEXT NOT NULL DEFAULT '',
	-- The balance at the end of a day, as the owner gave it. Both or neither.
	opening_date TEXT,
	opening_amount INTEGER,
	CHECK ((opening_date IS NULL) = (opening_amount IS NULL))
) STRICT;

-- The opening balance goes to the account in use on its day: that of the business details
-- when it had moved by then, else that of the last movement up to that day. It comes first,
-- as costs and payments that no statement shows are part of its balance.
INSERT INTO bank_account (iban, opening_date, opening_amount)
	SELECT COALESCE(
		(SELECT l.iban FROM bank_line l, company c
		 WHERE l.iban = upper(replace(c.iban, ' ', '')) AND l.booked_on <= o.balance_on LIMIT 1),
		(SELECT iban FROM bank_line WHERE booked_on <= o.balance_on
		 ORDER BY booked_on DESC, id DESC LIMIT 1),
		(SELECT iban FROM bank_line ORDER BY id LIMIT 1),
		(SELECT upper(replace(iban, ' ', '')) FROM company),
		''
	), o.balance_on, o.amount
	FROM bank_opening o;

INSERT INTO bank_account (iban)
	SELECT iban FROM bank_line
	WHERE iban NOT IN (SELECT iban FROM bank_account)
	GROUP BY iban ORDER BY MIN(id);

-- The one balance was that of all the accounts together. So another account with movements
-- up to that day held nothing then: that leaves every balance in the books as it was.
UPDATE bank_account SET opening_date = (SELECT balance_on FROM bank_opening), opening_amount = 0
WHERE opening_date IS NULL AND EXISTS (
	SELECT 1 FROM bank_line l, bank_opening o
	WHERE l.iban = bank_account.iban AND l.booked_on <= o.balance_on
);

DROP TABLE bank_opening;

-- A line can now be a transfer to or from another account of the business. SQLite cannot
-- change a check, so bank_line is built anew, as in 0011.

DROP TRIGGER bank_line_loses_its_payment;
DROP TRIGGER bank_line_loses_its_cost;
DROP TRIGGER bank_line_no_longer_fits_its_cost;

-- Dropping bank_line empties these two tables with it.
CREATE TEMP TABLE held_payment AS SELECT * FROM bank_payment;
CREATE TEMP TABLE held_import_line AS SELECT * FROM bank_import_line;

CREATE TABLE bank_line_new (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	-- The kind of file it was first read from: its texts are worded that way.
	format TEXT NOT NULL CHECK (format IN ('camt', 'ing', 'rabo')),
	iban TEXT NOT NULL,
	booked_on TEXT NOT NULL,
	amount INTEGER NOT NULL CHECK (amount <> 0),
	name TEXT NOT NULL,
	counter_iban TEXT NOT NULL,
	description TEXT NOT NULL,
	bank_ref TEXT NOT NULL,
	-- A line of the kind 'payment' has its payments in bank_payment.
	kind TEXT CHECK (kind IN ('payment', 'cost', 'vat', 'private', 'transfer', 'ignore')),
	cost_id INTEGER REFERENCES cost (id),
	-- The other account of a transfer.
	transfer_account_id INTEGER REFERENCES bank_account (id),
	-- 1 when the cost was made from this line: undoing then removes it.
	made INTEGER NOT NULL DEFAULT 0 CHECK (made IN (0, 1)),
	-- When the choice was made, so that an old screen cannot undo a newer one.
	decided_at TEXT,
	CHECK ((kind IS 'cost') = (cost_id IS NOT NULL)),
	CHECK ((kind IS 'transfer') = (transfer_account_id IS NOT NULL))
) STRICT;

INSERT INTO bank_line_new (id, format, iban, booked_on, amount, name, counter_iban,
		description, bank_ref, kind, cost_id, made, decided_at)
	SELECT id, format, iban, booked_on, amount, name, counter_iban, description, bank_ref, kind,
		cost_id, made, decided_at
	FROM bank_line;

-- The id of a removed line is still never given out again.
DELETE FROM sqlite_sequence WHERE name = 'bank_line_new';
INSERT INTO sqlite_sequence (name, seq)
	SELECT 'bank_line_new', seq FROM sqlite_sequence WHERE name = 'bank_line';

DROP TABLE bank_line;
ALTER TABLE bank_line_new RENAME TO bank_line;

INSERT INTO bank_payment SELECT * FROM held_payment;
INSERT INTO bank_import_line SELECT * FROM held_import_line;
DROP TABLE held_payment;
DROP TABLE held_import_line;

-- The owner was told to ignore a transfer between own accounts. Those become transfers, so
-- that the balance of each account is right. Not up to the day of an opening balance, which
-- holds them already, and not when the other side was said to be something else.
UPDATE bank_line SET kind = 'transfer',
	transfer_account_id = (SELECT id FROM bank_account a WHERE a.iban = bank_line.counter_iban)
WHERE kind = 'ignore'
	AND counter_iban <> iban
	AND EXISTS (SELECT 1 FROM bank_account a WHERE a.iban = bank_line.counter_iban)
	AND NOT EXISTS (
		SELECT 1 FROM bank_account a
		WHERE a.iban IN (bank_line.iban, bank_line.counter_iban)
			AND a.opening_date >= bank_line.booked_on
	)
	AND NOT EXISTS (
		SELECT 1 FROM bank_line o
		WHERE o.iban = bank_line.counter_iban AND o.amount = -bank_line.amount
			AND abs(julianday(o.booked_on) - julianday(bank_line.booked_on)) <= 5
			AND o.kind NOT IN ('ignore', 'transfer')
	);

CREATE INDEX bank_line_by_day ON bank_line (iban, booked_on, amount);
CREATE UNIQUE INDEX bank_line_cost ON bank_line (cost_id);

CREATE TRIGGER bank_line_loses_its_payment
BEFORE DELETE ON payment
WHEN EXISTS (SELECT 1 FROM bank_payment WHERE payment_id = OLD.id)
BEGIN
	UPDATE bank_line SET kind = NULL, decided_at = NULL
	WHERE id = (SELECT line_id FROM bank_payment WHERE payment_id = OLD.id);
	DELETE FROM bank_payment
	WHERE line_id = (SELECT line_id FROM bank_payment WHERE payment_id = OLD.id);
END;

CREATE TRIGGER bank_line_loses_its_cost
BEFORE DELETE ON cost
BEGIN
	UPDATE bank_line SET kind = NULL, cost_id = NULL, made = 0, decided_at = NULL
	WHERE cost_id = OLD.id;
END;

CREATE TRIGGER bank_line_no_longer_fits_its_cost
AFTER UPDATE OF total, paid_with ON cost
WHEN NEW.total <> OLD.total OR NEW.paid_with <> 'business'
BEGIN
	UPDATE bank_line SET kind = NULL, cost_id = NULL, made = 0, decided_at = NULL
	WHERE cost_id = OLD.id;
END;
