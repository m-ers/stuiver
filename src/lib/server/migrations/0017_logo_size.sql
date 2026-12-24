-- How large the logo is printed, as a percentage of the standard size. An issued invoice keeps
-- the size it was made with in its copy of the details of the business, like the logo itself.
ALTER TABLE logo ADD COLUMN size INTEGER NOT NULL DEFAULT 100 CHECK (size BETWEEN 50 AND 175);
