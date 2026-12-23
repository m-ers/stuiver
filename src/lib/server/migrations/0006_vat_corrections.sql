-- A mistake in a filed return is put right in a later one, or separately. Both are kept
-- apart from the figures as they were first filed, so those stay as they were.
-- `included` holds the corrections of earlier periods that went in with a return (JSON,
-- per period); `supplements` the separate corrections of the period itself, oldest first.
ALTER TABLE vat_return ADD COLUMN included TEXT NOT NULL DEFAULT '{}'
	CHECK (json_valid(included));
ALTER TABLE vat_return ADD COLUMN supplements TEXT NOT NULL DEFAULT '[]'
	CHECK (json_valid(supplements));
