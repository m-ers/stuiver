-- Files that were downloaded at the bank and read in.
CREATE TABLE bank_import (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	file_name TEXT NOT NULL,
	format TEXT NOT NULL CHECK (format IN ('camt', 'ing', 'rabo')),
	imported_at TEXT NOT NULL,
	-- How the account stood according to the file, when it says so. Both or neither.
	opening_date TEXT,
	opening_amount INTEGER,
	closing_date TEXT,
	closing_amount INTEGER
) STRICT;

-- One movement on the business account, and what the owner said it is. Without a kind it
-- still has to be looked at, and nothing is booked for it.
--   payment: of an invoice, or back to a client (the sign of the amount tells which)
--   cost:    pays a cost, or is the refund of one
--   vat:     VAT paid to or received from the Belastingdienst
--   private: the owner takes money out or puts money in
--   ignore:  nothing to book
CREATE TABLE bank_line (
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
	kind TEXT CHECK (kind IN ('payment', 'cost', 'vat', 'private', 'ignore')),
	payment_id INTEGER REFERENCES payment (id),
	cost_id INTEGER REFERENCES cost (id),
	-- 1 when the payment or the cost was made from this line: undoing then removes it.
	made INTEGER NOT NULL DEFAULT 0 CHECK (made IN (0, 1)),
	-- When the choice was made, so that an old screen cannot undo a newer one.
	decided_at TEXT,
	CHECK ((kind IS 'payment') = (payment_id IS NOT NULL)),
	CHECK ((kind IS 'cost') = (cost_id IS NOT NULL))
) STRICT;

-- Which files held a movement. Files can overlap: removing one keeps what another holds.
CREATE TABLE bank_import_line (
	import_id INTEGER NOT NULL REFERENCES bank_import (id) ON DELETE CASCADE,
	line_id INTEGER NOT NULL REFERENCES bank_line (id) ON DELETE CASCADE,
	PRIMARY KEY (import_id, line_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX bank_import_line_by_line ON bank_import_line (line_id);
CREATE INDEX bank_line_by_day ON bank_line (iban, booked_on, amount);
CREATE UNIQUE INDEX bank_line_payment ON bank_line (payment_id);
CREATE UNIQUE INDEX bank_line_cost ON bank_line (cost_id);

-- The balance of the business account at the end of a day, as the owner gave it.
CREATE TABLE bank_opening (
	id INTEGER PRIMARY KEY CHECK (id = 1),
	balance_on TEXT NOT NULL,
	amount INTEGER NOT NULL
) STRICT;

-- A payment or cost that is removed elsewhere, or changed so that the line no longer fits,
-- sends the line back to the ones that have to be looked at.
CREATE TRIGGER bank_line_loses_its_payment
BEFORE DELETE ON payment
BEGIN
	UPDATE bank_line SET kind = NULL, payment_id = NULL, made = 0, decided_at = NULL
	WHERE payment_id = OLD.id;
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
