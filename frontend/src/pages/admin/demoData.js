// This file holds the sample records used around the admin workspace.
export function day(offset = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export const clients = [
  { name: "Northline Developments", type: "Corporate", email: "office@northline.example" },
  { name: "Delta Industrial", type: "Corporate", email: "sites@delta.example" },
  { name: "Rana Adel", type: "Individual", email: "rana@example.com" },
];

export const staff = [
  {
    name: "Omar Sami",
    role: "Engineer",
    specialty: "Structural",
    years: 9,
    available: true,
    inspection: "SI-014 · East Cairo",
  },
  {
    name: "Lina Ali",
    role: "Engineer",
    specialty: "Architecture",
    years: 6,
    available: false,
    inspection: "SI-017 · New Cairo",
  },
  { name: "Tarek Zaki", role: "Worker", specialty: "Formwork", years: 5, available: true },
  { name: "Mona Galal", role: "Worker", specialty: "Finishes", years: 4, available: false },
];

export const materials = [
  { code: "ST-016", name: "Reinforcing steel · 16 mm", unit: "t" },
  { code: "CM-042", name: "Portland cement", unit: "bags" },
];
export const warehouse = "Central warehouse";
export const suppliers = [
  {
    name: "Atlas Steel",
    contact: "Nada Safwat",
    email: "sales@atlas.example",
    code: "ST-016",
    stock: 70,
    price: 42000,
  },
  {
    name: "Nile Metals",
    contact: "Adel Hasan",
    email: "bids@nile.example",
    code: "ST-016",
    stock: 58,
    price: 41100,
  },
];

const projectRows = [
  ["PR-101", "East Cairo Residences", 0, "In progress", 64, 0, "New Cairo", 48, 7800000],
  ["PR-102", "Delta Logistics Hub", 1, "In progress", 38, 1, "Obour City", 92, 5400000],
  ["PR-103", "Palm Court Villa", 2, "On hold", 81, 0, "Sheikh Zayed", 22, 2900000],
  ["PR-104", "Northline Site Office", 0, "Completed", 100, 1, "New Cairo", -16, 1200000],
];
export const projects = projectRows.map(
  ([id, name, client, status, completion, engineer, location, end, budget], i) => ({
    id,
    name,
    client: clients[client].name,
    status,
    completion,
    engineer: staff[engineer].name,
    location,
    start: day(-110 + i * 6),
    end: day(end),
    budget,
    quotation: "QT-00" + (i + 1),
  }),
);

export const tasks = [
  ["PR-101", "Inspect slab reinforcement", "Lina Ali", "Tarek Zaki", -2, false],
  ["PR-101", "Pour podium slab", "Omar Sami", "Tarek Zaki", 5, false],
  ["PR-102", "Check loading bay finishes", "Lina Ali", "Mona Galal", 2, false],
  ["PR-103", "Finish stair landing", "Omar Sami", "Mona Galal", -3, false],
  ["PR-104", "Hand over site office", "Lina Ali", "Mona Galal", -17, true],
].map(([project, name, supervisor, worker, due, done]) => ({
  project,
  name,
  supervisor,
  worker,
  due: day(due),
  assigned: day(due - 7),
  done,
}));

export const procurement = { id: "CMR-036", code: "ST-016", qty: 20, target: 41500 };
export const offers = suppliers.map((s, i) => ({
  id: "OF-04" + (i + 1),
  requestId: procurement.id,
  supplier: s.name,
  contact: s.contact,
  code: s.code,
  qty: 20,
  price: s.price,
  issued: day(-2),
  valid: day(7 + i),
}));

export const requests = [{ id: "MR-031", project: "PR-101", code: "ST-016", qty: 32, fulfilled: 6 }];
export const messages = [
  {
    id: "MSG-018",
    name: "Podium pour sequence",
    from: "Omar Sami",
    date: day(),
    body: "Please confirm the steel transfer before we book the podium concrete pour at East Cairo.",
  },
  {
    id: "MSG-016",
    name: "Warehouse count complete",
    from: "Lina Ali",
    date: day(-1),
    body: "The central warehouse count is complete. Stock balances are ready for material planning.",
  },
];

export const kinds = {
  work: ["Work request", "Operations"],
  payment: ["Payment", "Finance"],
  transfer: ["Material transfer", "Inventory"],
  job: ["Job application", "People"],
  registration: ["Supplier registration", "People"],
  surplus: ["Material surplus", "Inventory"],
  offer: ["Supplier offer", "Procurement"],
  complaint: ["Complaint", "Communication"],
};

function record(id, kind, title, who, days, priority, fields, extra = {}) {
  return { id, kind, title, who, date: day(-days), priority, status: "Pending", fields, ...extra };
}

export function initialData() {
  return {
    companyRequests: [{ ...procurement, date: day(-3), requestedBy: "Nour Hassan", reviewId: "OFR-036" }],
    supplierOffers: offers.map(o => ({ ...o })),
    messages: messages.map((m, index) => ({ ...m, date: m.date + "T10:00:00", to: "Nour Hassan", unread: index === 0,
      thread: [{ id: m.id + "-0", from: m.from, to: "Nour Hassan", date: m.date + "T10:00:00", text: m.body }] })),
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
        end: day(140),
        status: "Accepted",
        project: null,
        requestId: "WR-QT-019",
      },
      ...projects.map((p) => ({
        id: p.quotation,
        name: p.name,
        client: p.client,
        location: p.location,
        engineer: p.engineer,
        budget: p.budget,
        end: p.end,
        status: "Accepted",
        project: p.id,
        requestId: "WR-" + p.quotation,
      })),
    ],
    stocks: [
      [warehouse, "ST-016", 17, 3, 2, 0],
      ["PR-102", "ST-016", 33, 12, 0, 8],
      ["PR-101", "ST-016", 28, 22, 0, 0],
      [warehouse, "CM-042", 800, 0, 50, 0],
      ["PR-103", "CM-042", 260, 180, 0, 0],
    ].map(([site, code, allocated, consumed, reserved, surplus]) => ({
      site,
      code,
      allocated,
      consumed,
      reserved,
      surplus,
    })),
    requests: requests.map((r) => ({ ...r })),
    records: [
      record(
        "MT-028",
        "transfer",
        "Transfer reinforcement steel",
        "Delta Logistics Hub → East Cairo",
        3,
        "High",
        {},
        { from: "PR-102", to: "PR-101", code: "ST-016", qty: 8, request: "MR-031" },
      ),
      record(
        "PAY-084",
        "payment",
        "Verify milestone payment",
        "Northline Developments",
        2,
        "High",
        { "Transaction reference": "DEMO-BNK-9041", "Payment date": day(-2) },
        { amount: 185000, project: "PR-101" },
      ),
      record("WR-052", "work", "Review villa extension brief", "Rana Adel", 2, "Normal", {
        Client: "Rana Adel",
        Email: clients[2].email,
        "Request type": "Residential extension",
        Location: "Sheikh Zayed",
        Brief: "Extend the ground floor and survey the existing structure before quotation.",
      }),
      record("JOB-017", "job", "Review site engineer application", "Salma Nabil", 1, "Normal", {
        Applicant: "Salma Nabil",
        Email: "salma@example.com",
        Position: "Site engineer",
        Skills: "Concrete works, site coordination",
        Experience: "5 years",
      }),
      record("SUP-009", "registration", "Review supplier registration", "Cairo Stoneworks", 2, "Normal", {
        Company: "Cairo Stoneworks",
        Contact: "Yara Eid",
        Email: "office@stoneworks.example",
        Address: "Badr Industrial Zone",
        Materials: "Stone cladding and aggregates",
      }),
      record(
        "SUR-012",
        "surplus",
        "Declare surplus cement",
        "Palm Court Villa",
        1,
        "Normal",
        {},
        { project: "PR-103", code: "CM-042", qty: 30 },
      ),
      record("OFR-036", "offer", "Compare steel supply offers", procurement.id, 2, "Normal", {
        Request: procurement.id,
        Material: "Reinforcing steel · ST-016",
      }),
      record(
        "CMP-008",
        "complaint",
        "Resolve site access complaint",
        "Rana Adel",
        4,
        "High",
        {
          Contact: "Rana Adel",
          Details: "Temporary barriers obstruct the shared access road. Please arrange a site inspection.",
        },
        { status: "Open" },
      ),
      record(
        "PAY-073",
        "payment",
        "Foundation payment",
        "Delta Industrial",
        7,
        "Normal",
        { "Transaction reference": "DEMO-BNK-8922", "Payment date": day(-7) },
        { amount: 92000, project: "PR-102", status: "Verified", reviewer: "Nour Hassan" },
      ),
      record(
        "CMP-004",
        "complaint",
        "Correct contact information",
        "Northline Developments",
        9,
        "Normal",
        { Details: "The billing contact was updated after review." },
        { status: "Resolved" },
      ),
      ...[{ id: "QT-019", name: "Delta Annex", client: clients[1].name },
        ...projects.map(p => ({ id: p.quotation, name: p.name, client: p.client }))].map(q =>
        record("WR-" + q.id, "work", q.name, q.client, 160, "Normal", { Client: q.client }, { status: "Approved" })),
    ],
  };
}
