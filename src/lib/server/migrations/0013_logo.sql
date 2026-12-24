-- The logo of the business, for on invoices. An issued invoice says which logo it was made
-- with (in its copy of the details of the business), so an earlier one is kept as long as an
-- invoice shows it.
CREATE TABLE logo (
	-- Never given out again, so that an invoice cannot come to show another logo.
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	type TEXT NOT NULL CHECK (type IN ('image/png', 'image/jpeg')),
	content BLOB NOT NULL,
	-- 1 for the logo of new invoices.
	current INTEGER NOT NULL CHECK (current IN (0, 1))
) STRICT;

CREATE UNIQUE INDEX logo_current ON logo (current) WHERE current = 1;
