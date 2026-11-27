// This file enforces schema-aligned 0..1 Worker task scope and direct supervisor messaging.
import { day } from "../admin/demoData.js";
import { groupMessagesIntoThreads, mapProjectTaskDto } from "../../services/api/mappers.js";
import { requirePositiveId, validateMessageInput } from "../../services/schema/waslaSchema.js";
import { staffDirectory, workerAccounts } from "./demoData.js";

function immutableView(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  Object.values(value).forEach(immutableView);
  return Object.freeze(value);
}

function nextIntId(rows) {
  return rows.reduce((max, row) => Math.max(max, Number(row.id ?? 0)), 0) + 1;
}

function directoryMap(workers = workerAccounts) {
  const map = new Map();
  for (const eng of staffDirectory) map.set(eng.userId, eng);
  for (const w of workers) map.set(w.userId, w);
  return map;
}

export const workerPolicy = {
  isProjectActive: (project) => Boolean(project && project.status === "In progress"),
  isAssignedTask: (task, worker) => Boolean(task && worker && worker.taskId != null && worker.taskId === task.id),
  isTaskOperational: (task, project, worker) =>
    Boolean(
      workerPolicy.isAssignedTask(task, worker) &&
        workerPolicy.isProjectActive(project) &&
        task.taskStatus !== "Completed" &&
        worker.accStatus === "Active",
    ),
  canStartTask: (task, project, worker) =>
    Boolean(workerPolicy.isTaskOperational(task, project, worker) && task.taskStatus === "Pending"),
};

function requireWorker(workers, workerId) {
  const numericId = Number(workerId);
  const worker = workers.find((entry) => entry.userId === numericId);
  if (!worker) throw Error("This worker account is unavailable.");
  return worker;
}

function allowedRecipientsForWorker(worker, task, project) {
  if (!worker || !task || !project) return [];
  const ids = new Set([task.supervisorEngId, project.leaderEngId].filter(Boolean));
  return staffDirectory.filter((person) => ids.has(person.userId));
}

export function workerView(state, workerId, today = day()) {
  const worker = structuredClone(requireWorker(state.workers, workerId));
  const dir = directoryMap(state.workers);
  const rawTask = worker.taskId != null ? state.tasks.find((t) => t.id === worker.taskId) ?? null : null;
  const project = rawTask ? state.projects.find((p) => p.id === rawTask.projectId) ?? null : null;
  const supervisor = rawTask ? dir.get(rawTask.supervisorEngId) ?? null : null;
  const mainEngineer = project ? dir.get(project.leaderEngId) ?? null : null;

  const assignedTask = rawTask
    ? {
        ...mapProjectTaskDto(rawTask, { workers: state.workers, today }),
        status: rawTask.taskStatus,
        assignmentDate: worker.assignmentDate,
        supervisorName: supervisor?.name ?? "—",
        mainEngineerName: mainEngineer?.name ?? "—",
        projectName: project?.name ?? `PR-${rawTask.projectId}`,
        projectRef: project?.displayRef ?? `PR-${rawTask.projectId}`,
        projectLocation: project?.location ?? "—",
        projectStatus: project?.status ?? "—",
      }
    : null;

  const projectContext = project
    ? {
        id: project.id,
        displayRef: project.displayRef ?? `PR-${project.id}`,
        name: project.name,
        location: project.location,
        status: project.status,
        leaderEngId: project.leaderEngId,
        mainEngineerName: mainEngineer?.name ?? "—",
      }
    : null;

  const recipients = allowedRecipientsForWorker(worker, rawTask, project);
  const allowedIds = new Set(recipients.map((r) => r.userId));
  const visibleMessages = state.messages.filter(
    (m) =>
      (m.senderId === worker.userId && allowedIds.has(m.recipientId)) ||
      (m.recipientId === worker.userId && allowedIds.has(m.senderId)),
  );
  const conversations = groupMessagesIntoThreads(visibleMessages, worker.userId, dir);

  const activityItems = [
    ...(assignedTask && assignedTask.isOverdue
      ? [{
          id: `wrk-act-t-${assignedTask.id}`,
          kind: "tasks",
          recordId: assignedTask.id,
          title: `${assignedTask.displayRef} overdue · ${assignedTask.name}`,
          date: assignedTask.deadlineDate,
        }]
      : assignedTask && workerPolicy.isTaskOperational(assignedTask, projectContext, worker)
        ? [{
            id: `wrk-act-t-${assignedTask.id}`,
            kind: "tasks",
            recordId: assignedTask.id,
            title: `${assignedTask.displayRef} active (${assignedTask.taskStatus}) · ${assignedTask.name}`,
            date: assignedTask.deadlineDate,
          }]
        : []),
    ...conversations.slice(0, 3).map((thread) => ({
      id: `wrk-act-m-${thread.id}`,
      kind: "conversations",
      recordId: thread.id,
      title: `${thread.title} · ${thread.contact}`,
      date: String(thread.lastSentTime).slice(0, 10),
    })),
  ];

  return immutableView({
    worker,
    assignedTask,
    tasks: assignedTask ? [assignedTask] : [],
    projectContext,
    projectContexts: projectContext ? { [projectContext.id]: projectContext } : {},
    recipients: structuredClone(recipients),
    conversations,
    activityItems,
    isReadOnly: !workerPolicy.isTaskOperational(rawTask, project, worker),
  });
}

