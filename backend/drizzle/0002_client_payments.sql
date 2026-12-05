-- Client payments: a Payment with no supplier offer, tied to its project through PaymentProject.
-- The server requires an offer for supplier payments and a project for client payments.
-- Reverting needs every Payment row to have an offer again (client payments removed first).
ALTER TABLE "dbo"."Payment" ALTER COLUMN "Supplier_offer_id" DROP NOT NULL;