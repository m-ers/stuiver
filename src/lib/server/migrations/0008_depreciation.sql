-- Depreciation of a purchase that is used for more than a year. Without a number of years a
-- cost counts in full in the year it was made, as all costs did before.
ALTER TABLE cost ADD COLUMN useful_years INTEGER CHECK (useful_years BETWEEN 2 AND 50);
-- What it is still worth after those years, in cents.
ALTER TABLE cost ADD COLUMN residual_value INTEGER NOT NULL DEFAULT 0 CHECK (residual_value >= 0);
