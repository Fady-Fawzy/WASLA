// This file enforces schema-aligned Engineer scopes, single Worker.Task_ID assignment and mutations.
import { day } from "../admin/demoData.js";
import {
  deriveDisplayRef,
  groupMessagesIntoThreads,
  mapComplaintDto,
  mapProjectDto,
  mapProjectMaterialRequestDto,
  mapProjectStockDto,
  mapProjectTaskDto,
  mapSiteInspectionDto,
} from "../../services/api/mappers.js";
import {
  optionalString,
  requireNonNegativeNumber,
  requirePositiveId,
  validateComplaintInput,
  validateMessageInput,
  validateProjectMaterialRequestInput,
  validateProjectStockConsumption,
  validateProjectTaskInput,
  TASK_STATUSES,
  validateWorkerTaskAssignment,
} from "../../services/schema/waslaSchema.js";
import { engineerAccounts, materialsCatalog, staffDirectory } from "./demoData.js";

export const taskStatuses = TASK_STATUSES;
export const pmrPriorities = ["Low", "Normal", "High", "Urgent"];

function nextIntId(rows) {
  return rows.reduce((max, row) => Math.max(max, Number(row.id ?? 0)), 0) + 1;
}

function buildDirectoryMap(workers = []) {
  const map = new Map();
  for (const person of staffDirectory) map.set(person.userId, person);
  for (const w of workers) map.set(w.userId, w);
  return map;
}

export const engineerPolicy = {
  isProjectActive: (project) => Boolean(project && project.status === "In progress"),
  isMainEngineer: (project, engineerId) => Boolean(project && project.leaderEngId === engineerId),
  canManageProject: (project, engineerId) =>
    Boolean(engineerPolicy.isMainEngineer(project, engineerId) && engineerPolicy.isProjectActive(project)),
  canUpdateTask: (task, project, engineerId) =>
    Boolean(
      task &&
        project &&
        engineerPolicy.isProjectActive(project) &&
        (task.supervisorEngId === engineerId || project.leaderEngId === engineerId),
    ),
  canReassignWorker: (project, engineerId) => Boolean(engineerPolicy.canManageProject(project, engineerId)),
  canViewInspection: (inspection, engineerId, project) =>
    Boolean(
      inspection &&
        inspection.projectId != null &&
        (inspection.condEngineerId === engineerId || engineerPolicy.isMainEngineer(project, engineerId)),
    ),
  // A visit booked from a work request has no project yet (it comes before the quotation), so only a
  // linked project has to be active, as the backend checks.
  canCompleteInspection: (inspection, engineerId, project) =>
    Boolean(
      inspection &&
        inspection.condEngineerId === engineerId &&
        (inspection.status === "Scheduled" || inspection.status === "In progress") &&
        (inspection.projectId == null || engineerPolicy.isProjectActive(project)),
    ),
};

function requireEngineer(engineerId) {
  const engineer = engineerAccounts.find((entry) => entry.userId === engineerId);
  if (!engineer) throw Error("This engineer account is unavailable.");
  return engineer;
}

function immutableView(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  Object.values(value).forEach(immutableView);
  return Object.freeze(value);
}

