// This file holds schema-aligned sample records shared across the admin workspace and cross-role seeds.
import { localIsoDate } from "../../utils/dateFormat.js";

export function day(offset = 0) {
  return localIsoDate(offset);
}

export const clients = [
  {
    userId: 5,
    id: "CL-05",
    name: "Northline Developments",
    email: "projects@northline.example",
    phone: "+201002220005",
    address: "Plot 14, East Cairo Business Park, Cairo",
    accStatus: "Active",
  },
  {
    userId: 6,
    id: "CL-06",
    name: "Delta Industrial",
    email: "ops@delta-ind.example",
    phone: "+201002220006",
    address: "Zone B4, 10th of Ramadan Industrial City",
    accStatus: "Active",
  },
  {
    userId: 7,
    id: "CL-07",
    name: "Rana Adel",
    email: "rana.adel@example.com",
    phone: "+201002220007",
    address: "22 El-Nasr St, Maadi, Cairo",
    accStatus: "Active",
  },
];

export const staff = [
  {
    userId: 3,
    id: "ENG-03",
    name: "Omar Sami",
    role: "Engineer",
    email: "omar.sami@wasla.example",
    phone: "+201001110003",
    specialty: "Structural",
    years: 9,
    salary: 32000,
    accStatus: "Active",
  },
  {
    userId: 4,
    id: "ENG-04",
    name: "Lina Ali",
    role: "Engineer",
    email: "lina.ali@wasla.example",
    phone: "+201001110004",
    specialty: "Architecture",
    years: 6,
    salary: 26000,
    accStatus: "Active",
  },
  {
    userId: 11,
    id: "WRK-11",
    name: "Tarek Zaki",
    role: "Worker",
    email: "tarek.zaki@wasla.example",
    phone: "+201004440011",
    specialty: "Formwork, Reinforcement ties",
    salary: 9500,
    available: false,
    taskId: "PT-101",
    assignmentDate: day(-10),
    accStatus: "Active",
  },
  {
    userId: 12,
    id: "WRK-12",
    name: "Mona Galal",
    role: "Worker",
    email: "mona.galal@wasla.example",
    phone: "+201004440012",
    specialty: "Architectural finishes, Plastering",
    salary: 9200,
    available: false,
    taskId: "PT-103",
    assignmentDate: day(-5),
    accStatus: "Active",
  },
  {
    userId: 13,
    id: "WRK-13",
    name: "Karim Nabil",
    role: "Worker",
    email: "karim.nabil@wasla.example",
    phone: "+201004440013",
    specialty: "Masonry, Tiling",
    salary: 8800,
    available: true,
    taskId: null,
    assignmentDate: null,
    accStatus: "Active",
  },
];

export const materials = [
  { code: "ST-016", name: "Reinforcing steel · 16 mm", unit: "t" },
  { code: "CM-042", name: "Portland cement", unit: "bags" },
];

export const warehouse = "Central warehouse";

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

export const suppliers = [
  {
    userId: 8,
    id: "SUP-08",
    name: "Atlas Steel",
    email: "sales@atlas.example",
    phone: "+201003330008",
    taxRegNo: "TAX-204-881-01",
    rating: 4.8,
    address: "Industrial Zone 3, Helwan, Cairo",
    accStatus: "Active",
  },
  {
    userId: 9,
    id: "SUP-09",
    name: "Nile Metals",
    email: "bids@nile.example",
    phone: "+201003330009",
    taxRegNo: "TAX-309-112-04",
    rating: 4.5,
    address: "KM 28 Cairo-Alexandria Desert Rd",
    accStatus: "Active",
  },
  {
    userId: 10,
    id: "SUP-10",
    name: "Cairo Stoneworks",
    email: "office@stoneworks.example",
    phone: "+201003330010",
    taxRegNo: "TAX-415-770-09",
    rating: null,
    address: "Shaq El-Thoaban, Tora, Cairo",
    accStatus: "Pending",
  },
];

const projectRows = [
  ["PR-101", 101, "East Cairo Residences", 0, "In progress", 64, 0, "East Cairo, Plot 14", 45, 1850000, -50, 1],
  ["PR-102", 102, "Delta Logistics Hub", 1, "In progress", 38, 1, "10th of Ramadan, Zone B4", 60, 1240000, -35, 2],
  ["PR-103", 103, "Palm Court Villa", 2, "On hold", 81, 0, "Sheikh Zayed, District 4", 22, 690000, -60, 3],
  ["PR-104", 104, "Northline Site Office", 0, "Completed", 100, 1, "East Cairo, Gate 2", -10, 310000, -80, 4],
];

