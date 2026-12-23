-- Whether a cost was paid from the business account or with private money. The ledger books
-- the second as money put into the business.
ALTER TABLE cost ADD COLUMN paid_with TEXT NOT NULL DEFAULT 'business'
	CHECK (paid_with IN ('business', 'private'));
