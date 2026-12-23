-- The people and businesses you send invoices to. Empty text means "not filled in".
CREATE TABLE client (
	id INTEGER PRIMARY KEY,
	name TEXT NOT NULL,
	-- The person the invoice is for the attention of.
	contact TEXT NOT NULL DEFAULT '',
	address TEXT NOT NULL DEFAULT '',
	postcode TEXT NOT NULL DEFAULT '',
	city TEXT NOT NULL DEFAULT '',
	email TEXT NOT NULL DEFAULT '',
	kvk TEXT NOT NULL DEFAULT '',
	vat_id TEXT NOT NULL DEFAULT '',
	-- NULL: the payment term of your own business applies.
	payment_term_days INTEGER CHECK (payment_term_days BETWEEN 0 AND 90),
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL
) STRICT;

-- Invoices and credit notes. A draft has no number yet. Issuing it gives it its number;
-- after that it can still be corrected, and it keeps that number. An issued invoice can be
-- removed, but only on purpose: `removing` is set first, and the triggers below refuse
-- anything else that would delete it. (Stuiver opens the database with recursive_triggers
-- on, so that replacing a row counts as deleting it.)
-- Dates are written as 2027-01-31, amounts in whole cents.
CREATE TABLE invoice (
	id INTEGER PRIMARY KEY,
	client_id INTEGER NOT NULL REFERENCES client (id),
	status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'issued')),
	-- "2027-0001": the year of the invoice date and a number that counts up in that year.
	number TEXT UNIQUE,
	number_year INTEGER,
	number_sequence INTEGER CHECK (number_sequence >= 1),
	invoice_date TEXT NOT NULL,
	delivery_date TEXT NOT NULL,
	due_date TEXT,
	-- For a credit note: the invoice it corrects.
	credit_for_id INTEGER REFERENCES invoice (id) CHECK (credit_for_id IS NOT id),
	-- Counts the changes to what the invoice says: 1 for a new draft, one more each time
	-- it is saved or issued. A form says which one it was filled in for, so that an old
	-- screen cannot overwrite a newer invoice, and each PDF belongs to one of them.
	revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
	reference TEXT NOT NULL DEFAULT '',
	note TEXT NOT NULL DEFAULT '',
	-- Your own details and those of the client as they were when the invoice was issued
	-- or last changed (JSON). Later changes to either do not reach it by themselves.
	seller TEXT CHECK (seller IS NULL OR json_valid(seller)),
	buyer TEXT CHECK (buyer IS NULL OR json_valid(buyer)),
	subtotal INTEGER,
	vat_total INTEGER,
	total INTEGER,
	issued_at TEXT,
	-- The day the invoice was paid and what was paid then. A credit note is not paid.
	paid_on TEXT,
	paid_amount INTEGER,
	-- 1 only in the moment an issued invoice is removed on purpose.
	removing INTEGER NOT NULL DEFAULT 0 CHECK (removing IN (0, 1)),
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	UNIQUE (number_year, number_sequence),
	CHECK (
		(status = 'draft' AND number IS NULL AND number_year IS NULL AND number_sequence IS NULL
			AND paid_on IS NULL)
		OR (status = 'issued' AND number_sequence IS NOT NULL
			AND number_year = CAST(substr(invoice_date, 1, 4) AS INTEGER)
			AND number IS printf('%d-%04d', number_year, number_sequence)
			AND due_date IS NOT NULL AND seller IS NOT NULL AND buyer IS NOT NULL
			AND subtotal IS NOT NULL AND vat_total IS NOT NULL
			AND total IS subtotal + vat_total
			AND issued_at IS NOT NULL)
	),
	CHECK ((paid_on IS NULL) = (paid_amount IS NULL)),
	CHECK (paid_on IS NULL OR credit_for_id IS NULL)
) STRICT;

CREATE INDEX invoice_by_client ON invoice (client_id);
CREATE INDEX invoice_by_date ON invoice (invoice_date);
-- An invoice has at most one credit note.
CREATE UNIQUE INDEX invoice_one_credit_note ON invoice (credit_for_id)
	WHERE credit_for_id IS NOT NULL;