export const projects = projectRows.map(
  ([id, numericId, name, clientIdx, status, completion, engIdx, location, endOffset, budget, startOffset, cqId]) => ({
    id,
    numericId,
    name,
    client: clients[clientIdx].name,
    status,
    completion,
    engineer: staff[engIdx].name,
    location,
    start: day(startOffset),
    end: day(endOffset),
    actualEnd: status === "Completed" ? day(-12) : null,
    assignmentDate: day(startOffset),
    budget,
    quotation: "QT-00" + cqId,
  }),
);

export const tasks = [
  ["PT-101", 101, "PR-101", "Inspect slab reinforcement", "Verify bar spacing and cover before concrete pour.", "Lina Ali", "Tarek Zaki", -12, -2, -10, "In progress", false],
  ["PT-102", 102, "PR-101", "Pour podium slab", "Coordinate concrete slump test and pour.", "Omar Sami", null, -6, 5, null, "Pending", false],
  ["PT-103", 103, "PR-102", "Check loading bay finishes", "Epoxy edge seal and loading dock kerb alignment.", "Lina Ali", "Mona Galal", -7, 2, -5, "In progress", false],
  ["PT-104", 104, "PR-103", "Finish stair landing", "Suspended while Palm Court Villa is On hold.", "Omar Sami", null, -20, -8, null, "Pending", false],
  ["PT-105", 105, "PR-104", "Hand over site office", "Final snag clearance completed before closure.", "Lina Ali", null, -25, -14, null, "Completed", true],
].map(([id, numericId, project, name, description, supervisor, worker, startOffset, dueOffset, assignedOffset, status, done]) => ({
  id,
  numericId,
  project,
  name,
  description,
  supervisor,
  worker,
  start: day(startOffset),
  due: day(dueOffset),
  assigned: assignedOffset != null ? day(assignedOffset) : null,
  status,
  done,
}));

export const inspections = [
  {
    id: "SI-14",
    project: "PR-101",
    engineer: "Omar Sami",
    date: day(3),
    assignmentDate: day(-3),
    estimatedCost: 4500,
    status: "Scheduled",
    description: "East Cairo podium structural check",
    notes: "Confirm slab tie clearance before pour.",
    workRequestId: "WR-10",
  },
  {
    id: "SI-17",
    project: "PR-102",
    engineer: "Lina Ali",
    date: day(6),
    assignmentDate: day(-2),
    estimatedCost: 3800,
    status: "Scheduled",
    description: "Delta Logistics Hub loading bay audit",
    notes: "Inspect floor joint tolerances.",
    workRequestId: "WR-11",
  },
];

// CompanyRequestContainsMaterial holds Target_unit_price ONLY (no requested quantity).
export const procurement = {
  id: "CMR-036",
  warehouse,
  warehouseId: 1,
  issueDate: day(-3),
  closingDate: day(10),
  code: "ST-016",
  target: 41500,
  items: [{ code: "ST-016", target: 41500 }],
};

export const offers = [
  {
    id: "OF-041",
    requestId: procurement.id,
    supplier: "Atlas Steel",
    code: "ST-016",
    qty: 20,
    price: 42000,
    issued: day(-2),
    validityDays: 7,
    valid: day(5),
  },
  {
    id: "OF-042",
    requestId: procurement.id,
    supplier: "Nile Metals",
    code: "ST-016",
    qty: 20,
    price: 41100,
    issued: day(-1),
    validityDays: 10,
    valid: day(9),
  },
];

export const requests = [
  {
    id: "PMR-031",
    numericId: 31,
    project: "PR-101",
    priority: "High",
    status: "Pending",
    date: day(-6),
    neededBy: day(3),
    notes: "Needed ahead of podium slab concrete placement.",
    code: "ST-016",
    qty: 32,
    items: [{ code: "ST-016", qty: 32 }],
  },
  {
    id: "PMR-032",
    numericId: 32,
    project: "PR-102",
    priority: "Normal",
    status: "Pending",
    date: day(-1),
    neededBy: day(5),
    notes: "Cement batch for loading bay aprons.",
    code: "CM-042",
    qty: 40,
    items: [{ code: "CM-042", qty: 40 }],
  },
  {
    id: "PMR-033",
    numericId: 33,
    project: "PR-102",
    priority: "Low",
    status: "Pending",
    date: day(-1),
    neededBy: day(8),
    notes: "Extra steel for the loading bay portals.",
    code: "ST-016",
    qty: 20,
    items: [{ code: "ST-016", qty: 20 }],
  },
];

export const messages = [
  {
    id: "MSG-018",
    subject: "Podium pour sequence",
    name: "Podium pour sequence",
    from: "Omar Sami",
    date: day(),
    body: "Please confirm the steel transfer before we book the podium concrete pour at East Cairo.",
  },
  {
    id: "MSG-016",
    subject: "Warehouse count complete",
    name: "Warehouse count complete",
    from: "Lina Ali",
    date: day(-1),
    body: "The central warehouse count is complete. Stock balances are ready for material planning.",
  },
  {
    id: "MSG-019",
    subject: "Company Request CMR-036 — Steel offer",
    name: "Company Request CMR-036 — Steel offer",
    from: "Nile Metals",
    date: day(-1),
    body: "Offer OF-042 is submitted for Central warehouse delivery within 10 days.",
  },
];

