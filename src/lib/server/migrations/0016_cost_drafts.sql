-- Costs that are not finished, such as only the photo of a receipt. They have a table of
-- their own, so that they count nowhere: no VAT return, ledger, total or export reads it.
CREATE TABLE cost_draft (
	-- Never given out again, so that an old link cannot come to show another draft.
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	-- What was typed in the form, as JSON.
	fields TEXT NOT NULL,
	receipt_name TEXT,
	receipt_type TEXT CHECK (
		receipt_type IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')
	),
	receipt BLOB,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL
) STRICT;
