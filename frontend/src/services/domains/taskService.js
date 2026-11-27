// This service manages ProjectTask records and single nullable Worker.Task_ID assignments.
import { validateProjectTaskInput, validateWorkerTaskAssignment } from "../schema/waslaSchema.js";
import { mapProjectTaskDto, mapUserAccountDto, mapWorkerAssignmentView } from "../api/mappers.js";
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

export async function getWorkerAssignment(workerUserId, options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => {
      const payload = await http.request("/api/v1/tasks", { method: "GET", query: { workerUserId }, signal: options.signal });
      return payload;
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
