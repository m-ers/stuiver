-- To call a client from their page. It is not printed on invoices.
ALTER TABLE client ADD COLUMN phone TEXT NOT NULL DEFAULT '';
