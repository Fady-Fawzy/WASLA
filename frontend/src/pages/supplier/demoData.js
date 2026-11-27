// This file seeds schema-aligned development preview records for the Supplier portal.
import { day, warehouse } from "../admin/demoData.js";

function initialsOf(name) {
  return String(name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}

export const supplierAccounts = [
  {
    userId: 8,
    id: 8,
    displayRef: "SUP-08",
    role: "Supplier",
    name: "Atlas Steel",
    email: "sales@atlas.example",
    phone: "+201003330008",
    accStatus: "Active",
    createdAt: day(-140),
    taxRegNo: "TAX-204-881-01",
    rating: 4.8,
    address: "Industrial Zone 3, Helwan, Cairo",
    initials: initialsOf("Atlas Steel"),
  },
  {
    userId: 9,
    id: 9,
    displayRef: "SUP-09",
    role: "Supplier",
    name: "Nile Metals",
    email: "bids@nile.example",
    phone: "+201003330009",
    accStatus: "Active",
    createdAt: day(-130),
    taxRegNo: "TAX-309-112-04",
    rating: 4.5,
    address: "KM 28 Cairo-Alexandria Desert Rd",
    initials: initialsOf("Nile Metals"),
  },
];

export const pendingSupplierAccount = {
  userId: 10,
  id: 10,
  displayRef: "SUP-10",
  role: "Supplier",
  name: "Cairo Stoneworks",
  email: "office@stoneworks.example",
  phone: "+201003330010",
  accStatus: "Pending",
  createdAt: day(-3),
  taxRegNo: "TAX-415-770-09",
  rating: null,
  address: "Shaq El-Thoaban, Tora, Cairo",
  initials: initialsOf("Cairo Stoneworks"),
};

export const warehouses = [
  {
    id: 1,
    displayRef: "WAR-01",
    name: warehouse,
    address: "Logistics Park Gate 2, East Cairo",
    capacity: 5000,
    phone: "+20227001100",
  },
];

export const materialsCatalog = [
  { code: "ST-016", name: "Reinforcing steel · 16 mm", unitOfMeasure: "t" },
  { code: "CM-042", name: "Portland cement", unitOfMeasure: "bags" },
];

export const adminContacts = [
  { userId: 1, displayRef: "ADM-01", name: "Nour Hassan", role: "Administrator", title: "CEO / Super Admin" },
  { userId: 2, displayRef: "ADM-02", name: "Dina Amin", role: "Administrator", title: "Finance administrator" },
];

export function createSupplierDemo() {
  // CompanyRequestContainsMaterial carries Target_unit_price ONLY (never requested Qty).
  const companyRequests = [
    {
      id: 36,
      displayRef: "CMR-36",
      issueDate: day(-3),
      closingDate: day(10),
      status: "Open",
      adminId: 1,
      warehouseId: 1,
      items: [{ materialCode: "ST-016", targetUnitPrice: 41500 }],
    },
    {
      id: 37,
      displayRef: "CMR-37",
      issueDate: day(-1),
      closingDate: day(14),
      status: "Open",
      adminId: 1,
      warehouseId: 1,
      items: [
        { materialCode: "ST-016", targetUnitPrice: 41500 },
        { materialCode: "CM-042", targetUnitPrice: 245 },
      ],
    },
  ];

  // OfferContainsMaterial holds Qty > 0 and Unit_Price >= 0 per SupplierOffer.
  const supplierOffers = [
    {
      id: 41,
      displayRef: "SO-41",
      submissionDate: day(-2) + "T10:00:00Z",
      status: "Submitted",
      validityDays: 7,
      supplierId: 8,
      companyMaterialRequestId: 36,
      items: [{ materialCode: "ST-016", qty: 20, unitPrice: 42000 }],
    },
    {
      id: 42,
      displayRef: "SO-42",
      submissionDate: day(-1) + "T10:00:00Z",
      status: "Accepted",
      validityDays: 10,
      supplierId: 9,
      companyMaterialRequestId: 36,
      items: [{ materialCode: "ST-016", qty: 20, unitPrice: 41100 }],
    },
  ];

  // Payment ties exclusively to SupplierOffer + Admin (+ optional PaymentProject).
  const payments = [
    {
      payRef: "PAY-SUP-084",
      amount: 822000,
      date: day(-1) + "T10:00:00Z",
      status: "Pending",
      validationLink: "https://files.wasla.example/receipts/PAY-SUP-084.pdf",
      supplierOfferId: 42,
      adminId: 2,
      verificationDate: null,
      projectId: 101,
    },
    {
      payRef: "PAY-SUP-073",
      amount: 310000,
      date: day(-15) + "T10:00:00Z",
      status: "Verified",
      validationLink: "https://files.wasla.example/receipts/PAY-SUP-073.pdf",
      supplierOfferId: 41,
      adminId: 2,
      verificationDate: day(-14) + "T10:00:00Z",
      projectId: null,
    },
  ];

  const messages = [
    {
      id: 1,
      subject: "Company Request CMR-36 — Delivery schedule",
      body: "Please confirm lead time to Central warehouse upon offer acceptance.",
      sentTime: day(-2) + "T11:30:00Z",
      senderId: 1,
      recipientId: 8,
    },
    {
      id: 2,
      subject: "Company Request CMR-36 — Steel offer",
      body: "Offer SO-42 is under finance verification.",
      sentTime: day(-1) + "T16:00:00Z",
      senderId: 2,
      recipientId: 9,
    },
  ];

  const complaints = [
    {
      id: 4,
      displayRef: "CMP-04",
      subject: "Quotation tax invoice formatting",
      body: "Tax registration display verified with finance.",
      sentDate: day(-10) + "T12:00:00Z",
      status: "Resolved",
      compUserId: 9,
    },
  ];

  return {
    companyRequests,
    supplierOffers,
    payments,
    messages,
    complaints,
  };
}
