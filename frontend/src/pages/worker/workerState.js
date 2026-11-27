// This file enforces Worker task scope, completion request rules and isolated demo commands.
import { day, staff } from "../admin/demoData.js";
import { demoStaffId } from "../../services/demoIdentities.js";
import { obstacleCategories, obstacleSeverities, workers } from "./demoData.js";

export const workerPolicy = {
  isProjectActive: (project) => Boolean(project && project.status === "In progress"),
  isAssignedTask: (task, workerName) => Boolean(task && task.worker === workerName),
  isTaskOperational: (task, project, workerName) =>
    Boolean(task && project && task.worker === workerName && project.status === "In progress" && task.status !== "Completed"),
  canStartTask: (task, project, workerName) =>
    Boolean(workerPolicy.isTaskOperational(task, project, workerName) && task.status === "Pending"),
  canSubmitCompletion: (task, project, workerName, completionRequests = []) =>
    Boolean(
      workerPolicy.isTaskOperational(task, project, workerName) &&
        task.status === "In progress" &&
        !completionRequests.some((req) => req.taskId === task.id && req.status === "Pending review"),
    ),
  canLogWorkOrObstacle: (task, project, workerName) => workerPolicy.isTaskOperational(task, project, workerName),
};

function requireWorker(workerId) {
  const worker = workers.find((entry) => entry.id === workerId);
  if (!worker) throw Error("This worker profile is unavailable in the demo workspace.");
  return worker;
}

function required(value, message, maxLength = 1200) {
  if (typeof value !== "string" || !value.trim()) throw Error(message);
  const trimmed = value.trim();
  if (trimmed.length > maxLength) throw Error(`Text must be ${maxLength} characters or fewer.`);
  return trimmed;
}

function requireDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value))) {
    throw Error("Enter a valid date.");
  }
  if (new Date(value).toISOString().slice(0, 10) !== value) throw Error("Enter a valid date.");
  return value;
}

function detached(value) {
  if (typeof Blob !== "undefined" && value instanceof Blob) {
    return typeof File !== "undefined" && value instanceof File
      ? new File([value], value.name, { type: value.type, lastModified: value.lastModified })
      : value.slice(0, value.size, value.type);
  }
  if (Array.isArray(value)) return value.map(detached);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, detached(entry)]));
  return value;
}

function immutableView(value) {
  // Blob bytes are immutable; freeze only its wrapper, never browser internals.
  if (typeof Blob !== "undefined" && value instanceof Blob) return Object.freeze(value);
  if (
    !value ||
    typeof value !== "object" ||
    Object.isFrozen(value)
  ) {
    return value;
  }
  Object.values(value).forEach(immutableView);
  return Object.freeze(value);
}

function imageAttachment(value) {
  if (value == null) return null;
  if (!(typeof Blob !== "undefined" && value instanceof Blob) ||
      !["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"].includes(value.type) || !value.size) {
    throw Error("Choose a supported PNG, JPEG, WebP, GIF or AVIF image for local preview.");
  }
  return detached(value);
}

function reviewerFor(id) {
  return staff.find(member => member.role === "Engineer" && demoStaffId(member) === id);
}

function canReviewTask(state, task, engineer) {
  const project = state.projects.find(item => item.id === task?.project);
  return Boolean(engineer && task && project && (task.supervisor === engineer.name || project.mainEngineer === engineer.name));
}

export function validWorkerConversation(state, thread, workerName) {
  if (!thread || !Array.isArray(thread.participants) || !Array.isArray(thread.messages)) return false;
  const task = state.tasks.find(item => item.id === thread.taskId && item.worker === workerName);
  const project = state.projects.find(item => item.id === task?.project && item.id === thread.projectId);
  const participants = thread.participants;
  return Boolean(task && project && participants.length >= 2 && new Set(participants).size === participants.length &&
    participants.includes(workerName) && participants.every(name => name === workerName ||
      (staff.some(member => member.role === "Engineer" && member.name === name) &&
        [task.supervisor, project.mainEngineer].includes(name))) &&
    thread.messages.every(message => participants.includes(message.author)) &&
    Object.keys(thread.unreadBy ?? {}).every(name => participants.includes(name)));
}

