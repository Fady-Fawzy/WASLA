-- Admin types live in Administrator.Atitle: 'Super Admin', 'General Admin' or 'Material Admin'.
-- No schema change. Every existing administrator becomes a General Admin; the one Super Admin is
-- created afterwards with `npm run admin:create` (or an existing admin is promoted by hand).
UPDATE "dbo"."Administrator"
SET "Atitle" = 'General Admin'
WHERE "Atitle" NOT IN ('Super Admin', 'General Admin', 'Material Admin');
