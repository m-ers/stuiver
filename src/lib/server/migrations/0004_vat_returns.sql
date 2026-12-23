-- How often the VAT return is filed.
ALTER TABLE company ADD COLUMN vat_period TEXT NOT NULL DEFAULT 'quarter'
	CHECK (vat_period IN ('month', 'quarter', 'year'));

-- The VAT returns that were filed, one row per period: "2027-3" is a quarter, "2027-m11" a
-- month and "2027-y" a year. The figures are kept as they were filed (JSON), so that a
-- later change to an invoice or a cost of that period shows.
CREATE TABLE vat_return (
	period TEXT PRIMARY KEY,
	filed_on TEXT NOT NULL,
	figures TEXT NOT NULL CHECK (json_valid(figures))
) STRICT, WITHOUT ROWID;
