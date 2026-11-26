// This file enforces Engineer permissions and applies isolated local demo commands.
import { day, materials } from "../admin/demoData.js";
import { available } from "../admin/operations.js";
import { engineers, workers } from "./demoData.js";

export const inspectionResults = ["Suitable", "Needs follow-up", "Hold"];
export const taskStatuses = ["Pending", "In progress", "Completed"];

export const engineerPolicy = {
  isProjectActive: (project) => Boolean(project && project.status === "In progress"),
  isMainEngineer: (project, engineerName) => Boolean(project && project.engineer === engineerName),
  canManageProject: (project, engineerName) =>
    Boolean(engineerPolicy.isMainEngineer(project, engineerName) && engineerPolicy.isProjectActive(project)),
  canUpdateTask: (task, project, engineerName) =>
    Boolean(task && project && engineerPolicy.isProjectActive(project) && (task.supervisor === engineerName || project.engineer === engineerName)),
  canReassignTask: (task, project, engineerName) =>
    Boolean(task && engineerPolicy.canManageProject(project, engineerName)),
  canViewInspection: (inspection, engineerName, project) =>
    Boolean(inspection && inspection.engineer === engineerName &&
      (inspection.projectId == null || engineerPolicy.isMainEngineer(project, engineerName))),
  canManageInspection: (inspection, engineerName, project) =>
    Boolean(engineerPolicy.canViewInspection(inspection, engineerName, project) &&
      inspection.status !== "Completed" &&
      (inspection.projectId == null || engineerPolicy.canManageProject(project, engineerName))),
};

function requireEngineer(engineerId) {
  const engineer = engineers.find((entry) => entry.id === engineerId);
  if (!engineer) throw Error("This engineer profile is unavailable in the demo workspace.");
  return engineer;
}

function required(value, message) {
  if (typeof value !== "string" || !value.trim()) throw Error(message);
  return value.trim();
}

function requireDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value))) {
    throw Error("Enter a valid date.");
  }
  if (new Date(value).toISOString().slice(0, 10) !== value) throw Error("Enter a valid date.");
  return value;
}


export function stockAllowance(state, stock) {
  if (!stock) throw Error("Invalid inventory: stock record is missing.");
  const quantities = [stock.allocated, stock.consumed, stock.reserved, stock.surplus];
  if (quantities.some(q => typeof q !== "number" || !Number.isFinite(q) || q < 0)) {
    throw Error("Invalid inventory: stock quantities must be finite and non-negative.");
  }
  const pending = state.surplusDeclarations.filter(r =>
    r.project === stock.site && r.code === stock.code && ["Pending review", "Pending"].includes(r.status));
  if (pending.some(r => typeof r.qty !== "number" || !Number.isFinite(r.qty) || r.qty <= 0)) {
    throw Error("Invalid inventory: pending surplus quantity.");
  }
  const balance = available(stock);
  const protectedQuantity = stock.surplus + pending.reduce((sum, r) => sum + r.qty, 0);
  if (balance < 0 || protectedQuantity > balance) throw Error("Invalid inventory: protected surplus exceeds available stock.");
  return balance - protectedQuantity;
}

export function notificationTarget(data, notice) {
  const collections = {projects: data.assignedProjects, tasks: data.tasks, inspections: data.inspections,
    materialRequests: data.materialRequests, surplus: data.surplusDeclarations, transfers: data.incomingTransfers,
    reports: data.progressReports, conversations: data.conversations, materials: data.stocks};
  return collections[notice.kind]?.find(r =>
    (notice.kind === "materials" ? r.site + ":" + r.code : r.id) === notice.recordId) ?? null;
}

function numeric(value, label) {
  if (!["string", "number"].includes(typeof value) || (typeof value === "string" && !value.trim()) ||
    !Number.isFinite(Number(value))) throw Error("Enter a valid " + label + ".");
  return Number(value);
}

// Freeze only view records. Immutable command results retain structural sharing.
function immutableView(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value) ||
      (typeof File !== "undefined" && value instanceof File)) return value;
  Object.values(value).forEach(immutableView);
  return Object.freeze(value);
}

