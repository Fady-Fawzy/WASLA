// This file seeds schema-aligned development preview records for the Client portal.
import { day, projects as sharedProjects } from "../admin/demoData.js";

function initialsOf(name) {
  return String(name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}

export const clientAccounts = [
  {
    userId: 5,
    id: 5,
    displayRef: "CL-05",
    role: "Client",
    name: "Northline Developments",
    email: "projects@northline.example",
    phone: "+201002220005",
    address: "Plot 14, East Cairo Business Park, Cairo",
    accStatus: "Active",
    createdAt: day(-90),
    initials: initialsOf("Northline Developments"),
  },
  {
    userId: 6,
    id: 6,
    displayRef: "CL-06",
    role: "Client",
    name: "Delta Industrial",
    email: "ops@delta-ind.example",
    phone: "+201002220006",
    address: "Zone B4, 10th of Ramadan Industrial City",
    accStatus: "Active",
    createdAt: day(-80),
    initials: initialsOf("Delta Industrial"),
  },
  {
    userId: 7,
    id: 7,
    displayRef: "CL-07",
    role: "Client",
    name: "Rana Adel",
    email: "rana.adel@example.com",
    phone: "+201002220007",
    address: "22 El-Nasr St, Maadi, Cairo",
    accStatus: "Active",
    createdAt: day(-70),
    initials: initialsOf("Rana Adel"),
  },
];

export const staffDirectory = [
  { userId: 1, name: "Nour Hassan", role: "Administrator" },
  { userId: 3, name: "Omar Sami", role: "Engineer", specialization: "Structural" },
  { userId: 4, name: "Lina Ali", role: "Engineer", specialization: "Architecture" },
  { userId: 11, name: "Tarek Zaki", role: "Worker", skills: "Formwork, Reinforcement ties" },
  { userId: 12, name: "Mona Galal", role: "Worker", skills: "Architectural finishes, Plastering" },
];

export function createClientDemo() {
  const sharedByName = Object.fromEntries(sharedProjects.map((p) => [p.name, p]));
  const eastCairo = sharedByName["East Cairo Residences"];
  const deltaHub = sharedByName["Delta Logistics Hub"];
  const palmVilla = sharedByName["Palm Court Villa"];
  const northlineOffice = sharedByName["Northline Site Office"];

  const requests = [
    {
      id: 10, displayRef: "WR-10", clientId: 5,
      title: "East Cairo Residences — Phase 1",
      description: "Full structural and envelope construction for Northline Plot 14.",
      siteAddress: eastCairo?.location ?? "East Cairo, Plot 14",
      submissionDate: day(-60) + "T10:00:00Z", status: "Approved",
    },
    {
      id: 14, displayRef: "WR-14", clientId: 5,
      title: "Annex Warehouse Foundation",
      description: "Soil slab reinforcement and boundary retaining wall behind Sector 4.",
      siteAddress: "Zone B, 6th of October",
      submissionDate: day(-3) + "T11:30:00Z", status: "Pending",
    },
    {
      id: 15, displayRef: "WR-15", clientId: 5,
      title: "Plot 19 Loading Bay Shelters",
      description: "Steel canopy fabrication and slab foundation for cold-chain docks.",
      siteAddress: "Plot 19, 10th of Ramadan",
      submissionDate: day(-2) + "T09:15:00Z", status: "Approved",
    },
    {
      id: 13, displayRef: "WR-13", clientId: 5,
      title: "Northline Site Office — Prefab Fit-out",
      description: "Turnkey site office assembly and finishing package.",
      siteAddress: northlineOffice?.location ?? "East Cairo, Gate 2",
      submissionDate: day(-90) + "T10:00:00Z", status: "Approved",
    },
    {
      id: 11, displayRef: "WR-11", clientId: 6,
      title: "Delta Logistics Hub — Structural Expansion",
      description: "Warehouse loading bay and industrial steel portal expansion.",
      siteAddress: deltaHub?.location ?? "10th of Ramadan, Zone B4",
      submissionDate: day(-45) + "T10:00:00Z", status: "Approved",
    },
    {
      id: 16, displayRef: "WR-16", clientId: 6,
      title: "Perimeter Gate Security Booth",
      description: "Precast concrete perimeter gatehouse near Entrance B.",
      siteAddress: "Zone B4, Gate B, 10th of Ramadan",
      submissionDate: day(-4) + "T14:00:00Z", status: "Pending",
    },
    {
      id: 12, displayRef: "WR-12", clientId: 7,
      title: "Palm Court Villa — Private Residence",
      description: "Residential concrete structure and exterior facade works.",
      siteAddress: palmVilla?.location ?? "Sheikh Zayed, District 4",
      submissionDate: day(-70) + "T10:00:00Z", status: "Approved",
    },
  ];

  const quotations = [
    {
      id: 1, displayRef: "CQ-01", workRequestId: 10,
      issueDate: day(-55), validUntilDate: day(30),
      proposedTotalAmount: eastCairo?.budget ?? 1850000,
      summary: "Phase 1 East Cairo structure and podium works.",
      decisionStatus: "Accepted", adminId: 1,
    },
    {
      id: 4, displayRef: "CQ-04", workRequestId: 13,
      issueDate: day(-85), validUntilDate: day(-10),
      proposedTotalAmount: northlineOffice?.budget ?? 310000,
      summary: "Site office assembly and handover.",
      decisionStatus: "Accepted", adminId: 1,
    },
    {
      id: 5, displayRef: "CQ-05", workRequestId: 15,
      issueDate: day(-1), validUntilDate: day(19),
      proposedTotalAmount: 420000,
      summary: "Standard steel canopy scope for Plot 19 cold-chain docks.",
      decisionStatus: "Pending", adminId: 1,
    },
    {
      id: 6, displayRef: "CQ-06", workRequestId: 15,
      issueDate: day(-1), validUntilDate: day(21),
      proposedTotalAmount: 485000,
      summary: "Insulated galvanized steel canopy option for Plot 19.",
      decisionStatus: "Pending", adminId: 1,
    },
    {
      id: 2, displayRef: "CQ-02", workRequestId: 11,
      issueDate: day(-40), validUntilDate: day(35),
      proposedTotalAmount: deltaHub?.budget ?? 1240000,
      summary: "Industrial steel bay expansion and floor slab.",
      decisionStatus: "Accepted", adminId: 1,
    },
    {
      id: 3, displayRef: "CQ-03", workRequestId: 12,
      issueDate: day(-65), validUntilDate: day(20),
      proposedTotalAmount: palmVilla?.budget ?? 690000,
      summary: "Palm Court residential finish package.",
      decisionStatus: "Accepted", adminId: 1,
    },
  ];

  const projects = [
    {
      id: 101, displayRef: "PR-101", clientQuotationId: 1,
      name: eastCairo?.name ?? "East Cairo Residences",
      location: eastCairo?.location ?? "East Cairo, Plot 14",
      approvedBudget: eastCairo?.budget ?? 1850000,
      status: eastCairo?.status ?? "In progress",
      completionPercent: eastCairo?.completion ?? 64,
      startDate: eastCairo?.start ?? day(-50),
      targetDate: eastCairo?.end ?? day(45),
      actualEndDate: null,
      leaderEngId: 3, assignmentDate: eastCairo?.start ?? day(-50),
      tasks: [
        { id: 101, name: "Inspect slab reinforcement", status: "In progress", deadlineDate: day(-2), supervisorName: "Lina Ali", workers: ["Tarek Zaki"] },
        { id: 102, name: "Pour podium slab", status: "Pending", deadlineDate: day(5), supervisorName: "Omar Sami", workers: [] },
      ],
      stocks: [
        { materialCode: "ST-016", materialName: "Reinforcing steel · 16 mm", unit: "t", allocatedQuantity: 36, consumedQuantity: 14 },
        { materialCode: "CM-042", materialName: "Portland cement", unit: "bags", allocatedQuantity: 280, consumedQuantity: 150 },
      ],
    },
    {
      id: 104, displayRef: "PR-104", clientQuotationId: 4,
      name: northlineOffice?.name ?? "Northline Site Office",
      location: northlineOffice?.location ?? "East Cairo, Gate 2",
      approvedBudget: northlineOffice?.budget ?? 310000,
      status: northlineOffice?.status ?? "Completed",
      completionPercent: northlineOffice?.completion ?? 100,
      startDate: northlineOffice?.start ?? day(-80),
      targetDate: northlineOffice?.end ?? day(-10),
      actualEndDate: day(-12),
      leaderEngId: 4, assignmentDate: northlineOffice?.start ?? day(-80),
      tasks: [
        { id: 105, name: "Hand over site office", status: "Completed", deadlineDate: day(-14), supervisorName: "Lina Ali", workers: [] },
      ],
      stocks: [],
    },
    {
      id: 102, displayRef: "PR-102", clientQuotationId: 2,
      name: deltaHub?.name ?? "Delta Logistics Hub",
      location: deltaHub?.location ?? "10th of Ramadan, Zone B4",
      approvedBudget: deltaHub?.budget ?? 1240000,
      status: deltaHub?.status ?? "In progress",
      completionPercent: deltaHub?.completion ?? 38,
      startDate: deltaHub?.start ?? day(-35),
      targetDate: deltaHub?.end ?? day(60),
      actualEndDate: null,
      leaderEngId: 4, assignmentDate: deltaHub?.start ?? day(-35),
      tasks: [
        { id: 103, name: "Check loading bay finishes", status: "In progress", deadlineDate: day(2), supervisorName: "Lina Ali", workers: ["Mona Galal"] },
      ],
      stocks: [
        { materialCode: "ST-016", materialName: "Reinforcing steel · 16 mm", unit: "t", allocatedQuantity: 22, consumedQuantity: 11 },
      ],
    },
    {
      id: 103, displayRef: "PR-103", clientQuotationId: 3,
      name: palmVilla?.name ?? "Palm Court Villa",
      location: palmVilla?.location ?? "Sheikh Zayed, District 4",
      approvedBudget: palmVilla?.budget ?? 690000,
      status: palmVilla?.status ?? "On hold",
      completionPercent: palmVilla?.completion ?? 81,
      startDate: palmVilla?.start ?? day(-60),
      targetDate: palmVilla?.end ?? day(22),
      actualEndDate: null,
      leaderEngId: 3, assignmentDate: palmVilla?.start ?? day(-60),
      tasks: [
        { id: 104, name: "Finish stair landing", status: "Pending", deadlineDate: day(-8), supervisorName: "Omar Sami", workers: [] },
      ],
      stocks: [
        { materialCode: "CM-042", materialName: "Portland cement", unit: "bags", allocatedQuantity: 90, consumedQuantity: 74 },
      ],
    },
  ];

  // Project inspections carry a P_ID; a Client booking has none until WASLA confirms it. WorkRequestSiteInspection links WR_ID -> SI_ID.
  const inspections = [
    {
      id: 14, displayRef: "SI-14", projectId: 101,
      workRequestIds: [10],
      date: day(3) + "T10:00:00Z",
      description: "East Cairo podium structural check",
      notes: "Confirm slab tie clearance before concrete pour.",
      estimatedCost: 4500, status: "Scheduled",
      condEngineerId: 3, assignmentDate: day(-3),
    },
    {
      id: 17, displayRef: "SI-17", projectId: 102,
      workRequestIds: [11],
      date: day(6) + "T11:00:00Z",
      description: "Delta Logistics Hub loading bay audit",
      notes: "Inspect floor joint tolerances.",
      estimatedCost: 3800, status: "Scheduled",
      condEngineerId: 4, assignmentDate: day(-2),
    },
    {
      id: 19, displayRef: "SI-19", projectId: 104,
      workRequestIds: [13],
      date: day(-14) + "T10:00:00Z",
      description: "Northline Site Office handover inspection",
      notes: "All finishing checklists passed.",
      estimatedCost: 2200, status: "Completed",
      condEngineerId: 4, assignmentDate: day(-18),
    },
  ];

  const messages = [
    {
      id: 1, subject: "East Cairo Residences quotation",
      body: "Accepted quotation CQ-01; project kickoff scheduled.",
      sentTime: day(-4) + "T11:00:00Z", senderId: 1, recipientId: 5,
    },
    {
      id: 2, subject: "Podium slab timeline update",
      body: "Structural rebar checks are underway ahead of Thursday inspection.",
      sentTime: day(-1) + "T09:40:00Z", senderId: 3, recipientId: 5,
    },
    {
      id: 3, subject: "Delta Logistics Hub bay inspection",
      body: "Site visit SI-17 is scheduled to inspect loading bay tolerances.",
      sentTime: day(-2) + "T15:10:00Z", senderId: 4, recipientId: 6,
    },
    {
      id: 4, subject: "Palm Court Villa hold notice",
      body: "Work on Palm Court Villa remains On hold pending owner clearance.",
      sentTime: day(-5) + "T12:00:00Z", senderId: 3, recipientId: 7,
    },
  ];

  const complaints = [
    {
      id: 8, displayRef: "CMP-08", clientId: 6,
      subject: "Loading dock access delay",
      body: "Deliveries waited 45 minutes at Zone B4 entrance.",
      sentDate: day(-2) + "T13:00:00Z", status: "Open",
    },
    {
      id: 3, displayRef: "CMP-03", clientId: 5,
      subject: "East gate lighting schedule",
      body: "Requesting brighter lighting along Plot 14 pedestrian walkway.",
      sentDate: day(-18) + "T10:20:00Z", status: "Resolved",
    },
  ];

  return { requests, quotations, projects, inspections, messages, complaints };
}
