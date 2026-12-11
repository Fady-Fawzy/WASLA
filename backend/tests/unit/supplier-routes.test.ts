// Route-level tests for the Supplier portal endpoints: who may call each one (role and admin type,
// fail closed) and which bodies are refused, before any database is touched. The session middleware
// is replaced by a header-driven stand-in and every repository call is a spy, so these tests prove
// the wiring (guards, validation, what reaches the repository), not SQL; the transactional rules are
// covered by tests/integration/supplier-portal.test.ts (needs PostgreSQL).
import type { NextFunction, Request, Response } from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import type { Database } from "../../src/config/database.js";
import { parseEnv } from "../../src/config/env.js";
import { createLogger } from "../../src/config/logger.js";
import type { AuthState } from "../../src/middleware/authenticate.js";
import { UnauthorizedError } from "../../src/shared/errors/app-error.js";

vi.mock("../../src/middleware/authenticate.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/middleware/authenticate.js")>();
  return {
    ...actual,
    // The real requireRole / requireAdminType run; only the session lookup is replaced.
    requireAuth: () => (req: Request, res: Response, next: NextFunction) => {
      const raw = req.header("x-test-auth");
      if (!raw) {
        next(new UnauthorizedError("Sign in to continue.", "UNAUTHENTICATED"));
        return;
      }
      res.locals.auth = JSON.parse(raw);
      next();
    },
  };
});

vi.mock("../../src/modules/supplier-offers/supplier-offers.repository.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/modules/supplier-offers/supplier-offers.repository.js")>()),
  listSupplierOffers: vi.fn(),
  createSupplierOffer: vi.fn(),
  updateSupplierOffer: vi.fn(),
  withdrawSupplierOffer: vi.fn(),
  updateOrderStatus: vi.fn(),
  decideSupplierOffer: vi.fn(),
}));
vi.mock("../../src/modules/complaints/complaints.repository.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/modules/complaints/complaints.repository.js")>()),
  createComplaint: vi.fn(),
}));
vi.mock("../../src/modules/users/account-repository.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/modules/users/account-repository.js")>();
  return { ...actual, updateOwnProfile: vi.fn(actual.updateOwnProfile) };
});

const offers = await import("../../src/modules/supplier-offers/supplier-offers.repository.js");
const complaints = await import("../../src/modules/complaints/complaints.repository.js");
const accounts = await import("../../src/modules/users/account-repository.js");

const ORIGIN = "http://localhost:5173";
const db = { sentinel: true } as unknown as Database;
const app = createApp({
  env: parseEnv({ NODE_ENV: "test", LOG_LEVEL: "silent", ALLOWED_ORIGINS: ORIGIN }),
  logger: createLogger("silent"),
  getDb: () => db,
});

type Who = "supplier" | "engineer" | "worker" | "client" | "superAdmin" | "generalAdmin" | "materialAdmin";
const ROLE_OF: Record<Who, [string, string | null]> = {
  supplier: ["Supplier", null],
  engineer: ["Engineer", null],
  worker: ["Worker", null],
  client: ["Client", null],
  superAdmin: ["Administrator", "Super Admin"],
  generalAdmin: ["Administrator", "General Admin"],
  materialAdmin: ["Administrator", "Material Admin"],
};
const NOT_SUPPLIERS = ["engineer", "worker", "client", "superAdmin", "generalAdmin", "materialAdmin"] as const;

/** The signed-in user the stand-in session middleware puts in res.locals.auth. */
function session(who: Who, userId = 7): AuthState {
  const [role, title] = ROLE_OF[who];
  return {
    userId,
    role,
    sessionId: "test-session",
    account: { userId, name: "Test User", administrator: title ? { title, department: "Ops", salary: 1 } : null },
  } as unknown as AuthState;
}

function call(method: "get" | "post" | "patch", path: string, who?: Who, body?: object) {
  const req = request(app)[method](path).set("Origin", ORIGIN);
  if (who) req.set("x-test-auth", JSON.stringify(session(who)));
  return body === undefined ? req : req.send(body);
}