export function validCompletionRequest(state, request) {
  const task = state.tasks.find(item => item.id === request.taskId);
  if (!task || !state.projects.some(project => project.id === task.project) ||
      task.worker !== request.worker || task.project !== request.projectId || task.supervisor !== request.supervisor) return false;
  if (request.status === "Pending review") return task.status === "In progress" &&
    request.reviewedBy === null && request.reviewedDate === null && request.rejectionReason === null && !request.reviewerId;
  const engineer = reviewerFor(request.reviewerId);
  if (!canReviewTask(state, task, engineer) || request.reviewedBy !== engineer.name ||
      typeof request.reviewedDate !== "string" || !Number.isFinite(Date.parse(request.reviewedDate))) return false;
  if (request.status === "Approved") return task.status === "Completed" && task.done === true && request.rejectionReason === null;
  return request.status === "Rejected" && typeof request.rejectionReason === "string" &&
    Boolean(request.rejectionReason.trim()) && request.rejectionReason.trim().length <= 1200;
}

function requireValidHistory(state, taskId) {
  const history = state.completionRequests.filter(request => request.taskId === taskId);
  if (history.some(request => !validCompletionRequest(state, request)) ||
      history.filter(request => request.status === "Pending review").length > 1) {
    throw Error("Completion review history is invalid; this demo task cannot be changed.");
  }
}

export function workerCompletionReviews(state, engineerId) {
  const engineer = reviewerFor(engineerId);
  if (!engineer) throw Error("An authorized demo Engineer profile is required.");
  return immutableView(detached(state.completionRequests.filter(request => validCompletionRequest(state, request) &&
    canReviewTask(state, state.tasks.find(task => task.id === request.taskId), engineer))));
}

// Demo only: server authentication, atomic SQL persistence and authorization belong to ASP.NET Core.
export function reviewWorkerCompletion(state, engineerId, { action, id, values = {} }) {
  const engineer = reviewerFor(engineerId);
  const request = state.completionRequests.find(item => item.id === id);
  const task = state.tasks.find(item => item.id === request?.taskId);
  const project = state.projects.find(item => item.id === task?.project);
  if (!canReviewTask(state, task, engineer)) throw Error("You cannot review this worker completion request.");
  requireValidHistory(state, task.id);
  if (request.status !== "Pending review" || task.status !== "In progress" || !workerPolicy.isProjectActive(project)) {
    throw Error("Only pending requests for operational tasks may be reviewed.");
  }
  if (!["approveCompletionRequest", "rejectCompletionRequest"].includes(action)) throw Error("Invalid completion review decision.");
  const approved = action === "approveCompletionRequest";
  const rejectionReason = approved ? null : required(values.reason, "Enter a rejection reason.");
  const decided = { ...request, status: approved ? "Approved" : "Rejected", rejectionReason,
    reviewerId: engineerId, reviewedBy: engineer.name, reviewedDate: new Date().toISOString() };
  const worker = workers.find(member => member.name === task.worker);
  return {
    ...state,
    completionRequests: state.completionRequests.map(item => item === request ? decided : item),
    tasks: state.tasks.map(item => item === task ? { ...item, status: approved ? "Completed" : "In progress", done: approved } : item),
    notifications: [{ id: "WN-" + crypto.randomUUID(), workerId: worker.id, kind: "completionRequests", recordId: request.id,
      title: `Completion ${decided.status.toLowerCase()} · ${task.id} (Demo)`, date: day(), unread: true }, ...state.notifications],
  };
}

export function workerNotificationTarget(data, notice) {
  if (notice.workerId !== data.worker.id) return null;
  const collections = {
    tasks: data.tasks,
    workUpdates: data.workUpdates,
    obstacles: data.obstacles,
    completionRequests: data.completionRequests,
    conversations: data.conversations,
  };
  return collections[notice.kind]?.find((row) => row.id === notice.recordId) ?? null;
}

