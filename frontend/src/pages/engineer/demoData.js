// This file seeds schema-aligned development preview records for the Engineer portal.
import { day, projects as sharedProjects } from "../admin/demoData.js";

function initialsOf(name) {
  return String(name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}

export const engineerAccounts = [
  {
    userId: 3,
    id: 3,
    displayRef: "ENG-03",
    role: "Engineer",
    name: "Omar Sami",
    email: "omar.sami@wasla.example",
    phone: "+201001110003",
    accStatus: "Active",
    createdAt: day(-120),
    specialization: "Structural",
    yearsOfExp: 9,
    salary: 32000,
    initials: initialsOf("Omar Sami"),
  },
  {
    userId: 4,
    id: 4,
    displayRef: "ENG-04",
    role: "Engineer",
    name: "Lina Ali",
    email: "lina.ali@wasla.example",
    phone: "+201001110004",
    accStatus: "Active",
    createdAt: day(-110),
    specialization: "Architecture",
    yearsOfExp: 6,
    salary: 26000,
    initials: initialsOf("Lina Ali"),
  },
];

export const staffDirectory = [
  { userId: 1, name: "Nour Hassan", role: "Administrator", displayRef: "ADM-01" },
  ...engineerAccounts,
];

export const materialsCatalog = [
  { code: "ST-016", name: "Reinforcing steel · 16 mm", unitOfMeasure: "t" },
  { code: "CM-042", name: "Portland cement", unitOfMeasure: "bags" },
];

export function createEngineerDemo() {
  const sharedByName = Object.fromEntries(sharedProjects.map((p) => [p.name, p]));
  const eastCairo = sharedByName["East Cairo Residences"];
  const deltaHub = sharedByName["Delta Logistics Hub"];
  const palmVilla = sharedByName["Palm Court Villa"];
  const northlineOffice = sharedByName["Northline Site Office"];

  const projects = [
    {
      id: 101, displayRef: "PR-101",
      name: eastCairo?.name ?? "East Cairo Residences",
      location: eastCairo?.location ?? "East Cairo, Plot 14",
      approvedBudget: eastCairo?.budget ?? 1850000,
      status: eastCairo?.status ?? "In progress",
      completionPercent: eastCairo?.completion ?? 64,
      startDate: eastCairo?.start ?? day(-50),
      targetDate: eastCairo?.end ?? day(45),
      actualEndDate: null,
      leaderEngId: 3, assignmentDate: eastCairo?.start ?? day(-50),
      clientQuotationId: 1, clientName: eastCairo?.client ?? "Northline Developments",
    },
    {
      id: 102, displayRef: "PR-102",
      name: deltaHub?.name ?? "Delta Logistics Hub",
      location: deltaHub?.location ?? "10th of Ramadan, Zone B4",
      approvedBudget: deltaHub?.budget ?? 1240000,
      status: deltaHub?.status ?? "In progress",
      completionPercent: deltaHub?.completion ?? 38,
      startDate: deltaHub?.start ?? day(-35),
      targetDate: deltaHub?.end ?? day(60),
      actualEndDate: null,
      leaderEngId: 4, assignmentDate: deltaHub?.start ?? day(-35),
      clientQuotationId: 2, clientName: deltaHub?.client ?? "Delta Industrial",
    },
    {
      id: 103, displayRef: "PR-103",
      name: palmVilla?.name ?? "Palm Court Villa",
      location: palmVilla?.location ?? "Sheikh Zayed, District 4",
      approvedBudget: palmVilla?.budget ?? 690000,
      status: palmVilla?.status ?? "On hold",
      completionPercent: palmVilla?.completion ?? 81,
      startDate: palmVilla?.start ?? day(-60),
      targetDate: palmVilla?.end ?? day(22),
      actualEndDate: null,
      leaderEngId: 3, assignmentDate: palmVilla?.start ?? day(-60),
      clientQuotationId: 3, clientName: palmVilla?.client ?? "Rana Adel",
    },
    {
      id: 104, displayRef: "PR-104",
      name: northlineOffice?.name ?? "Northline Site Office",
      location: northlineOffice?.location ?? "East Cairo, Gate 2",
      approvedBudget: northlineOffice?.budget ?? 310000,
      status: northlineOffice?.status ?? "Completed",
      completionPercent: northlineOffice?.completion ?? 100,
      startDate: northlineOffice?.start ?? day(-80),
      targetDate: northlineOffice?.end ?? day(-10),
      actualEndDate: day(-12),
      leaderEngId: 4, assignmentDate: northlineOffice?.start ?? day(-80),
      clientQuotationId: 4, clientName: northlineOffice?.client ?? "Northline Developments",
    },
  ];

  // ProjectTask links Supervisor_eng_id -> Engineer and Project_ID -> Project; Workers link via Worker.Task_ID.
  const tasks = [
    {
      id: 101, displayRef: "PT-101", projectId: 101,
      name: "Inspect slab reinforcement",
      description: "Verify bar spacing and cover before concrete pour.",
      startDate: day(-12), deadlineDate: day(-2),
      taskStatus: "In progress", supervisorEngId: 4,
    },
    {
      id: 102, displayRef: "PT-102", projectId: 101,
      name: "Pour podium slab",
      description: "Coordinate concrete slump test and pour.",
      startDate: day(-6), deadlineDate: day(5),
      taskStatus: "In progress", supervisorEngId: 3,
    },
    {
      id: 103, displayRef: "PT-103", projectId: 102,
      name: "Check loading bay finishes",
      description: "Epoxy edge seal and loading dock kerb alignment.",
      startDate: day(-7), deadlineDate: day(2),
      taskStatus: "In progress", supervisorEngId: 4,
    },
    {
      id: 104, displayRef: "PT-104", projectId: 103,
      name: "Finish stair landing",
      description: "Suspended while Palm Court Villa is On hold.",
      startDate: day(-20), deadlineDate: day(-8),
      taskStatus: "In progress", supervisorEngId: 3,
    },
    {
      id: 105, displayRef: "PT-105", projectId: 104,
      name: "Hand over site office",
      description: "Final snag clearance completed before closure.",
      startDate: day(-25), deadlineDate: day(-14),
      taskStatus: "Completed", supervisorEngId: 4,
    },
  ];

  const workers = [
    {
      userId: 11, displayRef: "WRK-11", role: "Worker",
      name: "Tarek Zaki", email: "tarek.zaki@wasla.example", phone: "+201004440011",
      accStatus: "Active", salary: 9500, skills: "Formwork, Reinforcement ties",
      availability: false, taskId: 101, assignmentDate: day(-10),
    },
    {
      userId: 12, displayRef: "WRK-12", role: "Worker",
      name: "Mona Galal", email: "mona.galal@wasla.example", phone: "+201004440012",
      accStatus: "Active", salary: 9200, skills: "Architectural finishes, Plastering",
      availability: false, taskId: 103, assignmentDate: day(-5),
    },
    {
      userId: 13, displayRef: "WRK-13", role: "Worker",
      name: "Karim Nabil", email: "karim.nabil@wasla.example", phone: "+201004440013",
      accStatus: "Active", salary: 8800, skills: "Masonry, Tiling",
      availability: true, taskId: null, assignmentDate: null,
    },
    {
      userId: 14, displayRef: "WRK-14", role: "Worker",
      name: "Hany Samir", email: "hany.samir@wasla.example", phone: null,
      accStatus: "Inactive", salary: 8500, skills: "Scaffolding",
      availability: false, taskId: null, assignmentDate: null,
    },
  ];

  // SiteInspection ALWAYS carries non-null P_ID; WorkRequestSiteInspection links WR_ID.
  const inspections = [
    {
      id: 14, displayRef: "SI-14", projectId: 101, workRequestIds: [10],
      condEngineerId: 3, assignmentDate: day(-3),
      date: day(3) + "T10:00:00Z",
      description: "East Cairo podium structural check",
      notes: "Confirm slab tie clearance before pour.",
      estimatedCost: 4500, status: "Scheduled",
    },
    {
      id: 17, displayRef: "SI-17", projectId: 102, workRequestIds: [11],
      condEngineerId: 4, assignmentDate: day(-2),
      date: day(6) + "T11:00:00Z",
      description: "Delta Logistics Hub loading bay audit",
      notes: "Inspect floor joint tolerances.",
      estimatedCost: 3800, status: "Scheduled",
    },
  ];

  // ProjectStock holds Allocated_Quantity and Consumed_Quantity ONLY (no reserved/surplus).
  const stocks = [
    { projectId: 101, materialCode: "ST-016", allocatedQuantity: 36, consumedQuantity: 14 },
    { projectId: 101, materialCode: "CM-042", allocatedQuantity: 280, consumedQuantity: 150 },
    { projectId: 102, materialCode: "ST-016", allocatedQuantity: 22, consumedQuantity: 11 },
    { projectId: 103, materialCode: "CM-042", allocatedQuantity: 90, consumedQuantity: 74 },
  ];

  // Multi-line ProjectMaterialRequest + ProjectMaterialRequestsMaterial (no fulfilled column). The server
  // derives each line's covered, delivered and shortage quantities from the project's transfers; engineers
  // see only the resulting line status (Awaiting approval, In transit, Delivered or Shortage).
  const materialRequests = [
    {
      id: 31, displayRef: "PMR-31", projectId: 101,
      status: "Approved", priority: "High",
      date: day(-6), neededByDate: day(3),
      notes: "Needed ahead of podium slab concrete placement.",
      items: [
        { materialCode: "ST-016", quantity: 32, coveredQuantity: 32, deliveredQuantity: 0, shortageQuantity: 0 },
        { materialCode: "CM-042", quantity: 10, coveredQuantity: 10, deliveredQuantity: 10, shortageQuantity: 0 },
      ],
    },
    {
      id: 34, displayRef: "PMR-34", projectId: 101,
      status: "Pending", priority: "Normal",
      date: day(-1), neededByDate: day(6),
      notes: "Spare tie wire for the podium pour.",
      items: [{ materialCode: "ST-016", quantity: 5, coveredQuantity: 0, deliveredQuantity: 0, shortageQuantity: 0 }],
    },
    {
      id: 32, displayRef: "PMR-32", projectId: 102,
      status: "Pending", priority: "Normal",
      date: day(-1), neededByDate: day(5),
      notes: "Cement batch for loading bay aprons.",
      items: [{ materialCode: "CM-042", quantity: 40, coveredQuantity: 0, deliveredQuantity: 0, shortageQuantity: 0 }],
    },
    {
      id: 33, displayRef: "PMR-33", projectId: 102,
      status: "Pending", priority: "Low",
      date: day(-1), neededByDate: day(8),
      notes: "Extra steel for the loading bay portals.",
      items: [{ materialCode: "ST-016", quantity: 20, coveredQuantity: 0, deliveredQuantity: 0, shortageQuantity: 13 }],
    },
  ];

  const messages = [
    {
      id: 1, subject: "Slab reinforcement inspection alignment",
      body: "Please confirm bar spacing before Thursday inspection.",
      sentTime: day(-2) + "T09:00:00Z", senderId: 4, recipientId: 11,
    },
    {
      id: 2, subject: "Slab reinforcement inspection alignment",
      body: "Bays B2-B4 ties are aligned for supervisor check.",
      sentTime: day(-1) + "T14:00:00Z", senderId: 11, recipientId: 4,
    },
    {
      id: 3, subject: "East Cairo podium rebar schedule",
      body: "Structural inspection SI-14 is scheduled for East Cairo Residences.",
      sentTime: day(-1) + "T11:00:00Z", senderId: 1, recipientId: 3,
    },
    {
      id: 4, subject: "Delta Logistics Hub loading bay schedule",
      body: "Monitor loading bay finishes task PT-103 ahead of SI-17.",
      sentTime: day(-1) + "T12:15:00Z", senderId: 1, recipientId: 4,
    },
  ];

  return {
    projects,
    tasks,
    workers,
    inspections,
    stocks,
    materialRequests,
    messages,
  };
}