function resolveRecipientId(id, values, conversations) {
  if (values?.recipientId != null && values.recipientId !== "") return Number(values.recipientId);
  if (typeof id === "string" && id.startsWith("THREAD-")) return Number(id.slice("THREAD-".length));
  const found = conversations.find((t) => t.id === id);
  return found ? found.counterpartyId : Number(id);
}

export function updateWorkerDemo(state, workerId, { action, id, values = {} }) {
  const worker = requireWorker(state.workers, workerId);
  const dir = directoryMap(state.workers);
  const rawTask = worker.taskId != null ? state.tasks.find((t) => t.id === worker.taskId) ?? null : null;
  const project = rawTask ? state.projects.find((p) => p.id === rawTask.projectId) ?? null : null;

  switch (action) {
    case "startTask": {
      const targetId = requirePositiveId(id ?? rawTask?.id, "Assigned task");
      if (!rawTask || rawTask.id !== targetId || !workerPolicy.isAssignedTask(rawTask, worker)) {
        throw Error("This task is not assigned to your worker account.");
      }
      if (!workerPolicy.canStartTask(rawTask, project, worker)) {
        throw Error("Only a Pending assigned task on an active project can be started.");
      }
      return {
        ...state,
        tasks: state.tasks.map((t) => (t.id === targetId ? { ...t, taskStatus: "In progress" } : t)),
      };
    }

    case "message": {
      const recipients = allowedRecipientsForWorker(worker, rawTask, project);
      const conversations = groupMessagesIntoThreads(state.messages, worker.userId, dir);
      const recipientId = resolveRecipientId(id, values, conversations);
      if (!recipients.some((r) => r.userId === recipientId)) {
        throw Error("Workers can only message the assigned Task Supervisor or Project Main Engineer.");
      }
      const clean = validateMessageInput({
        senderId: worker.userId,
        recipientId,
        subject: values.subject,
        body: values.text ?? values.body,
      });
      const created = {
        id: nextIntId(state.messages),
        subject: clean.subject,
        body: clean.body,
        sentTime: new Date().toISOString().slice(0, 19) + "Z",
        senderId: clean.senderId,
        recipientId: clean.recipientId,
      };
      return { ...state, messages: [...state.messages, created] };
    }

    case "completeTask":
      throw Error("Only the assigned Task Supervisor or Main Engineer can mark a task Completed.");

    case "submitWorkUpdate":
    case "reportObstacle":
    case "submitCompletionRequest":
      throw Error("This workflow has no backing table in the approved schema. Notify your Task Supervisor via Messages instead.");

    default:
      throw Error("This action is unavailable for worker accounts.");
  }
}