beforeEach(() => {
  vi.mocked(offers.createSupplierOffer).mockResolvedValue({ id: 1 } as never);
  vi.mocked(offers.updateSupplierOffer).mockResolvedValue({ id: 1 } as never);
  vi.mocked(offers.withdrawSupplierOffer).mockResolvedValue({ id: 1 } as never);
  vi.mocked(offers.updateOrderStatus).mockResolvedValue({ id: 1 } as never);
  vi.mocked(offers.listSupplierOffers).mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 100 });
  vi.mocked(complaints.createComplaint).mockResolvedValue({ id: 1 } as never);
});

const line = { materialCode: "ST-016", qty: 12.5, unitPrice: 410.25 };
const validOffer = { companyMaterialRequestId: 3, validityDays: 14, items: [line, { materialCode: "CM-042", qty: 100, unitPrice: 0 }] };

describe("POST /api/v1/supplier-offers (SUP-003)", () => {
  it("is for Suppliers only", async () => {
    expect((await call("post", "/api/v1/supplier-offers", undefined, validOffer)).status).toBe(401);
    for (const who of NOT_SUPPLIERS) {
      expect((await call("post", "/api/v1/supplier-offers", who, validOffer)).status, who).toBe(403);
    }
    expect(offers.createSupplierOffer).not.toHaveBeenCalled();
  });

  it("hands the session supplier and the cleaned body to the repository, answering 201", async () => {
    const res = await call("post", "/api/v1/supplier-offers", "supplier", validOffer);
    expect(res.status).toBe(201);
    expect(offers.createSupplierOffer).toHaveBeenCalledWith(db, 7, validOffer);
  });

  it("accepts the shape the frontend validator sends, with its own supplierId", async () => {
    expect((await call("post", "/api/v1/supplier-offers", "supplier", { ...validOffer, supplierId: 7 })).status).toBe(201);
    expect(offers.createSupplierOffer).toHaveBeenLastCalledWith(db, 7, validOffer);
  });

  it("refuses someone else's supplierId", async () => {
    const res = await call("post", "/api/v1/supplier-offers", "supplier", { ...validOffer, supplierId: 8 });
    expect(res.status).toBe(422);
    expect(res.body.errors.supplierId).toBeDefined();
    expect(offers.createSupplierOffer).not.toHaveBeenCalled();
  });

  it.each([
    ["no request", { companyMaterialRequestId: undefined }],
    ["a string request id", { companyMaterialRequestId: "abc" }],
    ["negative validity", { validityDays: -1 }],
    ["validity over a year", { validityDays: 366 }],
    ["fractional validity", { validityDays: 1.5 }],
    ["no lines", { items: [] }],
    ["more than 100 lines", { items: Array.from({ length: 101 }, (_, i) => ({ ...line, materialCode: `M-${i}` })) }],
    ["a repeated material", { items: [line, line] }],
    ["a zero quantity", { items: [{ ...line, qty: 0 }] }],
    ["a negative quantity", { items: [{ ...line, qty: -1 }] }],
    ["four quantity decimals", { items: [{ ...line, qty: 1.0001 }] }],
    ["a negative price", { items: [{ ...line, unitPrice: -0.01 }] }],
    ["three price decimals", { items: [{ ...line, unitPrice: 1.005 }] }],
    ["a string quantity", { items: [{ ...line, qty: "3" }] }],
    ["a blank material code", { items: [{ ...line, materialCode: " " }] }],
    ["an unknown line field", { items: [{ ...line, discount: 5 }] }],
    ["an unknown field", { status: "Accepted" }],
  ])("refuses %s with 422 and does not call the repository", async (_label, change) => {
    const res = await call("post", "/api/v1/supplier-offers", "supplier", { ...validOffer, ...change });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe("VALIDATION_ERROR");
    expect(offers.createSupplierOffer).not.toHaveBeenCalled();
  });

  it("allows a zero validity and a zero price", async () => {
    expect((await call("post", "/api/v1/supplier-offers", "supplier", { ...validOffer, validityDays: 0, items: [{ ...line, unitPrice: 0 }] })).status).toBe(201);
  });
});

