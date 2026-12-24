-- One movement on the bank can pay several invoices: a client who pays them in one
-- transfer. The payment of a line moves out of bank_line into a table of its own. SQLite
-- cannot drop a column that a check speaks of, so bank_line is built anew.

DROP TRIGGER bank_line_loses_its_payment;
DROP TRIGGER bank_line_loses_its_cost;
DROP TRIGGER bank_line_no_longer_fits_its_cost;

CREATE TEMP TABLE held_payment AS
	SELECT payment_id, id AS line_id, made FROM bank_line WHERE payment_id IS NOT NULL;
-- Dropping bank_line empties this table with it.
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
	kind TEXT CHECK (kind IN ('payment', 'cost', 'vat', 'private', 'ignore')),
	cost_id INTEGER REFERENCES cost (id),
	-- 1 when the cost was made from this line: undoing then removes it.
	made INTEGER NOT NULL DEFAULT 0 CHECK (made IN (0, 1)),
	-- When the choice was made, so that an old screen cannot undo a newer one.
	decided_at TEXT,
	CHECK ((kind IS 'cost') = (cost_id IS NOT NULL))
) STRICT;

INSERT INTO bank_line_new (id, format, iban, booked_on, amount, name, counter_iban,
		description, bank_ref, kind, cost_id, made, decided_at)
	SELECT id, format, iban, booked_on, amount, name, counter_iban, description, bank_ref, kind,
		cost_id, CASE WHEN kind IS 'cost' THEN made ELSE 0 END, decided_at
	FROM bank_line;

-- The id of a removed line is still never given out again.
DELETE FROM sqlite_sequence WHERE name = 'bank_line_new';
INSERT INTO sqlite_sequence (name, seq)
	SELECT 'bank_line_new', seq FROM sqlite_sequence WHERE name = 'bank_line';

DROP TABLE bank_line;
ALTER TABLE bank_line_new RENAME TO bank_line;

INSERT INTO bank_import_line SELECT * FROM held_import_line;
DROP TABLE held_import_line;

CREATE INDEX bank_line_by_day ON bank_line (iban, booked_on, amount);
CREATE UNIQUE INDEX bank_line_cost ON bank_line (cost_id);

-- The payments a movement stands for. A payment belongs to one movement at most.
CREATE TABLE bank_payment (
	payment_id INTEGER PRIMARY KEY REFERENCES payment (id),
	line_id INTEGER NOT NULL REFERENCES bank_line (id) ON DELETE CASCADE,
	-- 1 when the payment was made from the line: undoing then removes it.
	made INTEGER NOT NULL CHECK (made IN (0, 1))
) STRICT;

INSERT INTO bank_payment (payment_id, line_id, made)
	SELECT payment_id, line_id, made FROM held_payment;
DROP TABLE held_payment;

CREATE INDEX bank_payment_by_line ON bank_payment (line_id);

-- A payment or cost that is removed elsewhere, or changed so that the line no longer fits,
-- sends the line back to the ones that have to be looked at. The other payments of the
-- line stay on their invoices, as payments that can be tied to it again.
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
