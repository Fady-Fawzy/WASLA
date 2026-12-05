-- Who records and who verifies a payment:
--   supplier payment: an administrator records it (Admin_id), the offer's supplier verifies it;
--   client payment:   the client records it (no administrator yet, Admin_id NULL), an
--                     administrator verifies or rejects it and becomes Admin_id.
ALTER TABLE "dbo"."Payment" ALTER COLUMN "Admin_id" DROP NOT NULL;