-- Optional persistence for ephemeral servers. Apply after the Drizzle migrations.
CREATE SCHEMA IF NOT EXISTS portal;
CREATE TABLE IF NOT EXISTS portal.supplier_catalog (
  supplier_id integer NOT NULL REFERENCES dbo."Supplier"("User_ID") ON DELETE CASCADE,
  material_code varchar(50) NOT NULL REFERENCES dbo."Material"("MAT_code"),
  unit_price numeric(18,2) NOT NULL CHECK (unit_price >= 0),
  delivery_days bigint NOT NULL CHECK (delivery_days >= 0),
  PRIMARY KEY (supplier_id, material_code)
);
