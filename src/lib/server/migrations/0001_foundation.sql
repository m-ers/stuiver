-- The one person who uses this installation. There is exactly one row.
CREATE TABLE admin (
	id INTEGER PRIMARY KEY CHECK (id = 1),
	password_hash TEXT NOT NULL,
	updated_at TEXT NOT NULL
) STRICT;

-- How Stuiver addresses that person. Kept apart from the password, so that resetting a
-- forgotten password does not lose it. There is exactly one row.
CREATE TABLE profile (
	id INTEGER PRIMARY KEY CHECK (id = 1),
	name TEXT NOT NULL,
	updated_at TEXT NOT NULL
) STRICT;

-- Signed-in browsers. Only a hash of the cookie value is stored, so a copy of the
-- database cannot be used to sign in. Times are in seconds since 1970 (UTC).
CREATE TABLE session (
	token_hash TEXT PRIMARY KEY,
	created_at INTEGER NOT NULL,
	last_seen_at INTEGER NOT NULL,
	expires_at INTEGER NOT NULL
) STRICT;

-- The details of your own business, as they will appear on invoices.
-- There is exactly one row. Empty text means "not filled in yet".
CREATE TABLE company (
	id INTEGER PRIMARY KEY CHECK (id = 1),
	name TEXT NOT NULL DEFAULT '',
	address TEXT NOT NULL DEFAULT '',
	postcode TEXT NOT NULL DEFAULT '',
	city TEXT NOT NULL DEFAULT '',
	kvk TEXT NOT NULL DEFAULT '',
	vat_id TEXT NOT NULL DEFAULT '',
	-- 'standard': charges VAT. 'kor': small-business scheme. 'exempt': the work itself is exempt.
	vat_scheme TEXT NOT NULL DEFAULT 'standard' CHECK (vat_scheme IN ('standard', 'kor', 'exempt')),
	iban TEXT NOT NULL DEFAULT '',
	account_holder TEXT NOT NULL DEFAULT '',
	email TEXT NOT NULL DEFAULT '',
	phone TEXT NOT NULL DEFAULT '',
	payment_term_days INTEGER NOT NULL DEFAULT 14,
	updated_at TEXT NOT NULL
) STRICT;