describe("PATCH /api/v1/supplier-offers/:soId (SUP-005)", () => {
  it("is for Suppliers only", async () => {
    expect((await call("patch", "/api/v1/supplier-offers/5", undefined, { validityDays: 5 })).status).toBe(401);
    for (const who of NOT_SUPPLIERS) {
      expect((await call("patch", "/api/v1/supplier-offers/5", who, { validityDays: 5 })).status, who).toBe(403);
    }
    expect(offers.updateSupplierOffer).not.toHaveBeenCalled();
  });

  it("passes the validity and/or the replacement lines on", async () => {
    expect((await call("patch", "/api/v1/supplier-offers/5", "supplier", { validityDays: 5 })).status).toBe(200);
    expect(offers.updateSupplierOffer).toHaveBeenLastCalledWith(db, 7, 5, { validityDays: 5 });
    expect((await call("patch", "/api/v1/supplier-offers/5", "supplier", { items: [line] })).status).toBe(200);
    expect(offers.updateSupplierOffer).toHaveBeenLastCalledWith(db, 7, 5, { items: [line] });
  });

  it.each([
    ["/api/v1/supplier-offers/5", {}],
    ["/api/v1/supplier-offers/5", { items: [] }],
    ["/api/v1/supplier-offers/5", { validityDays: 400 }],
    ["/api/v1/supplier-offers/5", { status: "Accepted" }],
    ["/api/v1/supplier-offers/5", { companyMaterialRequestId: 9 }],
    ["/api/v1/supplier-offers/5", { items: [{ ...line, qty: 0 }] }],
    ["/api/v1/supplier-offers/0", { validityDays: 5 }],
    ["/api/v1/supplier-offers/abc", { validityDays: 5 }],
  ])("refuses PATCH %s %j with 422", async (path, body) => {
    expect((await call("patch", path, "supplier", body)).status).toBe(422);
    expect(offers.updateSupplierOffer).not.toHaveBeenCalled();
  });
});

describe("POST /api/v1/supplier-offers/:soId/withdraw", () => {
  it("is for Suppliers only", async () => {
    expect((await call("post", "/api/v1/supplier-offers/5/withdraw", undefined, {})).status).toBe(401);
    for (const who of NOT_SUPPLIERS) {
      expect((await call("post", "/api/v1/supplier-offers/5/withdraw", who, {})).status, who).toBe(403);
    }
    expect(offers.withdrawSupplierOffer).not.toHaveBeenCalled();
  });

  it("withdraws with or without a body, but refuses a body that tries to set anything", async () => {
    expect((await call("post", "/api/v1/supplier-offers/5/withdraw", "supplier", {})).status).toBe(200);
    expect(offers.withdrawSupplierOffer).toHaveBeenLastCalledWith(db, 7, 5);
    expect((await call("post", "/api/v1/supplier-offers/5/withdraw", "supplier")).status).toBe(200);
    expect((await call("post", "/api/v1/supplier-offers/5/withdraw", "supplier", { status: "Accepted" })).status).toBe(422);
    expect((await call("post", "/api/v1/supplier-offers/0/withdraw", "supplier", {})).status).toBe(422);
    expect(offers.withdrawSupplierOffer).toHaveBeenCalledTimes(2);
  });
});

