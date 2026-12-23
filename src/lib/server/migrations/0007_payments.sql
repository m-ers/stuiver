-- The money that moved for an invoice, one row per payment. Above zero: received from the
-- client. Below zero: paid back to the client, after a credit note or after the invoice was
-- lowered. A credit note has no payments of its own: they belong to the invoice it corrects.
-- AUTOINCREMENT: the id of a removed payment is never given out again, so that a button on
-- an old screen (and later a bank line) cannot point at another payment.
CREATE TABLE payment (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	invoice_id INTEGER NOT NULL REFERENCES invoice (id) ON DELETE CASCADE,
	paid_on TEXT NOT NULL,
	amount INTEGER NOT NULL CHECK (amount <> 0),
	created_at TEXT NOT NULL
) STRICT;

CREATE INDEX payment_by_invoice ON payment (invoice_id);

-- The one payment an invoice could hold until now. An invoice that was marked as paid with
-- nothing left to pay (amount 0) moved no money and gets no row.
-- The columns invoice.paid_on and invoice.paid_amount are not read or written from here on.
-- They keep what they held: removing them would mean building the invoice table anew.
INSERT INTO payment (invoice_id, paid_on, amount, created_at)
	SELECT id, paid_on, paid_amount, updated_at FROM invoice
	WHERE paid_on IS NOT NULL AND paid_amount <> 0
	ORDER BY paid_on, id;

CREATE TRIGGER payment_belongs_to_an_issued_invoice
BEFORE INSERT ON payment
WHEN NOT EXISTS (
	SELECT 1 FROM invoice
	WHERE id = NEW.invoice_id AND status = 'issued' AND credit_for_id IS NULL
)
BEGIN
	SELECT RAISE(ABORT, 'Only an issued invoice can be paid.');
END;

CREATE TRIGGER payment_stays_as_it_is
BEFORE UPDATE ON payment
BEGIN
	SELECT RAISE(ABORT, 'A payment is not changed: remove it and add it again.');
END;

CREATE TRIGGER invoice_with_payments_is_no_credit_note
BEFORE UPDATE OF credit_for_id ON invoice
WHEN NEW.credit_for_id IS NOT NULL
	AND EXISTS (SELECT 1 FROM payment WHERE invoice_id = OLD.id)
BEGIN
	SELECT RAISE(ABORT, 'A paid invoice cannot become a credit note.');
END;
