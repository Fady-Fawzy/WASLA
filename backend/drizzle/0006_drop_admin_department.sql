-- Administrators no longer carry a department.
-- Reverting needs a value for every row: ADD COLUMN "Adepartment" VARCHAR(100) NOT NULL DEFAULT (...) first.
ALTER TABLE "dbo"."Administrator" DROP COLUMN "Adepartment";
