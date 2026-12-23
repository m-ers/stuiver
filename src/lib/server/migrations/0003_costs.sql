-- What the business paid for: one row per receipt or invoice of a supplier.
-- Dates are written as 2027-01-31, amounts in whole cents.
CREATE TABLE cost (
	id INTEGER PRIMARY KEY,
	cost_date TEXT NOT NULL,
	supplier TEXT NOT NULL,
	description TEXT NOT NULL DEFAULT '',
	-- What it was for; the year overview adds costs up per category.
	category TEXT NOT NULL,
	-- The amount on the receipt, with the Dutch VAT that is on it. Below zero for a refund.
	total INTEGER NOT NULL CHECK (total <> 0),
	-- How the VAT stands on the receipt; see COST_VAT_KINDS in src/lib/cost.ts.
	vat_kind TEXT NOT NULL CHECK (
		vat_kind IN ('high', 'low', 'mixed', 'none', 'reverse', 'eu', 'outside-eu')
	),
	-- The Dutch VAT: on the receipt, or owed here when the supplier charged none.
	vat_amount INTEGER NOT NULL,
	-- The part of it that is deducted. It was decided when the cost was saved, so a later
	-- change of the VAT scheme leaves old costs as they were.
	deductible_vat INTEGER NOT NULL,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	CHECK (abs(deductible_vat) <= abs(vat_amount))
) STRICT;

CREATE INDEX cost_by_date ON cost (cost_date);

-- The photo or PDF of the receipt. Receipts have to be kept for seven years, so the file
-- lives in the database: it is in every backup, together with the cost it belongs to.
CREATE TABLE cost_receipt (
	cost_id INTEGER PRIMARY KEY REFERENCES cost (id) ON DELETE CASCADE,
	-- The name the file had, to save it under again.
	name TEXT NOT NULL,
	type TEXT NOT NULL CHECK (
		type IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')
	),
	size INTEGER NOT NULL,
	content BLOB NOT NULL,
	added_at TEXT NOT NULL
) STRICT;