export function workerView(state, workerId) {
  const worker = structuredClone(requireWorker(workerId));
  const tasks = state.tasks.filter((task) => task.worker === worker.name);
  const taskIds = new Set(tasks.map((task) => task.id));

  const projectContexts = {};
  for (const task of tasks) {
    if (projectContexts[task.project]) continue;
    const project = state.projects.find((item) => item.id === task.project);
    if (project) {
      projectContexts[project.id] = {
        id: project.id,
        name: project.name,
        location: project.location,
        status: project.status,
        mainEngineer: project.mainEngineer,
      };
    }
  }

  const belongs = item => taskIds.has(item.taskId) && item.worker === worker.name &&
    tasks.some(task => task.id === item.taskId && task.project === item.projectId);
  const completionRequests = state.completionRequests.filter(req => belongs(req) && validCompletionRequest(state, req));
  const workUpdates = state.workUpdates.filter(belongs);
  const obstacles = state.obstacles.filter(belongs);

  const conversations = state.conversations
    .filter((thread) => validWorkerConversation(state, thread, worker.name))
    .map((thread) => {
      const contact = thread.participants.find((name) => name !== worker.name) ?? "WASLA";
      return {
        ...thread,
        contact,
        unread: Boolean(thread.unreadBy?.[worker.name]),
        messages: thread.messages.map((msg) => ({
          ...msg,
          receive: msg.author !== worker.name,
        })),
      };
    });

  const view = {
    worker,
    tasks,
    projectContexts,
    completionRequests,
    workUpdates,
    obstacles,
    conversations,
  };
  view.notifications = state.notifications.filter(item => item.workerId === workerId && workerNotificationTarget(view, item));
  return immutableView(detached(view));
}

const activityForAction = {
  startTask: ["tasks", "Task started"],
  submitCompletionRequest: ["completionRequests", "Completion submitted for supervisor review"],
  submitWorkUpdate: ["workUpdates", "Daily work update recorded"],
  reportObstacle: ["obstacles", "Site obstacle reported"],
  message: ["conversations", "Message sent"],
};