export function engineerView(state, engineerId, today = day()) {
  const engineer = structuredClone(requireEngineer(engineerId));
  const directory = buildDirectoryMap(state.workers);
  const materialsByCode = Object.fromEntries(materialsCatalog.map((m) => [m.code, m]));

  const assignedProjects = state.projects
    .filter((p) => engineerPolicy.isMainEngineer(p, engineerId))
    .map((p) => ({
      ...mapProjectDto(p),
      clientName: p.clientName ?? null,
    }));
  const assignedProjectIds = new Set(assignedProjects.map((p) => p.id));

  const tasks = state.tasks
    .filter((t) => assignedProjectIds.has(t.projectId) || t.supervisorEngId === engineerId)
    .map((t) => {
      const mapped = mapProjectTaskDto(t, { workers: state.workers, today });
      return {
        ...mapped,
        status: mapped.taskStatus,
        supervisorName: directory.get(mapped.supervisorEngId)?.name ?? "—",
        scopeRole: assignedProjectIds.has(mapped.projectId) ? "Main engineer" : "Task supervisor",
      };
    });

  const taskContextProjects = {};
  for (const t of tasks) {
    if (assignedProjectIds.has(t.projectId) || taskContextProjects[t.projectId]) continue;
    const proj = state.projects.find((p) => p.id === t.projectId);
    if (proj) {
      taskContextProjects[proj.id] = {
        id: proj.id,
        displayRef: proj.displayRef ?? deriveDisplayRef("PR", proj.id),
        name: proj.name,
        location: proj.location,
        status: proj.status,
        leaderEngId: proj.leaderEngId,
        mainEngineerName: directory.get(proj.leaderEngId)?.name ?? "—",
      };
    }
  }

  const inspections = state.inspections
    .map((si) => mapSiteInspectionDto(si))
    .filter((si) => {
      const proj = state.projects.find((p) => p.id === si.projectId);
      return engineerPolicy.canViewInspection(si, engineerId, proj);
    })
    .map((si) => {
      const proj = state.projects.find((p) => p.id === si.projectId);
      return {
        ...si,
        projectName: proj?.name ?? (si.projectId == null ? "No project yet" : deriveDisplayRef("PR", si.projectId)),
        location: proj?.location ?? "—",
        conductorName: directory.get(si.condEngineerId)?.name ?? "—",
      };
    });

  const stocks = state.stocks
    .filter((s) => assignedProjectIds.has(s.projectId))
    .map((s) => {
      const mapped = mapProjectStockDto(s);
      const mat = materialsByCode[mapped.materialCode];
      return {
        ...mapped,
        materialName: mat?.name ?? mapped.materialCode,
        unit: mat?.unitOfMeasure ?? "",
      };
    });

  const materialRequests = state.materialRequests
    .filter((r) => assignedProjectIds.has(r.projectId))
    .map((r) => mapProjectMaterialRequestDto(r));

  const visibleTaskIds = new Set(tasks.map((t) => t.id));
  const crew = state.workers
    .filter((w) => w.accStatus === "Active" && (assignedProjectIds.size > 0 ? (w.taskId == null || visibleTaskIds.has(w.taskId)) : visibleTaskIds.has(w.taskId)))
    .map((w) => structuredClone(w));

  const conversations = groupMessagesIntoThreads(state.messages, engineerId, directory);
  const recipients = [
    ...staffDirectory.filter((s) => s.userId !== engineerId),
    ...state.workers.filter((w) => w.accStatus === "Active"),
  ];

  // Derive read-only activity summary directly from SQL entities (no Notification table in schema.txt).
  const activityItems = [
    ...tasks
      .filter((t) => t.isOverdue)
      .map((t) => ({ id: `eng-act-t-${t.id}`, kind: "tasks", recordId: t.id, title: `${t.displayRef} overdue · ${t.name}`, date: t.deadlineDate })),
    ...inspections
      .filter((i) => i.status !== "Completed")
      .map((i) => ({ id: `eng-act-i-${i.id}`, kind: "inspections", recordId: i.id, title: `${i.displayRef} scheduled inspection`, date: i.date })),
    ...materialRequests
      .filter((r) => r.status === "Pending")
      .map((r) => ({ id: `eng-act-r-${r.id}`, kind: "materialRequests", recordId: r.id, title: `${r.displayRef} pending review`, date: r.date })),
  ].sort((a, b) => String(b.date).localeCompare(String(a.date)));

  return immutableView({
    engineer,
    assignedProjects,
    taskContextProjects,
    tasks,
    inspections,
    stocks,
    materials: structuredClone(materialsCatalog),
    materialRequests,
    crew,
    conversations,
    recipients,
    complaints: (state.complaints ?? []).filter((c) => c.compUserId === engineerId).map((c) => mapComplaintDto(c)),
    activityItems,
    workers: structuredClone(state.workers),
    engineers: structuredClone(engineerAccounts),
  });
}

function resolveRecipientId(id, values, conversations) {
  if (values?.recipientId != null && values.recipientId !== "") return Number(values.recipientId);
  if (typeof id === "string" && id.startsWith("THREAD-")) return Number(id.slice("THREAD-".length));
  const found = conversations.find((t) => t.id === id);
  return found ? found.counterpartyId : Number(id);
}

