// This file seeds isolated Worker demo records from the shared Admin source.
import { day, projects as sharedProjects, staff, tasks as sharedTasks } from "../admin/demoData.js";
import { demoStaffId, demoTaskId } from "../../services/demoIdentities.js";

export const obstacleCategories = [
  "Site access",
  "Material shortage",
  "Equipment / tools",
  "Safety",
  "Technical clarification",
];

export const obstacleSeverities = ["Normal", "High"];

export const workers = staff
  .filter((member) => member.role === "Worker")
  .map((member) => ({
    id: demoStaffId(member),
    name: member.name,
    role: member.role,
    specialty: member.specialty,
    years: member.years,
    available: member.available,
    initials: member.name
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part[0])
      .join("")
      .toUpperCase(),
  }));

export function createWorkerDemo(source = { projects: sharedProjects, tasks: sharedTasks }) {
  const projects = source.projects.map((project) => ({
    id: project.id,
    name: project.name,
    location: project.location,
    status: project.status,
    mainEngineer: project.engineer,
  }));

  const tasks = source.tasks.map((task) => ({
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

  const conversations = [
    {
      id: "WRK-CM-1",
      title: "East Cairo Residences · Supervisor Omar Sami (Demo)",
      participants: ["Tarek Zaki", "Omar Sami"],
      role: "Main engineer / Supervisor",
      projectId: "PR-101",
      taskId: "TSK-102",
      unreadBy: { "Tarek Zaki": true, "Omar Sami": false },
      messages: [
        {
          id: "WRK-CM-1-0",
          author: "Omar Sami",
          date: day() + "T09:15:00",
          text: "Confirm formwork bracing readiness on the podium grid before we schedule the pour.",
        },
      ],
    },
    {
      id: "WRK-CM-2",
      title: "East Cairo Residences · Task supervision (Demo)",
      participants: ["Tarek Zaki", "Lina Ali"],
      role: "Task supervisor",
      projectId: "PR-101",
      taskId: "TSK-101",
      unreadBy: { "Tarek Zaki": false, "Lina Ali": false },
      messages: [
        {
          id: "WRK-CM-2-0",
          author: "Lina Ali",
          date: day(-1) + "T11:00:00",
          text: "Post a work update or flag any blockers before submitting slab reinforcement for inspection.",
        },
      ],
    },
    {
      id: "WRK-CM-3",
      title: "Delta Logistics Hub · Supervisor Lina Ali (Demo)",
      participants: ["Mona Galal", "Lina Ali"],
      role: "Main engineer / Supervisor",
      projectId: "PR-102",
      taskId: "TSK-103",
      unreadBy: { "Mona Galal": true, "Lina Ali": false },
      messages: [
        {
          id: "WRK-CM-3-0",
          author: "Lina Ali",
          date: day() + "T10:30:00",
          text: "Loading bay finish samples are staged for your site check.",
        },
      ],
    },
    {
      id: "WRK-CM-4",
      title: "Palm Court Villa · On hold notice (Demo)",
      participants: ["Mona Galal", "Omar Sami"],
      role: "Main engineer / Supervisor",
      projectId: "PR-103",
      taskId: "TSK-104",
      unreadBy: { "Mona Galal": false, "Omar Sami": false },
      messages: [
        {
          id: "WRK-CM-4-0",
          author: "Omar Sami",
          date: day(-2) + "T13:00:00",
          text: "Palm Court Villa is currently On hold. Wait for administrator reactivation before resuming stair landing work.",
        },
      ],
    },
  ];

  const notifications = [
    {
      id: "WN-101",
      workerId: "WRK-01",
      kind: "tasks",
      recordId: "TSK-101",
      title: "Assigned task TSK-101 is overdue on PR-101",
      date: day(),
      unread: true,
    },
    {
      id: "WN-102",
      workerId: "WRK-01",
      kind: "conversations",
      recordId: "WRK-CM-1",
      title: "Supervisor message from Omar Sami",
      date: day(),
      unread: true,
    },
    {
      id: "WN-103",
      workerId: "WRK-02",
      kind: "tasks",
      recordId: "TSK-103",
      title: "Active task TSK-103 scheduled on PR-102",
      date: day(),
      unread: true,
    },
    {
      id: "WN-104",
      workerId: "WRK-02",
      kind: "tasks",
      recordId: "TSK-104",
      title: "Task TSK-104 is paused while PR-103 is On hold",
      date: day(-2),
      unread: false,
    },
  ];

  return {
    projects,
    tasks,
    completionRequests: [],
    workUpdates: [],
    obstacles: [],
    conversations,
    notifications,
    preferences: {},
  };
}