export function engineerView(state, engineerId) {
  const engineer = structuredClone(requireEngineer(engineerId));
  state.stocks.forEach(stock => stockAllowance(state, stock));
  const assignedProjects = state.projects.filter((project) => engineerPolicy.isMainEngineer(project, engineer.name));
  const assignedIds = new Set(assignedProjects.map((project) => project.id));

  const tasks = state.tasks
    .filter((task) => assignedIds.has(task.project) || task.supervisor === engineer.name)
    .map((task) => ({
      ...task,
      scopeRole: assignedIds.has(task.project) ? "Main engineer" : "Task supervisor",
    }));

  const taskContextProjects = {};
  for (const task of tasks) {
    if (assignedIds.has(task.project) || taskContextProjects[task.project]) continue;
    const project = state.projects.find((item) => item.id === task.project);
    if (project) {
      taskContextProjects[project.id] = {
        id: project.id,
        name: project.name,
        location: project.location,
        status: project.status,
        mainEngineer: project.engineer,
      };
    }
  }

  const inspections = state.inspections.filter((item) => engineerPolicy.canViewInspection(item, engineer.name, state.projects.find(p => p.id === item.projectId)));
  const stocks = state.stocks.filter((item) => assignedIds.has(item.site));
  const materialRequests = state.materialRequests.filter((item) => assignedIds.has(item.project));
  const surplusDeclarations = state.surplusDeclarations.filter((item) => assignedIds.has(item.project));
  const incomingTransfers = state.incomingTransfers.filter((item) => assignedIds.has(item.to));
  const progressReports = state.progressReports.filter((item) => assignedIds.has(item.projectId));

  const conversations = state.conversations
    .filter((thread) => thread.participants.includes(engineer.name))
    .map((thread) => {
      const contact = thread.participants.find((name) => name !== engineer.name) ?? "WASLA";
      return {
        ...thread,
        contact,
        unread: Boolean(thread.unreadBy?.[engineer.name]),
        messages: thread.messages.map((msg) => ({
          ...msg,
          receive: msg.author !== engineer.name,
        })),
      };
    });

  const visibleWorkerNames = new Set(tasks.map((task) => task.worker));
  const crew = workers.filter((worker) => visibleWorkerNames.has(worker.name)).map(worker => ({ ...worker }));
  const notifications = state.notifications.filter((item) => item.engineerId === engineerId);

  return immutableView({
    engineer,
    assignedProjects,
    taskContextProjects,
    tasks,
    inspections,
    stocks,
    materialRequests,
    surplusDeclarations,
    incomingTransfers,
    progressReports,
    conversations,
    crew,
    notifications,
  });
}

const activityForAction = {
  submitInspectionReport: ["inspections", "Inspection report submitted"],
  requestInspectionReschedule: ["inspections", "Inspection date adjustment proposed"],
  createTask: ["tasks", "Site task created"],
  updateTask: ["tasks", "Task updated"],
  logConsumption: ["materials", "Site material consumption logged"],
  submitMaterialRequest: ["materialRequests", "Material request submitted for review"],
  declareSurplus: ["surplus", "Material surplus declared for review"],
  submitProgressReport: ["reports", "Daily progress report submitted"],
  message: ["conversations", "Message sent"],
};

export function updateEngineerDemo(state, engineerId, command) {
  const engineer = requireEngineer(engineerId);
  state.stocks.forEach(stock => stockAllowance(state, stock));
  const next = applyEngineerAction(state, engineer, command);
  const activity = activityForAction[command.action];
  if (!activity) return next;

  const [kind, label] = activity;
  const recordId = command.id ?? next._lastCreatedId ?? "";
  const cleanState = { ...next };
  delete cleanState._lastCreatedId;
  return {
    ...cleanState,
    notifications: [
      {
        id: "EN-" + (200 + cleanState.notifications.length),
        engineerId,
        kind,
        recordId,
        title: recordId ? `${label} · ${recordId}` : label,
        date: day(),
        unread: false,
      },
      ...cleanState.notifications,
    ],
  };
}

