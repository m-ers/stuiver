-- One list of contacts. The `client` table now holds everyone the business deals with: those it
-- sends invoices to and those it has costs from. What a contact is follows from its use.
ALTER TABLE cost ADD COLUMN contact_id INTEGER REFERENCES client (id);
CREATE INDEX cost_by_contact ON cost (contact_id);
-- A draft keeps the name as typed, and the contact it names when there is one.
ALTER TABLE cost_draft ADD COLUMN contact_id INTEGER REFERENCES client (id);
-- 1 for a contact that was made from the name on a cost and not edited since. Such a contact
-- is removed again when the name is corrected and nothing is left on it.
ALTER TABLE client ADD COLUMN from_cost INTEGER NOT NULL DEFAULT 0 CHECK (from_cost IN (0, 1));

-- Suppliers that are not a contact yet, each once, spelled as on their newest cost.
INSERT INTO client (name, from_cost, created_at, updated_at)
SELECT name, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM (
	SELECT trim(supplier) AS name,
		ROW_NUMBER() OVER (PARTITION BY name_key(supplier) ORDER BY cost_date DESC, id DESC) AS place
	FROM cost
	WHERE name_key(supplier) NOT IN (SELECT name_key(name) FROM client)
)
WHERE place = 1;

-- `cost.supplier` stays as it was typed; screens and files show the name of the contact.
-- Of two clients with one name, the one with the most invoices gets the costs.
UPDATE cost SET contact_id = (
	SELECT c.id FROM client c
	WHERE name_key(c.name) = name_key(cost.supplier)
	ORDER BY (SELECT COUNT(*) FROM invoice i WHERE i.client_id = c.id) DESC, c.id
	LIMIT 1
);

UPDATE cost_draft SET contact_id = (
	SELECT c.id FROM client c
	WHERE name_key(c.name) = name_key(coalesce(json_extract(cost_draft.fields, '$.supplier'), ''))
	ORDER BY (SELECT COUNT(*) FROM cost WHERE contact_id = c.id) DESC, c.id
	LIMIT 1
);
