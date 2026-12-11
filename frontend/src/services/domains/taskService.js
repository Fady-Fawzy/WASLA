// This service manages ProjectTask records and single nullable Worker.Task_ID assignments.
import { validateProjectTaskInput, validateWorkerTaskAssignment } from "../schema/waslaSchema.js";
import { mapProjectDto, mapProjectTaskDto, mapUserAccountDto, mapWorkerAssignmentView } from "../api/mappers.js";
import { buildDirectoryMap, normalizePage, runDomainOperation } from "./serviceRuntime.js";

export async function listTasks({ projectId, supervisorEngId, status, page = 1, pageSize = 20, ...options } = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => {
      const payload = await http.request("/api/v1/tasks", {
        method: "GET",
        query: { projectId, supervisorEngId, status, page, pageSize },
        signal: options.signal,
      });
      return normalizePage(payload, (dto) => mapProjectTaskDto(dto));
    },
    devCall: (store) => {
      const snap = store.snapshot();
      const workers = [...buildDirectoryMap(snap).values()].filter((u) => u.role === "Worker");
      const items = snap.projectTasks
        .filter((t) => (!projectId || t.Project_ID === projectId) && (!supervisorEngId || t.Supervisor_eng_id === supervisorEngId) && (!status || t.PTtask_status === status))
        .map((t) => mapProjectTaskDto(t, { workers }));
      return { items, total: items.length, page, pageSize };
    },
  });
}

export async function createTask(input, options = {}) {
  const clean = validateProjectTaskInput(input);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapProjectTaskDto(await http.request("/api/v1/tasks", { method: "POST", body: clean, signal: options.signal })),
    devCall: (store) => {
      const snap = store.createTask(clean);
      const workers = [...buildDirectoryMap(snap).values()].filter((u) => u.role === "Worker");
      return mapProjectTaskDto(snap.projectTasks[0], { workers });
    },
  });
}

export async function updateTaskStatus(taskId, taskStatus, options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapProjectTaskDto(await http.request(`/api/v1/tasks/${taskId}/status`, { method: "PATCH", body: { taskStatus }, signal: options.signal })),
    devCall: (store) => {
      const snap = store.updateTask(taskId, { taskStatus });
      const workers = [...buildDirectoryMap(snap).values()].filter((u) => u.role === "Worker");
      return mapProjectTaskDto(snap.projectTasks.find((t) => t.PT_ID === taskId), { workers });
    },
  });
}

export async function assignWorkerTask(workerUserId, input, options = {}) {
  const clean = validateWorkerTaskAssignment(input, options.worker);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapUserAccountDto(await http.request(`/api/v1/workers/${workerUserId}/assignment`, { method: "PATCH", body: clean, signal: options.signal })),
    devCall: (store) => {
      const snap = store.assignWorkerTask(workerUserId, clean);
      return buildDirectoryMap(snap).get(workerUserId);
    },
  });
}

/** The signed-in worker's own task, project and the engineers to contact (GET /workers/me/assignment). */
export async function getWorkerAssignment(workerUserId, options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => {
      const payload = await http.request("/api/v1/workers/me/assignment", { method: "GET", signal: options.signal });
      const worker = mapUserAccountDto(payload.worker);
      return {
        worker,
        assignedTask: payload.assignedTask ? mapProjectTaskDto(payload.assignedTask, { workers: [worker] }) : null,
        project: payload.project ? mapProjectDto(payload.project) : null,
        supervisor: payload.supervisor ? mapUserAccountDto(payload.supervisor) : null,
        mainEngineer: payload.mainEngineer ? mapUserAccountDto(payload.mainEngineer) : null,
        isReadOnly: Boolean(payload.isReadOnly),
      };
    },
    devCall: (store) => {
      const snap = store.snapshot();
      const directory = buildDirectoryMap(snap);
      const worker = directory.get(workerUserId);
      if (!worker || worker.role !== "Worker") throw Error("Worker account not found.");
      return mapWorkerAssignmentView(worker, snap.projectTasks, snap.projects, directory);
    },
  });
}

/** Changes a task's status and/or description (PATCH /tasks/:id), for the project leader or the task's supervisor. */
export async function updateTask(taskId, changes, options = {}) {
  const body = {};
  if (changes?.taskStatus !== undefined) body.taskStatus = changes.taskStatus;
  if (changes?.description !== undefined) body.description = changes.description === "" ? null : changes.description;
  if (!Object.keys(body).length) throw Error("Nothing to change on this task.");
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapProjectTaskDto(await http.request(`/api/v1/tasks/${taskId}`, { method: "PATCH", body, signal: options.signal })),
    devCall: (store) => {
      const snap = store.updateTask(taskId, body);
      const workers = [...buildDirectoryMap(snap).values()].filter((u) => u.role === "Worker");
      return mapProjectTaskDto(snap.projectTasks.find((t) => t.PT_ID === taskId), { workers });
    },
  });
}

/** An engineer asks the administrators for more workers on a task (POST /tasks/:id/worker-requests). */
export async function requestWorkers(taskId, input, options = {}) {
  const count = Number(input?.count);
  if (!Number.isInteger(count) || count < 1 || count > 50) throw Error("Ask for between 1 and 50 workers.");
  const body = { count };
  const skills = String(input?.skills ?? "").trim();
  const notes = String(input?.notes ?? "").trim();
  if (skills) body.skills = skills;
  if (notes) body.notes = notes;
  return runDomainOperation({
    ...options,
    apiCall: (http) => http.request(`/api/v1/tasks/${taskId}/worker-requests`, { method: "POST", body, signal: options.signal }),
    devCall: (store) => store.requestWorkers(taskId, body),
  });
}

/** A worker reports finished work or a problem on their current task (POST /workers/me/reports). */
export async function reportTaskProgress({ taskId, kind, details }, options = {}) {
  const text = String(details ?? "").trim();
  if (!["completed", "problem"].includes(kind)) throw Error("Choose whether the work is done or there is a problem.");
  if (!text) throw Error("Describe what you are reporting.");
  const body = { taskId, kind, details: text };
  return runDomainOperation({
    ...options,
    apiCall: (http) => http.request("/api/v1/workers/me/reports", { method: "POST", body, signal: options.signal }),
    devCall: (store) => store.reportTaskProgress(body),
  });
}