export function updateEngineerDemo(state, engineerId, { action, id, values = {} }) {
  requireEngineer(engineerId);
  const directory = buildDirectoryMap(state.workers);
  const findProject = (projectId) => state.projects.find((p) => p.id === Number(projectId));

  const requireManagedProject = (projectId) => {
    const project = findProject(projectId);
    if (!project || !engineerPolicy.isMainEngineer(project, engineerId)) {
      throw Error("Only the assigned Main Engineer can manage operations for this project.");
    }
    if (!engineerPolicy.isProjectActive(project)) {
      throw Error(`Project ${deriveDisplayRef("PR", project.id)} is ${project.status} and is read-only.`);
    }
    return project;
  };

  switch (action) {
    case "completeInspection": {
      const siId = requirePositiveId(id, "Site inspection");
      const inspection = state.inspections.find((si) => si.id === siId);
      const project = inspection ? findProject(inspection.projectId) : null;
      if (!engineerPolicy.canCompleteInspection(inspection, engineerId, project)) {
        throw Error("This inspection is unavailable for completion in your scope.");
      }
      const notes = optionalString(values.notes, "Inspection notes");
      const estimatedCost = requireNonNegativeNumber(values.estimatedCost ?? inspection.estimatedCost, "Estimated cost");
      return {
        ...state,
        inspections: state.inspections.map((si) =>
          si.id === siId ? { ...si, status: "Completed", notes, estimatedCost } : si,
        ),
      };
    }

    case "requestInspectionReschedule":
      throw Error("Inspection reschedule proposals are unsupported; update scheduled dates only with Administration approval.");

    case "createTask": {
      const project = requireManagedProject(values.projectId ?? values.project);
      const supervisorId = Number(values.supervisorEngId || engineerId);
      if (!engineerAccounts.some((e) => e.userId === supervisorId)) {
        throw Error("Choose a valid Engineer as Task Supervisor.");
      }
      const clean = validateProjectTaskInput({
        projectId: project.id,
        name: values.name,
        description: values.description,
        startDate: values.startDate ?? day(),
        deadlineDate: values.deadlineDate ?? values.due,
        supervisorEngId: supervisorId,
        taskStatus: "In progress",
      });
      const newTaskId = nextIntId(state.tasks);
      const newTask = {
        id: newTaskId,
        displayRef: `PT-${newTaskId}`,
        projectId: clean.projectId,
        name: clean.name,
        description: clean.description,
        startDate: clean.startDate,
        deadlineDate: clean.deadlineDate,
        taskStatus: clean.taskStatus,
        supervisorEngId: clean.supervisorEngId,
      };

      let nextWorkers = state.workers;
      if (values.workerUserId != null && values.workerUserId !== "") {
        const wId = requirePositiveId(values.workerUserId, "Worker");
        const target = state.workers.find((w) => w.userId === wId);
        if (!target) throw Error("Worker not found.");
        const assignment = validateWorkerTaskAssignment(
          { taskId: newTaskId, assignmentDate: day() },
          target,
        );
        nextWorkers = state.workers.map((w) =>
          w.userId === wId
            ? { ...w, taskId: assignment.taskId, assignmentDate: assignment.assignmentDate, availability: false }
            : w,
        );
      }

      return { ...state, tasks: [newTask, ...state.tasks], workers: nextWorkers };
    }

    case "updateTask": {
      const taskId = requirePositiveId(id, "Project task");
      const task = state.tasks.find((t) => t.id === taskId);
      const project = task ? findProject(task.projectId) : null;
      if (!engineerPolicy.canUpdateTask(task, project, engineerId)) {
        throw Error("This task cannot be updated in its project's current state or your scope.");
      }
      const nextStatus = values.taskStatus ?? values.status ?? task.taskStatus;
      if (!taskStatuses.includes(nextStatus)) {
        throw Error("Choose a valid task status.");
      }
      const nextDescription = values.description !== undefined
        ? optionalString(values.description, "Task description")
        : task.description;
      return {
        ...state,
        tasks: state.tasks.map((t) =>
          t.id === taskId ? { ...t, taskStatus: nextStatus, description: nextDescription } : t,
        ),
      };
    }

    case "assignWorkerTask": {
      const workerUserId = requirePositiveId(values.workerUserId ?? id, "Worker");
      const worker = state.workers.find((w) => w.userId === workerUserId);
      if (!worker) throw Error("Worker not found.");

      const nextTaskId = values.taskId == null || values.taskId === "" ? null : Number(values.taskId);
      const task = nextTaskId != null ? state.tasks.find((t) => t.id === nextTaskId) : state.tasks.find((t) => t.id === worker.taskId);
      if (nextTaskId != null && !task) throw Error("Target task not found.");
      if (nextTaskId == null && !task) throw Error("Worker is not currently assigned to a task.");
      const project = findProject(task.projectId);
      if (!engineerPolicy.canReassignWorker(project, engineerId)) {
        throw Error("Only the Main Engineer on an active project can assign or release workers.");
      }

      const clean = validateWorkerTaskAssignment(
        { taskId: nextTaskId, assignmentDate: nextTaskId != null ? (values.assignmentDate ?? day()) : null },
        worker,
      );
      return {
        ...state,
        workers: state.workers.map((w) =>
          w.userId === workerUserId
            ? {
                ...w,
                taskId: clean.taskId,
                assignmentDate: clean.assignmentDate,
                availability: clean.taskId == null ? w.accStatus === "Active" : false,
              }
            : w,
        ),
      };
    }

    case "logConsumption": {
      const project = requireManagedProject(values.projectId ?? values.project);
      const code = values.materialCode ?? values.code;
      const stock = state.stocks.find((s) => s.projectId === project.id && s.materialCode === code);
      if (!stock) throw Error("This material is not allocated to the selected project.");
      const clean = validateProjectStockConsumption(
        { projectId: project.id, materialCode: code, delta: values.delta ?? values.qty },
        stock,
      );
      return {
        ...state,
        stocks: state.stocks.map((s) =>
          s === stock ? { ...s, consumedQuantity: clean.consumedQuantity } : s,
        ),
      };
    }

    case "submitMaterialRequest": {
      const project = requireManagedProject(values.projectId ?? values.project);
      const rawItems = Array.isArray(values.items)
        ? values.items
        : values.materialCode
          ? [{ materialCode: values.materialCode, quantity: values.quantity }]
          : [];
      const clean = validateProjectMaterialRequestInput({
        projectId: project.id,
        priority: values.priority ?? "Normal",
        date: values.date ?? day(),
        neededByDate: values.neededByDate ?? values.neededBy,
        notes: values.notes ?? values.reason,
        items: rawItems,
      });
      for (const line of clean.items) {
        if (!materialsCatalog.some((m) => m.code === line.materialCode)) {
          throw Error(`Unknown material code ${line.materialCode}.`);
        }
      }
      const nextId = nextIntId(state.materialRequests);
      return {
        ...state,
        materialRequests: [
          {
            id: nextId,
            displayRef: `PMR-${nextId}`,
            projectId: clean.projectId,
            status: "Pending",
            priority: clean.priority,
            date: clean.date,
            neededByDate: clean.neededByDate,
            notes: clean.notes,
            items: clean.items,
          },
          ...state.materialRequests,
        ],
      };
    }

    case "updateProjectCompletion": {
      const project = requireManagedProject(id ?? values.projectId);
      const pct = requireNonNegativeNumber(values.completionPercent, "Completion percentage");
      if (pct > 100) throw Error("Completion percentage must be between 0 and 100.");
      return {
        ...state,
        projects: state.projects.map((p) =>
          p.id === project.id ? { ...p, completionPercent: Number(pct.toFixed(2)) } : p,
        ),
      };
    }

    case "requestWorkers": {
      const taskId = requirePositiveId(id, "Project task");
      const task = state.tasks.find((t) => t.id === taskId);
      const project = task ? findProject(task.projectId) : null;
      if (!engineerPolicy.canUpdateTask(task, project, engineerId) || task.taskStatus === "Completed") {
        throw Error("Workers can only be requested for an open task you lead or supervise.");
      }
      const count = Number(values.count);
      if (!Number.isInteger(count) || count < 1 || count > 50) throw Error("Ask for between 1 and 50 workers.");
      const details = [`Please assign ${count} more worker(s) to "${task.name}".`, values.skills && `Skills: ${values.skills}`, values.notes && `Notes: ${values.notes}`].filter(Boolean).join("\n");
      const clean = validateMessageInput({
        senderId: engineerId,
        recipientId: staffDirectory[0].userId,
        subject: `Worker request - ${task.name} (${count})`,
        body: details,
      });
      const nextMsg = { id: nextIntId(state.messages), subject: clean.subject, body: clean.body, sentTime: new Date().toISOString().slice(0, 19) + "Z", senderId: clean.senderId, recipientId: clean.recipientId };
      return { ...state, messages: [...state.messages, nextMsg] };
    }

    case "complaint": {
      const clean = validateComplaintInput({ compUserId: engineerId, subject: values.subject, body: values.body });
      const complaints = state.complaints ?? [];
      const nextId = nextIntId(complaints);
      return {
        ...state,
        complaints: [
          {
            id: nextId,
            displayRef: `CMP-${String(nextId).padStart(2, "0")}`,
            subject: clean.subject,
            body: clean.body,
            sentDate: new Date().toISOString().slice(0, 19) + "Z",
            status: "Open",
            compUserId: clean.compUserId,
          },
          ...complaints,
        ],
      };
    }

    case "declareSurplus":
      throw Error("Material surplus declarations are not supported in the approved database schema.");

    case "submitProgressReport":
      throw Error("Daily progress report history tables do not exist in WASLA_DB; update Project.Pcompletion_percent directly.");

    case "message": {
      const conversations = groupMessagesIntoThreads(state.messages, engineerId, directory);
      const recipientId = resolveRecipientId(id, values, conversations);
      if (!directory.has(recipientId)) throw Error("Choose a valid WASLA recipient.");
      const clean = validateMessageInput({
        senderId: engineerId,
        recipientId,
        subject: values.subject,
        body: values.text ?? values.body,
      });
      const nextMsg = {
        id: nextIntId(state.messages),
        subject: clean.subject,
        body: clean.body,
        sentTime: new Date().toISOString().slice(0, 19) + "Z",
        senderId: clean.senderId,
        recipientId: clean.recipientId,
      };
      return { ...state, messages: [...state.messages, nextMsg] };
    }

    default:
      throw Error("This action is unavailable.");
  }
}
