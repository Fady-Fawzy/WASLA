// This file seeds schema-aligned development preview records for the Worker portal.
import { day, projects as sharedProjects } from "../admin/demoData.js";

function initialsOf(name) {
  return String(name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}

export const workerAccounts = [
  {
    userId: 11,
    id: 11,
    displayRef: "WRK-11",
    role: "Worker",
    name: "Tarek Zaki",
    email: "tarek.zaki@wasla.example",
    phone: "+201004440011",
    accStatus: "Active",
    salary: 9500,
    skills: "Formwork, Reinforcement ties",
    availability: false,
    taskId: 101,
    assignmentDate: day(-10),
    initials: initialsOf("Tarek Zaki"),
  },
  {
    userId: 12,
    id: 12,
    displayRef: "WRK-12",
    role: "Worker",
    name: "Mona Galal",
    email: "mona.galal@wasla.example",
    phone: "+201004440012",
    accStatus: "Active",
    salary: 9200,
    skills: "Architectural finishes, Plastering",
    availability: false,
    taskId: 103,
    assignmentDate: day(-5),
    initials: initialsOf("Mona Galal"),
  },
  {
    userId: 13,
    id: 13,
    displayRef: "WRK-13",
    role: "Worker",
    name: "Karim Nabil",
    email: "karim.nabil@wasla.example",
    phone: "+201004440013",
    accStatus: "Active",
    salary: 8800,
    skills: "Masonry, Tiling",
    availability: true,
    taskId: null,
    assignmentDate: null,
    initials: initialsOf("Karim Nabil"),
  },
];

export const staffDirectory = [
  { userId: 3, displayRef: "ENG-03", role: "Engineer", name: "Omar Sami", specialization: "Structural" },
  { userId: 4, displayRef: "ENG-04", role: "Engineer", name: "Lina Ali", specialization: "Architecture" },
];

export function createWorkerDemo() {
  const sharedByName = Object.fromEntries(sharedProjects.map((p) => [p.name, p]));
  const eastCairo = sharedByName["East Cairo Residences"];
  const deltaHub = sharedByName["Delta Logistics Hub"];
  const palmVilla = sharedByName["Palm Court Villa"];
  const northlineOffice = sharedByName["Northline Site Office"];

  const projects = [
    {
      id: 101,
      displayRef: "PR-101",
      name: eastCairo?.name ?? "East Cairo Residences",
      location: eastCairo?.location ?? "East Cairo, Plot 14",
      status: eastCairo?.status ?? "In progress",
      leaderEngId: 3,
    },
    {
      id: 102,
      displayRef: "PR-102",
      name: deltaHub?.name ?? "Delta Logistics Hub",
      location: deltaHub?.location ?? "10th of Ramadan, Zone B4",
      status: deltaHub?.status ?? "In progress",
      leaderEngId: 4,
    },
    {
      id: 103,
      displayRef: "PR-103",
      name: palmVilla?.name ?? "Palm Court Villa",
      location: palmVilla?.location ?? "Sheikh Zayed, District 4",
      status: palmVilla?.status ?? "On hold",
      leaderEngId: 3,
    },
    {
      id: 104,
      displayRef: "PR-104",
      name: northlineOffice?.name ?? "Northline Site Office",
      location: northlineOffice?.location ?? "East Cairo, Gate 2",
      status: northlineOffice?.status ?? "Completed",
      leaderEngId: 4,
    },
  ];

  const tasks = [
    {
      id: 101,
      displayRef: "PT-101",
      projectId: 101,
      name: "Inspect slab reinforcement",
      description: "Verify bar spacing and cover before concrete pour.",
      startDate: day(-12),
      deadlineDate: day(-2),
      taskStatus: "In progress",
      supervisorEngId: 4,
    },
    {
      id: 102,
      displayRef: "PT-102",
      projectId: 101,
      name: "Pour podium slab",
      description: "Coordinate concrete slump test and pour.",
      startDate: day(-6),
      deadlineDate: day(5),
      taskStatus: "In progress",
      supervisorEngId: 3,
    },
    {
      id: 103,
      displayRef: "PT-103",
      projectId: 102,
      name: "Check loading bay finishes",
      description: "Epoxy edge seal and loading dock kerb alignment.",
      startDate: day(-7),
      deadlineDate: day(2),
      taskStatus: "In progress",
      supervisorEngId: 4,
    },
    {
      id: 104,
      displayRef: "PT-104",
      projectId: 103,
      name: "Finish stair landing",
      description: "Suspended while Palm Court Villa is On hold.",
      startDate: day(-20),
      deadlineDate: day(-8),
      taskStatus: "In progress",
      supervisorEngId: 3,
    },
    {
      id: 105,
      displayRef: "PT-105",
      projectId: 104,
      name: "Hand over site office",
      description: "Final snag clearance completed before closure.",
      startDate: day(-25),
      deadlineDate: day(-14),
      taskStatus: "Completed",
      supervisorEngId: 4,
    },
  ];

  const workers = structuredClone(workerAccounts);

  const messages = [
    {
      id: 1,
      subject: "Slab reinforcement inspection alignment",
      body: "Please confirm bar spacing before Thursday inspection.",
      sentTime: day(-2) + "T09:00:00Z",
      senderId: 4,
      recipientId: 11,
    },
    {
      id: 2,
      subject: "Slab reinforcement inspection alignment",
      body: "Bays B2-B4 ties are aligned for supervisor check.",
      sentTime: day(-1) + "T14:00:00Z",
      senderId: 11,
      recipientId: 4,
    },
    {
      id: 3,
      subject: "Loading bay finish readiness",
      body: "Loading bay finish samples are staged for your site check.",
      sentTime: day() + "T10:30:00Z",
      senderId: 4,
      recipientId: 12,
    },
  ];

  return { projects, tasks, workers, messages };
}
