-- Since when each VAT scheme applies, so that a document follows the scheme of its own date
-- and not the one of today. A row counts from `since` until the next one. The column
-- company.vat_scheme stays the scheme that was chosen last: the one of the last row.
CREATE TABLE vat_scheme (
	since TEXT PRIMARY KEY,
	scheme TEXT NOT NULL CHECK (scheme IN ('standard', 'kor', 'exempt'))
) STRICT, WITHOUT ROWID;

-- What an existing installation has counts for every date, as it did until now.
INSERT INTO vat_scheme (since, scheme) SELECT '0000-01-01', vat_scheme FROM company;
