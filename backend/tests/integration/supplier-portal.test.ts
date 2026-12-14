import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/config/database.js";
import { localIsoDate } from "../../src/shared/utils/dates.js";
import { companyMaterialRequest, complaint, message, offerContainsMaterial, supplier, supplierOffer, userAccount, warehouseMaterial } from "../../src/db/index.js";
import { ORIGIN, account, openTestDatabase, resetDatabase, signIn, testDatabaseUrl, type Fixtures, type TestApp } from "./admin-fixtures.js";

/**
 * The Supplier portal. Fixtures: supplier@ already has a Submitted offer (ids.offer) on the Open
 * request ids.cmr, which asks for ST-016 and CM-042; supplier2@ has none. admin@ is the Super Admin,
 * material@ the Material Admin (who decides offers and records payments), finance@ a General Admin.
 */
describe.skipIf(!testDatabaseUrl)("Supplier portal (PostgreSQL integration)", () => {
  let db: Database;
  let app: TestApp;
  let ids: Fixtures;
  let supplier2: number;

  beforeAll(() => {
    db = openTestDatabase();
  });

  afterAll(async () => {
    await db?.$client.end();
  });

  beforeEach(async () => {
    ({ app, ids } = await resetDatabase(db));
    supplier2 = await account(db, "supplier2@wasla.test", { role: "Supplier", taxRegNo: "TAX-2", address: "Suez" });
    await db.insert(offerContainsMaterial).values([
      { Supplier_offer_id: ids.offer, Material_code: "ST-016", Qty: "10.000", Unit_Price: "400.00" },
      { Supplier_offer_id: ids.offer, Material_code: "CM-042", Qty: "100.000", Unit_Price: "11.50" },
    ]);
  });

  async function as(email: string) {
    const agent = await signIn(app, email);
    return {
      get: (path: string) => agent.get(path),
      post: (path: string, body?: object) => agent.post(path).set("Origin", ORIGIN).send(body),
      patch: (path: string, body: object) => agent.patch(path).set("Origin", ORIGIN).send(body),
    };
  }

  const line = (materialCode: string, qty: number, unitPrice: number) => ({ materialCode, qty, unitPrice });
  const offerBody = (extra: object = {}) => ({
    companyMaterialRequestId: ids.cmr,
    validityDays: 14,
    items: [line("ST-016", 5.5, 410.25), line("CM-042", 20, 12)],
    ...extra,
  });
  const ago = (days: number) => localIsoDate(new Date(Date.now() - days * 86_400_000));

  /** The offer ids.offer, accepted by the Material Admin: the purchase order. */
  async function accept() {
    const res = await (await as("material@wasla.test")).post(`/api/v1/supplier-offers/${ids.offer}/decision`, { status: "Accepted" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  }

  describe("private supplier catalog", () => {
    const url = "/api/v1/supplier-catalog";
    const item = { materialCode: "ST-016", unitPrice: 399.25, deliveryDays: 4 };

    it("persists a material across sessions and isolates prices by supplier", async () => {
      const owner = await as("supplier@wasla.test");
      expect((await owner.post(url, item)).status).toBe(200);
      const fresh = await as("supplier@wasla.test");
      expect((await fresh.get(url)).body.items).toEqual([item]);
      expect((await (await as("supplier2@wasla.test")).get(url)).body.items).toEqual([]);
      const revised = { ...item, unitPrice: 410, deliveryDays: 0 };
      expect((await fresh.post(url, revised)).status).toBe(200);
      expect((await owner.get(url)).body.items).toEqual([revised]);
      expect((await owner.post(url + "/remove", { materialCode: item.materialCode })).status).toBe(204);
      expect((await owner.get(url)).body.items).toEqual([]);
    });

    it("checks permissions, known materials and valid prices and delivery times", async () => {
      const admin = await as("admin@wasla.test");
      expect((await admin.get(url)).status).toBe(403);
      expect((await admin.post(url, item)).status).toBe(403);
      const owner = await as("supplier@wasla.test");
      for (const invalid of [{ unitPrice: -1 }, { unitPrice: 1.234 }, { deliveryDays: -1 }, { deliveryDays: 1.5 }, { supplierId: supplier2 }]) {
        expect((await owner.post(url, { ...item, ...invalid })).status).toBe(422);
      }
      expect((await owner.post(url, { ...item, materialCode: "unknown" })).status).toBe(404);
    });
  });

  describe("POST /supplier-offers (SUP-003)", () => {
    it("creates a Submitted offer with its lines, for the session supplier", async () => {
      const sup2 = await as("supplier2@wasla.test");
      const res = await sup2.post("/api/v1/supplier-offers", offerBody({ supplierId: supplier2 }));
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      expect(res.body).toMatchObject({ status: "Submitted", validityDays: 14, supplierId: supplier2, companyMaterialRequestId: ids.cmr, totalValue: 2496.38 });
      expect(res.body.items).toEqual([line("CM-042", 20, 12), line("ST-016", 5.5, 410.25)]);
      expect(new Date(res.body.submissionDate).getTime()).toBeGreaterThan(Date.now() - 60_000);
      const stored = await db.select().from(offerContainsMaterial).where(eq(offerContainsMaterial.Supplier_offer_id, res.body.id));
      expect(stored).toHaveLength(2);
    });

    it("is for Suppliers only, and never for someone else's account", async () => {
      for (const email of ["admin@wasla.test", "material@wasla.test", "client@wasla.test", "eng@wasla.test"]) {
        expect((await (await as(email)).post("/api/v1/supplier-offers", offerBody())).status, email).toBe(403);
      }
      const sup2 = await as("supplier2@wasla.test");
      expect((await sup2.post("/api/v1/supplier-offers", offerBody({ supplierId: ids.supplier }))).status).toBe(422);
      expect(await db.select().from(supplierOffer)).toHaveLength(1);
    });

    it("keeps one Submitted offer per supplier per request, but allows a new one after a withdrawal", async () => {
      const sup = await as("supplier@wasla.test");
      const again = await sup.post("/api/v1/supplier-offers", offerBody());
      expect(again.status).toBe(409);
      expect(again.body.code).toBe("OFFER_ALREADY_SUBMITTED");
      expect((await sup.post(`/api/v1/supplier-offers/${ids.offer}/withdraw`)).status).toBe(200);
      expect((await sup.post("/api/v1/supplier-offers", offerBody())).status).toBe(201);
    });

    it("refuses materials the request does not ask for, unknown requests, and requests that are not Open or have closed", async () => {
      const sup2 = await as("supplier2@wasla.test");
      const wrongMaterial = await sup2.post("/api/v1/supplier-offers", offerBody({ items: [line("ST-016", 1, 1), line("XX-999", 1, 1)] }));
      expect(wrongMaterial.status).toBe(422);
      expect(wrongMaterial.body.errors["items.1.materialCode"]).toBeDefined();
      expect((await sup2.post("/api/v1/supplier-offers", offerBody({ companyMaterialRequestId: 9999 }))).body.code).toBe("REQUEST_NOT_FOUND");

      await db.update(companyMaterialRequest).set({ CMRclosing_date: ago(1) }).where(eq(companyMaterialRequest.CMR_ID, ids.cmr));
      expect((await sup2.post("/api/v1/supplier-offers", offerBody())).body.code).toBe("REQUEST_CLOSED");
      await db.update(companyMaterialRequest).set({ CMRclosing_date: null, CMR_status: "Awarded" }).where(eq(companyMaterialRequest.CMR_ID, ids.cmr));
      expect((await sup2.post("/api/v1/supplier-offers", offerBody())).body.code).toBe("REQUEST_NOT_OPEN");
      expect(await db.select().from(supplierOffer)).toHaveLength(1);
    });

    it("refuses bad bodies", async () => {
      const sup2 = await as("supplier2@wasla.test");
      for (const body of [
        offerBody({ items: [] }),
        offerBody({ validityDays: -1 }),
        offerBody({ items: [line("ST-016", 0, 1)] }),
        offerBody({ items: [line("ST-016", 1, -1)] }),
        offerBody({ items: [line("ST-016", 1, 1), line("ST-016", 2, 2)] }),
        offerBody({ status: "Accepted" }),
      ]) {
        expect((await sup2.post("/api/v1/supplier-offers", body)).status, JSON.stringify(body)).toBe(422);
      }
    });
  });

  describe("PATCH /supplier-offers/:soId (SUP-005)", () => {
    it("replaces the lines and the validity of the supplier's own Submitted offer, keeping the submission date", async () => {
      const [before] = await db.select().from(supplierOffer).where(eq(supplierOffer.SO_ID, ids.offer));
      const res = await (await as("supplier@wasla.test")).patch(`/api/v1/supplier-offers/${ids.offer}`, { validityDays: 30, items: [line("ST-016", 2, 390)] });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body).toMatchObject({ validityDays: 30, status: "Submitted", totalValue: 780 });
      expect(res.body.items).toEqual([line("ST-016", 2, 390)]);
      expect(res.body.submissionDate).toBe(before!.SOsubmission_date.toISOString());
      const onlyValidity = await (await as("supplier@wasla.test")).patch(`/api/v1/supplier-offers/${ids.offer}`, { validityDays: 5 });
      expect(onlyValidity.body.items).toEqual([line("ST-016", 2, 390)]);
    });

    it("answers 404 for someone else's offer, 403 for other roles, 422 for bad bodies", async () => {
      expect((await (await as("supplier2@wasla.test")).patch(`/api/v1/supplier-offers/${ids.offer}`, { validityDays: 3 })).status).toBe(404);
      expect((await (await as("material@wasla.test")).patch(`/api/v1/supplier-offers/${ids.offer}`, { validityDays: 3 })).status).toBe(403);
      const sup = await as("supplier@wasla.test");
      expect((await sup.patch(`/api/v1/supplier-offers/${ids.offer}`, {})).status).toBe(422);
      expect((await sup.patch(`/api/v1/supplier-offers/${ids.offer}`, { items: [line("XX-999", 1, 1)] })).status).toBe(422);
      expect((await sup.patch("/api/v1/supplier-offers/9999", { validityDays: 3 })).status).toBe(404);
    });

    it("refuses once the request has closed or the offer is no longer Submitted", async () => {
      const sup = await as("supplier@wasla.test");
      await db.update(companyMaterialRequest).set({ CMRclosing_date: ago(1) }).where(eq(companyMaterialRequest.CMR_ID, ids.cmr));
      expect((await sup.patch(`/api/v1/supplier-offers/${ids.offer}`, { validityDays: 3 })).body.code).toBe("REQUEST_CLOSED");
      await db.update(companyMaterialRequest).set({ CMRclosing_date: null }).where(eq(companyMaterialRequest.CMR_ID, ids.cmr));
      await accept();
      expect((await sup.patch(`/api/v1/supplier-offers/${ids.offer}`, { validityDays: 3 })).body.code).toBe("OFFER_NOT_SUBMITTED");
    });
  });

  describe("POST /supplier-offers/:soId/withdraw", () => {
    it.each([
      ["Open", ago(1), "REQUEST_CLOSED"],
      ["Closed", ago(-1), "REQUEST_NOT_OPEN"],
    ])("keeps the submitted offer on a %s request closing on %s", async (status, closingDate, code) => {
      await db.update(companyMaterialRequest).set({ CMR_status: status, CMRclosing_date: closingDate }).where(eq(companyMaterialRequest.CMR_ID, ids.cmr));
      const res = await (await as("supplier@wasla.test")).post(`/api/v1/supplier-offers/${ids.offer}/withdraw`);
      expect([res.status, res.body.code]).toEqual([409, code]);
      const [row] = await db.select().from(supplierOffer).where(eq(supplierOffer.SO_ID, ids.offer));
      expect(row!.SOstatus).toBe("Submitted");
    });

    it("allows withdrawal on the last open day, once", async () => {
      await db.update(companyMaterialRequest).set({ CMRclosing_date: ago(0) }).where(eq(companyMaterialRequest.CMR_ID, ids.cmr));
      const res = await (await as("supplier@wasla.test")).post(`/api/v1/supplier-offers/${ids.offer}/withdraw`);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.status).toBe("Withdrawn");
      const again = await (await as("supplier@wasla.test")).post(`/api/v1/supplier-offers/${ids.offer}/withdraw`);
      expect(again.status).toBe(409);
      expect(again.body.code).toBe("OFFER_NOT_SUBMITTED");
    });

    it("answers 404 for someone else's offer, 403 for other roles, and 409 once accepted", async () => {
      expect((await (await as("supplier2@wasla.test")).post(`/api/v1/supplier-offers/${ids.offer}/withdraw`)).status).toBe(404);
      expect((await (await as("material@wasla.test")).post(`/api/v1/supplier-offers/${ids.offer}/withdraw`)).status).toBe(403);
      await accept();
      expect((await (await as("supplier@wasla.test")).post(`/api/v1/supplier-offers/${ids.offer}/withdraw`)).status).toBe(409);
      const [row] = await db.select().from(supplierOffer).where(eq(supplierOffer.SO_ID, ids.offer));
      expect(row!.SOstatus).toBe("Accepted");
    });
  });

  describe("PATCH /supplier-offers/:soId/order-status", () => {
    const step = (who: Awaited<ReturnType<typeof as>>, status: string, deliveryNotes?: string) =>
      who.patch(`/api/v1/supplier-offers/${ids.offer}/order-status`, { status, ...(deliveryNotes ? { deliveryNotes } : {}) });

    it("walks Accepted -> Confirmed -> Shipped -> Delivered and tells the Super and Material administrators", async () => {
      await accept();
      const sup = await as("supplier@wasla.test");
      const confirmed = await step(sup, "Confirmed");
      expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200);
      expect(confirmed.body.status).toBe("Confirmed");
      const shipped = await step(sup, "Shipped", "Truck arrives 2026-03-05, carrier DHL #123");
      expect(shipped.body.status).toBe("Shipped");
      expect((await step(sup, "Delivered")).body.status).toBe("Delivered");

      const sent = await db.select().from(message).where(eq(message.Sender_ID, ids.supplier));
      expect(sent).toHaveLength(6); // 3 steps x (Super Admin + Material Admin); the General Admin is not told
      expect(new Set(sent.map((m) => m.Recipient_ID))).toEqual(new Set([ids.admin, ids.materialAdmin]));
      const shippedMessage = sent.find((m) => m.Msubject === `Order SO-${ids.offer} — Shipped`);
      expect(shippedMessage?.Mbody).toContain("carrier DHL #123");
    });

    it("adds a delivered order's lines to the receiving warehouse of its request, and only on delivery", async () => {
      const [request] = await db.select().from(companyMaterialRequest).where(eq(companyMaterialRequest.CMR_ID, ids.cmr));
      const stockOf = async (code: string) => {
        const rows = await db.select().from(warehouseMaterial).where(eq(warehouseMaterial.Warehouse_id, request!.Warehouse_id));
        return Number(rows.find((r) => r.Material_code === code)?.Available_Quantity ?? 0);
      };
      const before = { steel: await stockOf("ST-016"), cement: await stockOf("CM-042") };
      await accept();
      const sup = await as("supplier@wasla.test");
      await step(sup, "Confirmed");
      await step(sup, "Shipped");
      expect({ steel: await stockOf("ST-016"), cement: await stockOf("CM-042") }).toEqual(before);
      expect((await step(sup, "Delivered")).status).toBe(200);
      expect(await stockOf("ST-016")).toBe(before.steel + 10);
      expect(await stockOf("CM-042")).toBe(before.cement + 100);
    });

    it("refuses any other jump with 409 ORDER_STATUS_CONFLICT, and an offer that is not an order yet", async () => {
      const sup = await as("supplier@wasla.test");
      expect((await step(sup, "Confirmed")).body.code).toBe("ORDER_STATUS_CONFLICT"); // still Submitted
      await accept();
      for (const status of ["Shipped", "Delivered"]) expect((await step(sup, status)).body.code, status).toBe("ORDER_STATUS_CONFLICT");
      expect((await step(sup, "Confirmed")).status).toBe(200);
      expect((await step(sup, "Confirmed")).body.code).toBe("ORDER_STATUS_CONFLICT");
      expect((await step(sup, "Delivered")).body.code).toBe("ORDER_STATUS_CONFLICT");
      expect((await sup.patch(`/api/v1/supplier-offers/${ids.offer}/order-status`, { status: "Accepted" })).status).toBe(422);
      expect((await sup.patch(`/api/v1/supplier-offers/${ids.offer}/order-status`, { status: "Shipped", deliveryNotes: "x".repeat(2001) })).status).toBe(422);
    });

    it("is the owner supplier's alone", async () => {
      await accept();
      expect((await step(await as("supplier2@wasla.test"), "Confirmed")).status).toBe(404);
      expect((await step(await as("material@wasla.test"), "Confirmed")).status).toBe(403);
      expect((await step(await as("admin@wasla.test"), "Confirmed")).status).toBe(403);
      const [row] = await db.select().from(supplierOffer).where(eq(supplierOffer.SO_ID, ids.offer));
      expect(row!.SOstatus).toBe("Accepted");
    });

    it("refuses notes nobody can receive, but lets a plain step through", async () => {
      await accept();
      await db.update(userAccount).set({ Uacc_status: "Inactive" }).where(eq(userAccount.User_ID, ids.admin));
      await db.update(userAccount).set({ Uacc_status: "Inactive" }).where(eq(userAccount.User_ID, ids.materialAdmin));
      const sup = await as("supplier@wasla.test");
      const withNotes = await step(sup, "Confirmed", "Will ship Monday");
      expect(withNotes.status).toBe(409);
      expect(withNotes.body.code).toBe("NO_ADMIN_AVAILABLE");
      expect((await step(sup, "Confirmed")).status).toBe(200);
    });
  });

  describe("an awarded offer is the order for the rest of the system", () => {
    const payment = (extra: object = {}) => ({ payRef: "PAY-ORD-1", amount: 500, date: "2026-01-30", supplierOfferId: ids.offer, ...extra });

    it("lets the Material Admin record a payment for an Accepted, Confirmed, Shipped or Delivered offer but not a Submitted one", async () => {
      const mat = await as("material@wasla.test");
      expect((await mat.post("/api/v1/payments", payment())).body.code).toBe("OFFER_NOT_ACCEPTED");
      await accept();
      const sup = await as("supplier@wasla.test");
      let n = 0;
      for (const status of [null, "Confirmed", "Shipped", "Delivered"]) {
        if (status) await sup.patch(`/api/v1/supplier-offers/${ids.offer}/order-status`, { status });
        const res = await mat.post("/api/v1/payments", payment({ payRef: `PAY-ORD-${++n}` }));
        expect(res.status, `${status}: ${JSON.stringify(res.body)}`).toBe(201);
        expect(res.body.adminName).toBe("material");
      }
      for (const status of ["Rejected", "Withdrawn"]) {
        await db.update(supplierOffer).set({ SOstatus: status }).where(eq(supplierOffer.SO_ID, ids.offer));
        expect((await mat.post("/api/v1/payments", payment({ payRef: `PAY-X-${status}` }))).body.code, status).toBe("OFFER_NOT_ACCEPTED");
      }
    });

    it("shows a supplier only the payments on their own offers, with the recording administrator's name", async () => {
      const mine = await (await as("supplier@wasla.test")).get("/api/v1/payments");
      expect(mine.status).toBe(200);
      expect(mine.body.items.map((p: { payRef: string }) => p.payRef).sort()).toEqual(["PAY-1", "PAY-2"]);
      expect(mine.body.items.every((p: { adminName: string }) => p.adminName === "admin")).toBe(true);
      expect((await (await as("supplier2@wasla.test")).get("/api/v1/payments")).body.items).toEqual([]);
      expect((await (await as("supplier@wasla.test")).patch("/api/v1/payments/PAY-1/verify", { status: "Verified" })).status).toBe(200);
      expect((await (await as("supplier2@wasla.test")).patch("/api/v1/payments/PAY-2/verify", { status: "Verified" })).status).toBe(404);
    });

    it("lists offers and requests per supplier", async () => {
      const sup2 = await as("supplier2@wasla.test");
      const created = await sup2.post("/api/v1/supplier-offers", offerBody());
      expect(created.status).toBe(201);
      const mine = await sup2.get("/api/v1/supplier-offers");
      expect(mine.body.items.map((o: { id: number }) => o.id)).toEqual([created.body.id]);
      expect(mine.body.items[0].totalValue).toBeCloseTo(2496.38, 2);
      const all = await (await as("material@wasla.test")).get("/api/v1/supplier-offers");
      expect(all.body.total).toBe(2);

      // supplier2 sees the Open request; once it is awarded they see it only if they bid on it.
      expect((await sup2.get("/api/v1/company-material-requests")).body.items).toHaveLength(1);
      expect((await sup2.get("/api/v1/company-material-requests")).body.items[0]).toMatchObject({ id: ids.cmr, status: "Open", warehouseId: ids.warehouse });
      expect((await sup2.get("/api/v1/company-material-requests")).body.items[0].items).toEqual([
        { materialCode: "CM-042", targetUnitPrice: 12 },
        { materialCode: "ST-016", targetUnitPrice: 415.25 },
      ]);
      await accept();
      const supItems = (await (await as("supplier@wasla.test")).get("/api/v1/company-material-requests")).body.items;
      expect(supItems).toHaveLength(1);
      expect(supItems[0].status).toBe("Awarded");
    });
  });

  describe("messages, complaints and profile", () => {
    it("lets a supplier message administrators only", async () => {
      const sup = await as("supplier@wasla.test");
      const contacts = await sup.get("/api/v1/messages/contacts");
      expect(contacts.body.items.map((c: { userId: number }) => c.userId).sort()).toEqual([ids.admin, ids.finance, ids.materialAdmin].sort());
      expect(contacts.body.items.every((c: { role: string }) => c.role === "Administrator")).toBe(true);
      expect((await sup.post("/api/v1/messages", { recipientId: ids.materialAdmin, subject: "Delivery", body: "Question" })).status).toBe(201);
      for (const recipientId of [ids.client, ids.engineer, supplier2]) {
        const res = await sup.post("/api/v1/messages", { recipientId, subject: "Hi", body: "b" });
        expect(res.status, String(recipientId)).toBe(403);
        expect(res.body.code).toBe("RECIPIENT_NOT_ALLOWED");
      }
    });

    it("lets a supplier file a complaint, owned by them and Open", async () => {
      const res = await (await as("supplier@wasla.test")).post("/api/v1/complaints", { subject: "About order SO-1: late payment", body: "Overdue." });
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      expect(res.body).toMatchObject({ compUserId: ids.supplier, status: "Open" });
      expect((await db.select().from(complaint).where(eq(complaint.Comp_User_ID, ids.supplier))).length).toBeGreaterThan(1);
    });

    it("lets a supplier change their address and tax registration number, and nobody else's", async () => {
      const sup = await as("supplier@wasla.test");
      const res = await sup.patch("/api/v1/auth/me/profile", { address: "9 Nile St", taxRegNo: "TAX-99" });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.supplier).toMatchObject({ address: "9 Nile St", taxRegNo: "TAX-99" });
      const [row] = await db.select().from(supplier).where(eq(supplier.User_ID, supplier2));
      expect(row).toMatchObject({ Saddress: "Suez", Stax_reg_no: "TAX-2" });
      expect((await sup.patch("/api/v1/auth/me/profile", { taxRegNo: " " })).status).toBe(422);
      expect((await (await as("client@wasla.test")).patch("/api/v1/auth/me/profile", { taxRegNo: "TAX-1" })).status).toBe(422);
      expect((await (await as("eng@wasla.test")).patch("/api/v1/auth/me/profile", { address: "Cairo" })).status).toBe(422);
    });
  });
});