function applyEngineerAction(state, engineer, { action, id, values = {} }) {
  const findProject = (projectId) => state.projects.find((project) => project.id === projectId);
  const requireManagedProject = (projectId) => {
    const project = findProject(projectId);
    if (!project || !engineerPolicy.isMainEngineer(project, engineer.name)) {
      throw Error("Only the assigned Main Engineer can manage operations for this project.");
    }
    if (!engineerPolicy.isProjectActive(project)) {
      throw Error(`Project ${project.id} is ${project.status} and is read-only until reactivated by an administrator.`);
    }
    return project;
  };

  switch (action) {
    case "submitInspectionReport": {
      const inspection = state.inspections.find((item) => item.id === id && item.engineer === engineer.name);
      if (!engineerPolicy.canManageInspection(inspection, engineer.name, findProject(inspection?.projectId))) {
        throw Error("This inspection is unavailable for reporting.");
      }
      if (!inspectionResults.includes(values.result)) {
        throw Error("Select an inspection result.");
      }
      const summary = required(values.summary, "Enter a technical inspection summary.");
      return {
        ...state,
        inspections: state.inspections.map((item) =>
          item === inspection ? { ...item, status: "Completed", result: values.result, summary } : item,
        ),
      };
    }

    case "requestInspectionReschedule": {
      const inspection = state.inspections.find((item) => item.id === id && item.engineer === engineer.name);
      if (!engineerPolicy.canManageInspection(inspection, engineer.name, findProject(inspection?.projectId))) {
        throw Error("This inspection can no longer be rescheduled.");
      }
      const requestedDate = requireDate(values.requestedDate);
      return {
        ...state,
        inspections: state.inspections.map((item) => (item === inspection ? { ...item, requestedDate } : item)),
      };
    }

    case "createTask": {
      const project = requireManagedProject(values.project);
      const name = required(values.name, "Enter a task title.");
      const workerName = required(values.worker, "Assign a worker from the site crew.");
      if (!workers.some((worker) => worker.name === workerName)) {
        throw Error("Choose a valid worker from the directory.");
      }
      const due = requireDate(values.due);
      const priority = values.priority === "High" ? "High" : "Normal";
      const notes = typeof values.notes === "string" ? values.notes.trim() : "";
      const newId = "TSK-" + (200 + state.tasks.length);
      const newTask = {
        id: newId,
        project: project.id,
        name,
        supervisor: engineer.name,
        worker: workerName,
        due,
        assigned: day(),
        done: false,
        status: "Pending",
        priority,
        notes,
      };
      return {
        ...state,
        _lastCreatedId: newId,
        tasks: [newTask, ...state.tasks],
      };
    }

    case "updateTask": {
      const task = state.tasks.find((item) => item.id === id);
      const project = task ? findProject(task.project) : null;
      if (!engineerPolicy.canUpdateTask(task, project, engineer.name)) {
        throw Error("This task cannot be updated in its project's current state or your assigned role.");
      }
      const nextStatus = values.status ?? task.status;
      if (!taskStatuses.includes(nextStatus)) {
        throw Error("Choose a valid task status.");
      }
      let nextWorker = task.worker;
      if (values.worker && values.worker !== task.worker) {
        if (!engineerPolicy.canReassignTask(task, project, engineer.name)) {
          throw Error("Only the Main Engineer can reassign workers on this project.");
        }
        if (!workers.some((worker) => worker.name === values.worker)) {
          throw Error("Choose a valid worker from the directory.");
        }
        nextWorker = values.worker;
      }
      const nextNotes = typeof values.notes === "string" ? values.notes.trim() : task.notes;
      return {
        ...state,
        tasks: state.tasks.map((item) =>
          item === task
            ? { ...item, status: nextStatus, done: nextStatus === "Completed", worker: nextWorker, notes: nextNotes }
            : item,
        ),
      };
    }

    case "logConsumption": {
      const project = requireManagedProject(values.project);
      const stock = state.stocks.find((item) => item.site === project.id && item.code === values.code);
      if (!stock) throw Error("This material is not allocated to the selected project.");
      const qty = numeric(values.qty, "quantity");
      if (!Number.isFinite(qty) || qty <= 0) throw Error("Enter a positive consumed quantity.");
      const consumable = stockAllowance(state, stock);
      if (qty > consumable) {
        throw Error(`Consumed quantity cannot exceed unprotected site stock (${consumable}).`);
      }
      return {
        ...state,
        _lastCreatedId: `${project.id}:${stock.code}`,
        stocks: state.stocks.map((item) => (item === stock ? { ...item, consumed: item.consumed + qty } : item)),
      };
    }

    case "submitMaterialRequest": {
      const project = requireManagedProject(values.project);
      if (!materials.some((item) => item.code === values.code)) {
        throw Error("Choose a valid material.");
      }
      const qty = numeric(values.qty, "quantity");
      if (!Number.isFinite(qty) || qty <= 0) throw Error("Enter a positive requested quantity.");
      const neededBy = requireDate(values.neededBy);
      const reason = required(values.reason, "Provide a reason for the material request.");
      const newId = "MR-" + (200 + state.materialRequests.length);
      return {
        ...state,
        _lastCreatedId: newId,
        materialRequests: [
          {
            id: newId,
            project: project.id,
            code: values.code,
            qty,
            fulfilled: 0,
            status: "Pending review",
            neededBy,
            reason,
            date: day(),
          },
          ...state.materialRequests,
        ],
      };
    }

    case "declareSurplus": {
      const project = requireManagedProject(values.project);
      const stock = state.stocks.find((item) => item.site === project.id && item.code === values.code);
      if (!stock) throw Error("This material is not allocated to the selected project.");
      const qty = numeric(values.qty, "quantity");
      const maxUndeclared = stockAllowance(state, stock);
      if (!Number.isFinite(qty) || qty <= 0) throw Error("Enter a positive surplus quantity.");
      if (qty > maxUndeclared) {
        throw Error(`Declared surplus cannot exceed undeclared available stock (${Math.max(0, maxUndeclared)}).`);
      }
      const newId = "SUR-" + (200 + state.surplusDeclarations.length);
      return {
        ...state,
        _lastCreatedId: newId,
        surplusDeclarations: [
          {
            id: newId,
            project: project.id,
            code: values.code,
            qty,
            date: day(),
            status: "Pending review",
            title: `Declare surplus ${values.code} (${project.name})`,
          },
          ...state.surplusDeclarations,
        ],
      };
    }

    case "submitProgressReport": {
      const project = requireManagedProject(values.projectId);
      const reportDate = requireDate(values.date);
      const summary = required(values.summary, "Describe the completed site work.");
      const proposedCompletion = numeric(values.proposedCompletion, "completion percentage");
      if (!Number.isFinite(proposedCompletion) || proposedCompletion < 0 || proposedCompletion > 100) {
        throw Error("Proposed completion must be between 0 and 100.");
      }
      const crewCount = numeric(values.crewCount, "worker count");
      if (!Number.isInteger(crewCount) || crewCount < 0) {
        throw Error("Enter a valid non-negative crew count.");
      }
      const notes = typeof values.notes === "string" ? values.notes.trim() : "";
      const newId = "PRG-" + (200 + state.progressReports.length);
      return {
        ...state,
        _lastCreatedId: newId,
        progressReports: [
          {
            id: newId,
            projectId: project.id,
            author: engineer.name,
            date: reportDate,
            summary,
            officialCompletionAtSubmission: project.officialCompletion,
            proposedCompletion: Math.round(proposedCompletion),
            crewCount,
            notes,
            attachment: values.attachment || null,
            status: "Pending review",
            isDemoSample: false,
          },
          ...state.progressReports,
        ],
      };
    }

    case "message": {
      const thread = state.conversations.find((item) => item.id === id && item.participants.includes(engineer.name));
      if (!thread) throw Error("This conversation is unavailable in your demo workspace.");
      const text = required(values.text, "Write a message.");
      if (text.length > 2000) throw Error("Write a message of 1–2000 characters.");
      const message = {
        id: thread.id + "-" + thread.messages.length,
        author: engineer.name,
        date: new Date().toISOString(),
        text,
      };
      return {
        ...state,
        conversations: state.conversations.map((item) =>
          item === thread
            ? {
                ...item,
                unreadBy: { ...item.unreadBy, [engineer.name]: false },
                messages: [...item.messages, message],
              }
            : item,
        ),
      };
    }

    case "readConversation": {
      const thread = state.conversations.find((item) => item.id === id && item.participants.includes(engineer.name));
      if (!thread) throw Error("This conversation is unavailable.");
      return {
        ...state,
        conversations: state.conversations.map((item) =>
          item === thread ? { ...item, unreadBy: { ...item.unreadBy, [engineer.name]: false } } : item,
        ),
      };
    }

    case "notification": {
      const notice = state.notifications.find((item) => item.id === id && item.engineerId === engineer.id);
      if (!notice || !notificationTarget(engineerView(state, engineer.id), notice)) throw Error("This notification is unavailable.");
      return {
        ...state,
        notifications: state.notifications.map((item) => (item === notice ? { ...item, unread: false } : item)),
      };
    }

    case "notifications":
      return {
        ...state,
        notifications: state.notifications.map((item) =>
          item.engineerId === engineer.id ? { ...item, unread: false } : item,
        ),
      };

    case "preferences":
      return {
        ...state,
        preferences: { ...state.preferences, [engineer.id]: values },
      };

    default:
      throw Error("This action is unavailable.");
  }
}