-- The number the next invoice of a year gets, when that should be further on than one
-- more than the last number used. Set under Settings; a year without a row counts on by
-- itself.
CREATE TABLE invoice_series (
	year INTEGER PRIMARY KEY,
	next_sequence INTEGER NOT NULL CHECK (next_sequence >= 1)
) STRICT, WITHOUT ROWID;

-- The lines of an invoice, in the order of `position`. The number is kept in hundredths
-- (7,5 hours is 750), the price per piece in cents.
CREATE TABLE invoice_line (
	id INTEGER PRIMARY KEY,
	invoice_id INTEGER NOT NULL REFERENCES invoice (id) ON DELETE CASCADE,
	position INTEGER NOT NULL,
	description TEXT NOT NULL,
	quantity INTEGER NOT NULL,
	unit_price INTEGER NOT NULL,
	vat TEXT NOT NULL
		CHECK (vat IN ('high', 'low', 'zero', 'reverse-high', 'reverse-low', 'none')),
	UNIQUE (invoice_id, position)
) STRICT;

-- The VAT of an issued invoice per kind. `percent` is what was charged; `rate` is the
-- rate the kind is about (also for VAT reversed to the customer), NULL when there is no
-- VAT at all. The VAT return adds up these rows.
CREATE TABLE invoice_vat (
	invoice_id INTEGER NOT NULL REFERENCES invoice (id) ON DELETE CASCADE,
	kind TEXT NOT NULL
		CHECK (kind IN ('high', 'low', 'zero', 'reverse-high', 'reverse-low', 'none')),
	percent INTEGER NOT NULL,
	rate INTEGER,
	base INTEGER NOT NULL,
	amount INTEGER NOT NULL,
	PRIMARY KEY (invoice_id, kind)
) STRICT, WITHOUT ROWID;

-- The PDFs of an issued invoice. Each one is drawn once and then kept, so that an update
-- of Stuiver does not change what an invoice looks like. Changing the invoice gives it a
-- new PDF next to the earlier ones: invoices have to be kept as they were sent. They go
-- only together with the invoice, when that is removed.
CREATE TABLE invoice_pdf (
	invoice_id INTEGER NOT NULL REFERENCES invoice (id),
	-- The revision of the invoice this PDF shows.
	revision INTEGER NOT NULL,
	pdf BLOB NOT NULL,
	created_at TEXT NOT NULL,
	PRIMARY KEY (invoice_id, revision)
) STRICT;

CREATE TRIGGER invoice_issued_is_kept
BEFORE DELETE ON invoice
WHEN OLD.status = 'issued' AND OLD.removing = 0
BEGIN
	SELECT RAISE(ABORT, 'An issued invoice cannot be deleted.');
END;

CREATE TRIGGER invoice_issued_stays_issued
BEFORE UPDATE OF status ON invoice
WHEN OLD.status = 'issued' AND NEW.status IS NOT 'issued'
BEGIN
	SELECT RAISE(ABORT, 'An issued invoice cannot become a draft again.');
END;

CREATE TRIGGER invoice_issued_keeps_number
BEFORE UPDATE OF number, number_year, number_sequence ON invoice
WHEN OLD.status = 'issued' AND (NEW.number IS NOT OLD.number
	OR NEW.number_year IS NOT OLD.number_year
	OR NEW.number_sequence IS NOT OLD.number_sequence)
BEGIN
	SELECT RAISE(ABORT, 'An issued invoice keeps its number.');
END;

CREATE TRIGGER invoice_pdf_shows_the_issued_invoice
BEFORE INSERT ON invoice_pdf
WHEN NEW.revision IS NOT
	(SELECT revision FROM invoice WHERE id = NEW.invoice_id AND status = 'issued')
BEGIN
	SELECT RAISE(ABORT, 'A PDF is kept of an issued invoice as it is now.');
END;

CREATE TRIGGER invoice_pdf_is_kept
BEFORE DELETE ON invoice_pdf
WHEN EXISTS (SELECT 1 FROM invoice WHERE id = OLD.invoice_id AND removing = 0)
BEGIN
	SELECT RAISE(ABORT, 'The PDF of an issued invoice is kept.');
END;

CREATE TRIGGER invoice_pdf_stays_as_it_is
BEFORE UPDATE ON invoice_pdf
BEGIN
	SELECT RAISE(ABORT, 'The PDF of an issued invoice is kept as it is.');
END;
