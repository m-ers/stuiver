-- A cost is a receipt, paid on the spot, or an invoice of a supplier, which is owed until it
-- is paid. All costs that there were are receipts.
ALTER TABLE cost ADD COLUMN kind TEXT NOT NULL DEFAULT 'receipt'
	CHECK (kind IN ('receipt', 'invoice'));
-- The number the supplier gave the invoice.
ALTER TABLE cost ADD COLUMN invoice_number TEXT NOT NULL DEFAULT '';
ALTER TABLE cost ADD COLUMN due_date TEXT;
-- The day the owner said an invoice was paid. A movement of the bank that is tied to the
-- cost says so itself, and goes before this.
ALTER TABLE cost ADD COLUMN paid_date TEXT;