export function updateWorkerDemo(state, workerId, command) {
  const worker = requireWorker(workerId);
  const next = applyWorkerAction(state, worker, command);
  const activity = activityForAction[command.action];
  if (!activity) return next;

  const [kind, label] = activity;
  const recordId = next._lastCreatedId ?? command.id ?? "";
  const cleanState = { ...next };
  delete cleanState._lastCreatedId;
  return {
    ...cleanState,
    notifications: [
      {
        id: "WN-" + (200 + cleanState.notifications.length),
        workerId,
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

function applyWorkerAction(state, worker, { action, id, values = {} }) {
  const findTaskAndProject = (taskId) => {
    const task = state.tasks.find((item) => item.id === taskId);
    const project = task ? state.projects.find((item) => item.id === task.project) : null;
    return { task, project };
  };

  const requireOperationalTask = (taskId) => {
    const { task, project } = findTaskAndProject(taskId);
    if (!task || !workerPolicy.isAssignedTask(task, worker.name)) {
      throw Error("This task is not assigned to your worker account.");
    }
    if (!project || !workerPolicy.isProjectActive(project)) {
      throw Error(`Project ${task.project} is ${project?.status ?? "unavailable"} and tasks are read-only.`);
    }
    if (task.status === "Completed") {
      throw Error("Completed tasks cannot be modified.");
    }
    return { task, project };
  };

  switch (action) {
    case "startTask": {
      const { task, project } = requireOperationalTask(id);
      if (!workerPolicy.canStartTask(task, project, worker.name)) {
        throw Error("Only pending tasks on active projects can be started.");
      }
      return {
        ...state,
        tasks: state.tasks.map((item) => (item === task ? { ...item, status: "In progress", done: false } : item)),
      };
    }

    case "submitCompletionRequest": {
      const { task, project } = requireOperationalTask(id);
      requireValidHistory(state, task.id);
      if (!workerPolicy.canSubmitCompletion(task, project, worker.name, state.completionRequests)) {
        throw Error(
          state.completionRequests.some((r) => r.taskId === task.id && r.status === "Pending review")
            ? "A completion review request is already pending for this task."
            : "This task must be In progress before submitting for inspection.",
        );
      }
      const summary = required(values.summary, "Summarize the completed task work for supervisor inspection.");
      const newId = "CRQ-" + (200 + state.completionRequests.length);
      return {
        ...state,
        _lastCreatedId: newId,
        completionRequests: [
          {
            id: newId,
            taskId: task.id,
            projectId: project.id,
            worker: worker.name,
            supervisor: task.supervisor,
            submittedDate: day(),
            summary,
            status: "Pending review",
            rejectionReason: null,
            reviewedBy: null,
            reviewedDate: null,
          },
          ...state.completionRequests,
        ],
      };
    }

    case "submitWorkUpdate": {
      const { task, project } = requireOperationalTask(values.taskId);
      const date = requireDate(values.date);
      const summary = required(values.summary, "Describe the work completed today.");
      const progressNote = typeof values.progressNote === "string" ? values.progressNote.trim().slice(0, 600) : "";
      const newId = "WU-" + (200 + state.workUpdates.length);
      return {
        ...state,
        _lastCreatedId: newId,
        workUpdates: [
          {
            id: newId,
            taskId: task.id,
            projectId: project.id,
            worker: worker.name,
            date,
            summary,
            progressNote,
            attachment: imageAttachment(values.attachment),
            isDemoSample: false,
          },
          ...state.workUpdates,
        ],
      };
    }

    case "reportObstacle": {
      const { task, project } = requireOperationalTask(values.taskId);
      const date = requireDate(values.date);
      if (!obstacleCategories.includes(values.category)) {
        throw Error("Choose an obstacle category.");
      }
      if (!obstacleSeverities.includes(values.severity)) {
        throw Error("Choose an obstacle severity.");
      }
      const description = required(values.description, "Describe the site obstacle.");
      const newId = "OBS-" + (200 + state.obstacles.length);
      return {
        ...state,
        _lastCreatedId: newId,
        obstacles: [
          {
            id: newId,
            taskId: task.id,
            projectId: project.id,
            worker: worker.name,
            supervisor: task.supervisor,
            date,
            category: values.category,
            severity: values.severity,
            description,
            attachment: imageAttachment(values.attachment),
            status: "Open",
            isDemoSample: false,
          },
          ...state.obstacles,
        ],
      };
    }

    case "message": {
      const thread = state.conversations.find((item) => item.id === id && validWorkerConversation(state, item, worker.name));
      if (!thread) throw Error("This conversation is unavailable in your demo workspace.");
      const text = required(values.text, "Write a message.", 2000);
      const message = {
        id: thread.id + "-" + thread.messages.length,
        author: worker.name,
        date: new Date().toISOString(),
        text,
      };
      return {
        ...state,
        conversations: state.conversations.map((item) =>
          item === thread
            ? {
                ...item,
                unreadBy: { ...item.unreadBy, [worker.name]: false },
                messages: [...item.messages, message],
              }
            : item,
        ),
      };
    }

    case "readConversation": {
      const thread = state.conversations.find((item) => item.id === id && validWorkerConversation(state, item, worker.name));
      if (!thread) throw Error("This conversation is unavailable.");
      return {
        ...state,
        conversations: state.conversations.map((item) =>
          item === thread ? { ...item, unreadBy: { ...item.unreadBy, [worker.name]: false } } : item,
        ),
      };
    }

    case "notification": {
      const notice = state.notifications.find((item) => item.id === id && item.workerId === worker.id);
      if (!notice || !workerNotificationTarget(workerView(state, worker.id), notice)) {
        throw Error("This notification is unavailable.");
      }
      return {
        ...state,
        notifications: state.notifications.map((item) => (item === notice ? { ...item, unread: false } : item)),
      };
    }

    case "notifications":
      return {
        ...state,
        notifications: state.notifications.map((item) =>
          item.workerId === worker.id ? { ...item, unread: false } : item,
        ),
      };

    case "preferences": {
      const preferences = {};
      for (const key of ["home", "activity"]) {
        if (values[key] !== undefined && typeof values[key] !== "boolean") throw Error("Preferences must be booleans.");
        preferences[key] = values[key] ?? state.preferences[worker.id]?.[key] ?? true;
      }
      return {
        ...state,
        preferences: { ...state.preferences, [worker.id]: preferences },
      };
    }

    default:
      throw Error("This action is unavailable for worker accounts.");
  }
}