export const kinds = {
  work: ["Work request", "Operations"],
  payment: ["Payment", "Finance"],
  transfer: ["Material transfer", "Inventory"],
  account: ["Pending account", "People"],
  offer: ["Supplier offer", "Procurement"],
  complaint: ["Complaint", "Communication"],
};

function record(id, kind, title, who, days, priority, fields, extra = {}) {
  return { id, kind, title, who, date: day(-days), priority, status: "Pending", fields, ...extra };
}

function initialUsers() {
  return [
    { userId: 1, displayRef: "ADM-01", name: "Nour Hassan", email: "nour.hassan@wasla.example", phone: "+201001110001", role: "Administrator", accStatus: "Active", title: "Super Admin", department: "Executive", salary: 45000, createdAt: day(-180) },
    { userId: 2, displayRef: "ADM-02", name: "Dina Amin", email: "dina.amin@wasla.example", phone: "+201001110002", role: "Administrator", accStatus: "Active", title: "General Admin", department: "Finance", salary: 28000, createdAt: day(-150) },
    { userId: 15, displayRef: "ADM-15", name: "Karim Nabil", email: "karim.nabil@wasla.example", phone: "+201001110015", role: "Administrator", accStatus: "Active", title: "Material Admin", department: "Procurement", salary: 26000, createdAt: day(-120) },
    ...staff.map((s) => ({
      userId: s.userId,
      displayRef: s.id,
      name: s.name,
      email: s.email,
      phone: s.phone,
      role: s.role,
      accStatus: s.accStatus,
      specialty: s.specialty,
      years: s.years,
      salary: s.salary,
      available: s.available,
      taskId: s.taskId ?? null,
      assignmentDate: s.assignmentDate ?? null,
      createdAt: day(-100),
    })),
    { userId: 14, displayRef: "WRK-14", name: "Hany Samir", email: "hany.samir@wasla.example", phone: null, role: "Worker", accStatus: "Inactive", specialty: "Scaffolding", salary: 8500, available: false, taskId: null, assignmentDate: null, createdAt: day(-200) },
    ...clients.map((c) => ({ userId: c.userId, displayRef: c.id, name: c.name, email: c.email, phone: c.phone, role: "Client", accStatus: c.accStatus, address: c.address, createdAt: day(-80) })),
    ...suppliers.map((s) => ({ userId: s.userId, displayRef: s.id, name: s.name, email: s.email, phone: s.phone, role: "Supplier", accStatus: s.accStatus, taxRegNo: s.taxRegNo, rating: s.rating, address: s.address, createdAt: day(-120) })),
  ];
}