describe("PATCH /api/v1/supplier-offers/:soId/order-status", () => {
  it("is for Suppliers only", async () => {
    expect((await call("patch", "/api/v1/supplier-offers/5/order-status", undefined, { status: "Confirmed" })).status).toBe(401);
    for (const who of NOT_SUPPLIERS) {
      expect((await call("patch", "/api/v1/supplier-offers/5/order-status", who, { status: "Confirmed" })).status, who).toBe(403);
    }
    expect(offers.updateOrderStatus).not.toHaveBeenCalled();
  });

  it("passes the status and trimmed delivery notes (blank becomes null) with the signed-in supplier", async () => {
    expect((await call("patch", "/api/v1/supplier-offers/5/order-status", "supplier", { status: "Shipped", deliveryNotes: " Arrives Friday, carrier DHL " })).status).toBe(200);
    expect(offers.updateOrderStatus).toHaveBeenLastCalledWith(db, expect.objectContaining({ userId: 7, role: "Supplier" }), 5, { status: "Shipped", deliveryNotes: "Arrives Friday, carrier DHL" });
    expect((await call("patch", "/api/v1/supplier-offers/5/order-status", "supplier", { status: "Confirmed", deliveryNotes: "  " })).status).toBe(200);
    expect(offers.updateOrderStatus).toHaveBeenLastCalledWith(db, expect.anything(), 5, { status: "Confirmed", deliveryNotes: null });
    expect((await call("patch", "/api/v1/supplier-offers/5/order-status", "supplier", { status: "Delivered" })).status).toBe(200);
    expect(offers.updateOrderStatus).toHaveBeenLastCalledWith(db, expect.anything(), 5, { status: "Delivered", deliveryNotes: null });
  });

  it.each([
    {},
    { status: "Accepted" },
    { status: "Submitted" },
    { status: "Rejected" },
    { status: "Withdrawn" },
    { status: "Shipped", deliveryNotes: "x".repeat(2001) },
    { status: "Shipped", deliveryNotes: 5 },
    { status: "Shipped", extra: true },
  ])("refuses %j with 422", async (body) => {
    expect((await call("patch", "/api/v1/supplier-offers/5/order-status", "supplier", body)).status).toBe(422);
    expect(offers.updateOrderStatus).not.toHaveBeenCalled();
  });
});

describe("existing supplier-offer routes keep their roles", () => {
  it("GET lists for Administrators and Suppliers only; a decision stays with the Material Admin", async () => {
    for (const who of ["engineer", "worker", "client"] as const) {
      expect((await call("get", "/api/v1/supplier-offers", who)).status, who).toBe(403);
    }
    expect((await call("get", "/api/v1/supplier-offers", "supplier")).status).toBe(200);
    expect((await call("post", "/api/v1/supplier-offers/5/decision", "supplier", { status: "Accepted" })).status).toBe(403);
    expect((await call("post", "/api/v1/supplier-offers/5/decision", "generalAdmin", { status: "Accepted" })).status).toBe(403);
    expect(offers.decideSupplierOffer).not.toHaveBeenCalled();
  });
});

describe("complaints and profile for Suppliers", () => {
  it("lets a Supplier file a complaint about an order", async () => {
    const res = await call("post", "/api/v1/complaints", "supplier", { subject: "About order SO-12: late payment", body: "Payment PAY-9 is overdue." });
    expect(res.status).toBe(201);
    expect(complaints.createComplaint).toHaveBeenCalledWith(db, { compUserId: 7, subject: "About order SO-12: late payment", body: "Payment PAY-9 is overdue." });
  });

  it("lets a Supplier change their address and tax registration number", async () => {
    vi.mocked(accounts.updateOwnProfile).mockResolvedValue({ userId: 7 } as never);
    expect((await call("patch", "/api/v1/auth/me/profile", "supplier", { address: " 5 Nile St ", taxRegNo: " TAX-9 ", phone: "0100" })).status).toBe(200);
    expect(accounts.updateOwnProfile).toHaveBeenLastCalledWith(db, 7, "Supplier", { address: "5 Nile St", taxRegNo: "TAX-9", phone: "0100" });
  });

  it("refuses a blank or oversized tax number, and company fields for other roles, before the database", async () => {
    const real = (await vi.importActual<typeof import("../../src/modules/users/account-repository.js")>("../../src/modules/users/account-repository.js")).updateOwnProfile;
    vi.mocked(accounts.updateOwnProfile).mockImplementation(real);
    expect((await call("patch", "/api/v1/auth/me/profile", "supplier", { taxRegNo: "  " })).status).toBe(422);
    expect((await call("patch", "/api/v1/auth/me/profile", "supplier", { taxRegNo: "x".repeat(51) })).status).toBe(422);
    const clientTax = await call("patch", "/api/v1/auth/me/profile", "client", { taxRegNo: "TAX-1" });
    expect(clientTax.status).toBe(422);
    expect(clientTax.body.errors.taxRegNo).toBeDefined();
    expect((await call("patch", "/api/v1/auth/me/profile", "engineer", { address: "Cairo" })).status).toBe(422);
    expect((await call("patch", "/api/v1/auth/me/profile", "worker", { address: "Cairo" })).status).toBe(422);
  });
});
