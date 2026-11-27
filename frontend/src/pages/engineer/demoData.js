// This file seeds isolated Engineer demo records from the shared Admin source.
import { day, initialData, projects as sharedProjects, staff, tasks as sharedTasks, warehouse } from "../admin/demoData.js";
import { demoStaffId, demoTaskId } from "../../services/demoIdentities.js";



export const engineers = staff
  .filter((member) => member.role === "Engineer")
  .map((member) => ({
    id: demoStaffId(member),
    name: member.name,
    role: member.role,
    specialty: member.specialty,
    years: member.years,
    available: member.available,
    inspection: member.inspection ?? null,
    initials: member.name
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part[0])
      .join("")
      .toUpperCase(),
  }));

export const workers = staff
  .filter((member) => member.role === "Worker")
  .map((member) => ({ ...member }));

export function createEngineerDemo() {
  const adminSeed = initialData();
  const projects = sharedProjects.map((project) => ({
    id: project.id,
    name: project.name,
    client: project.client,
    status: project.status,
    officialCompletion: project.completion,
    engineer: project.engineer,
    location: project.location,
    start: project.start,
    end: project.end,
  }));

  const tasks = sharedTasks.map((task) => ({
    id: demoTaskId(task),
    project: task.project,
    name: task.name,
    supervisor: task.supervisor,
    worker: task.worker,
    due: task.due,
    assigned: task.assigned,
    done: task.done,
    status: task.done ? "Completed" : "In progress",
    priority: !task.done && task.due < day() ? "High" : "Normal",
    notes: "",
  }));

  const stocks = adminSeed.stocks
    .filter((stock) => stock.site !== warehouse)
    .map((stock) => ({ ...stock }));

  const materialRequests = adminSeed.requests.map((request) => ({
    id: request.id,
    project: request.project,
    code: request.code,
    qty: request.qty,
    fulfilled: request.fulfilled,
    status: request.fulfilled >= request.qty ? "Fulfilled" : "Pending review",
    neededBy: day(5),
    reason: "Required for scheduled structural work.",
    date: day(-1),
  }));

  const surplusDeclarations = adminSeed.records
    .filter((record) => record.kind === "surplus")
    .map((record) => ({
      id: record.id,
      project: record.project,
      code: record.code,
      qty: record.qty,
      date: record.date,
      status: record.status === "Pending" ? "Pending review" : record.status,
      title: record.title,
    }));

  const incomingTransfers = adminSeed.records
    .filter((record) => record.kind === "transfer")
    .map((record) => ({
      id: record.id,
      from: record.from,
      to: record.to,
      code: record.code,
      qty: record.qty,
      request: record.request,
      status: record.status,
      date: record.date,
      title: record.title,
    }));

  const inspections = [
    {
      id: "SI-014",
      title: "East Cairo slab inspection",
      projectId: "PR-101",
      engineer: "Omar Sami",
      location: "East Cairo",
      date: day(2),
      status: "Scheduled",
      result: null,
      summary: "",
      requestedDate: null,
    },
    {
      id: "SI-017",
      title: "New Cairo structural inspection",
      projectId: "PR-102",
      engineer: "Lina Ali",
      location: "New Cairo",
      date: day(3),
      status: "Scheduled",
      result: null,
      summary: "",
      requestedDate: null,
    },
  ];

  const progressReports = [
    {
      id: "PRG-101",
      projectId: "PR-101",
      author: "Omar Sami",
      date: day(-1),
      summary: "Demo sample baseline progress entry for East Cairo Residences.",
      proposedCompletion: projects.find((p) => p.id === "PR-101")?.officialCompletion ?? 64,
      crewCount: 1,
      notes: "",
      attachment: null,
      status: "Demo sample",
      isDemoSample: true,
    },
    {
      id: "PRG-102",
      projectId: "PR-102",
      author: "Lina Ali",
      date: day(-1),
      summary: "Demo sample baseline progress entry for Delta Logistics Hub.",
      proposedCompletion: projects.find((p) => p.id === "PR-102")?.officialCompletion ?? 38,
      crewCount: 1,
      notes: "",
      attachment: null,
      status: "Demo sample",
      isDemoSample: true,
    },
  ];

  const adminThreads = adminSeed.messages.map((msg) => ({
    id: msg.id,
    title: msg.name,
    participants: [msg.from, msg.to],
    role: "Administration",
    projectId: msg.from === "Omar Sami" ? "PR-101" : null,
    unreadBy: { [msg.from]: false, [msg.to]: Boolean(msg.unread) },
    messages: msg.thread.map((entry) => ({
      id: entry.id,
      author: entry.from,
      date: entry.date,
      text: entry.text,
    })),
  }));

  const siteDemoThreads = [
    {
      id: "ENG-CM-1",
      title: "East Cairo Residences · Site crew (Demo)",
      participants: ["Omar Sami", "Tarek Zaki"],
      role: "Site crew · Formwork",
      projectId: "PR-101",
      unreadBy: { "Omar Sami": true, "Tarek Zaki": false },
      messages: [
        {
          id: "ENG-CM-1-0",
          author: "Tarek Zaki",
          date: day() + "T09:15:00",
          text: "Formwork bracing check is ready on the podium grid before the pour.",
        },
      ],
    },
    {
      id: "ENG-CM-2",
      title: "Delta Logistics Hub · Site crew (Demo)",
      participants: ["Lina Ali", "Mona Galal"],
      role: "Site crew · Finishes",
      projectId: "PR-102",
      unreadBy: { "Lina Ali": true, "Mona Galal": false },
      messages: [
        {
          id: "ENG-CM-2-0",
          author: "Mona Galal",
          date: day() + "T10:30:00",
          text: "Loading bay finish samples are staged for your site check.",
        },
      ],
    },
  ];

  const notifications = [
    {
      id: "EN-101",
      engineerId: "ENG-01",
      kind: "materialRequests",
      recordId: "MR-031",
      title: "Material request MR-031 pending fulfillment on PR-101",
      date: day(-1),
      unread: true,
    },
    {
      id: "EN-102",
      engineerId: "ENG-01",
      kind: "inspections",
      recordId: "SI-014",
      title: "Scheduled inspection SI-014 · East Cairo",
      date: day(),
      unread: true,
    },
    {
      id: "EN-103",
      engineerId: "ENG-02",
      kind: "tasks",
      recordId: "TSK-101",
      title: "Supervised task TSK-101 is overdue on PR-101",
      date: day(),
      unread: true,
    },
    {
      id: "EN-104",
      engineerId: "ENG-02",
      kind: "inspections",
      recordId: "SI-017",
      title: "Scheduled inspection SI-017 · New Cairo",
      date: day(),
      unread: false,
    },
  ];

  return {
    projects,
    tasks,
    stocks,
    materialRequests,
    surplusDeclarations,
    incomingTransfers,
    inspections,
    progressReports,
    conversations: [...adminThreads, ...siteDemoThreads],
    notifications,
    preferences: {},
  };
}