export function initialData() {
  return {
    users: initialUsers(),
    warehouses: warehouses.map((w) => ({ ...w })),
    inspections: inspections.map((i) => ({ ...i })),
    tasks: tasks.map((t) => ({ ...t })),
    companyRequests: [{ ...procurement, date: procurement.issueDate, requestedBy: "Nour Hassan", reviewId: "OFR-036" }],
    supplierOffers: offers.map((o) => ({ ...o })),
    messages: messages.map((m, index) => ({
      ...m,
      date: m.date + "T10:00:00",
      to: "Nour Hassan",
      unread: index === 0,
      thread: [{ id: m.id + "-0", from: m.from, to: "Nour Hassan", subject: m.subject, date: m.date + "T10:00:00", text: m.body }],
    })),
    projects,
    nextProject: 105,
    quotations: [
      {
        id: "QT-019",
        name: "Delta Annex",
        client: clients[1].name,
        location: "Obour City",
        engineer: staff[0].name,
        budget: 2400000,
        issueDate: day(-10),
        end: day(140),
        summary: "Industrial steel annex expansion.",
        status: "Accepted",
        project: null,
        requestId: "WR-QT-019",
      },
      {
        id: "CQ-05",
        name: "Plot 19 Loading Bay Shelters",
        client: clients[0].name,
        location: "Plot 19, 10th of Ramadan",
        engineer: staff[0].name,
        budget: 420000,
        issueDate: day(-1),
        end: day(19),
        summary: "Plot 19 shelter steelworks — awaiting client decision.",
        status: "Pending",
        project: null,
        requestId: "WR-15",
      },
      ...projects.map((p) => ({
        id: p.quotation,
        name: p.name,
        client: p.client,
        location: p.location,
        engineer: p.engineer,
        budget: p.budget,
        issueDate: p.start,
        end: p.end,
        summary: `${p.name} approved baseline quotation.`,
        status: "Accepted",
        project: p.id,
        requestId: "WR-" + p.quotation,
      })),
    ],
    // WarehouseMaterial holds Available_Quantity; ProjectStock holds Allocated & Consumed (NO reserved/surplus).
    stocks: [
      { site: warehouse, warehouseId: 1, code: "ST-016", availableQuantity: 45 },
      { site: warehouse, warehouseId: 1, code: "CM-042", availableQuantity: 120 },
      { site: "PR-101", projectId: 101, code: "ST-016", allocated: 36, consumed: 14 },
      { site: "PR-101", projectId: 101, code: "CM-042", allocated: 280, consumed: 150 },
      { site: "PR-102", projectId: 102, code: "ST-016", allocated: 22, consumed: 11 },
      { site: "PR-103", projectId: 103, code: "CM-042", allocated: 90, consumed: 74 },
      // The completed project still holds unconsumed stock: surplus that the movement queue proposes to move.
      { site: "PR-104", projectId: 104, code: "ST-016", allocated: 10, consumed: 4 },
      { site: "PR-104", projectId: 104, code: "CM-042", allocated: 75, consumed: 20 },
    ],
    requests: requests.map((r) => ({ ...r })),
    records: [
      record(
        "MT-028",
        "transfer",
        "Transfer reinforcing steel to East Cairo",
        "Central warehouse → East Cairo",
        1,
        "High",
        {},
        {
          transferType: "Warehouse to Project",
          from: warehouse,
          to: "PR-101",
          code: "ST-016",
          qty: 12,
          items: [{ code: "ST-016", qty: 12 }],
        },
      ),
      record(
        "PAY-084",
        "payment",
        "Verify supplier offer payment",
        "Nile Metals",
        1,
        "High",
        {
          "Transaction reference": "PAY-SUP-084",
          "Supplier offer": "OF-042",
          "Payment date": day(-1),
          "Validation link": "https://files.wasla.example/receipts/PAY-SUP-084.pdf",
        },
        { amount: 822000, project: "PR-101", supplierOfferId: "OF-042", validationLink: "https://files.wasla.example/receipts/PAY-SUP-084.pdf" },
      ),
      record(
        "WR-14",
        "work",
        "Annex Warehouse Foundation",
        "Northline Developments",
        3,
        "Normal",
        {
          Client: "Northline Developments",
          Email: "projects@northline.example",
          "Site address": "Zone B, 6th of October",
          Brief: "Soil slab reinforcement and boundary retaining wall behind Sector 4.",
        },
      ),
      record(
        "ACC-010",
        "account",
        "Activate pending supplier account",
        "Cairo Stoneworks",
        2,
        "Normal",
        {
          Name: "Cairo Stoneworks",
          Role: "Supplier",
          Email: "office@stoneworks.example",
          "Tax registration": "TAX-415-770-09",
          Address: "Shaq El-Thoaban, Tora, Cairo",
        },
        { userId: 10, role: "Supplier" },
      ),
      record("OFR-036", "offer", "Compare steel supply offers", procurement.id, 2, "Normal", {
        Request: procurement.id,
        Material: "Reinforcing steel · ST-016",
      }),
      record(
        "CMP-008",
        "complaint",
        "Loading dock access delay",
        "Delta Industrial",
        2,
        "High",
        {
          Contact: "Delta Industrial",
          Details: "Deliveries waited 45 minutes at Zone B4 gate.",
        },
        { status: "Open" },
      ),
      record(
        "PAY-073",
        "payment",
        "Steel supply progress payment",
        "Atlas Steel",
        15,
        "Normal",
        {
          "Transaction reference": "PAY-SUP-073",
          "Supplier offer": "OF-041",
          "Payment date": day(-15),
          "Validation link": "https://files.wasla.example/receipts/PAY-SUP-073.pdf",
        },
        { amount: 310000, project: null, supplierOfferId: "OF-041", status: "Verified", reviewer: "Dina Amin", verificationDate: day(-14), validationLink: "https://files.wasla.example/receipts/PAY-SUP-073.pdf" },
      ),
      record(
        "CMP-004",
        "complaint",
        "Quotation tax invoice formatting",
        "Nile Metals",
        10,
        "Normal",
        { Details: "Tax registration display verified with finance." },
        { status: "Resolved" },
      ),
      ...[
        { id: "QT-019", name: "Delta Annex", client: clients[1].name },
        ...projects.map((p) => ({ id: p.quotation, name: p.name, client: p.client })),
      ].map((q) => record("WR-" + q.id, "work", q.name, q.client, 160, "Normal", { Client: q.client }, { status: "Approved" })),
      record("WR-15", "work", "Plot 19 Loading Bay Shelters", clients[0].name, 2, "Normal", { Client: clients[0].name, "Site address": "Plot 19, 10th of Ramadan" }, { status: "Approved" }),
    ],
  };
}
