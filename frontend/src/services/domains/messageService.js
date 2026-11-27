// This service manages direct UserAccount messages and presentation-layer thread grouping.
import { validateMessageInput } from "../schema/waslaSchema.js";
import { groupMessagesIntoThreads, mapMessageDto } from "../api/mappers.js";
import { buildDirectoryMap, normalizePage, runDomainOperation } from "./serviceRuntime.js";

export async function listMessages({ userId, counterpartyUserId, ...options } = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => normalizePage(await http.request("/api/v1/messages", { method: "GET", query: { counterpartyUserId }, signal: options.signal }), mapMessageDto),
    devCall: (store) => {
      const snap = store.snapshot();
      const items = snap.messages
        .map(mapMessageDto)
        .filter((m) => (!userId || m.senderId === userId || m.recipientId === userId) && (!counterpartyUserId || m.senderId === counterpartyUserId || m.recipientId === counterpartyUserId));
      return { items, total: items.length, page: 1, pageSize: items.length || 20 };
    },
  });
}

export async function listThreadsForUser(viewerUserId, options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => {
      const page = normalizePage(await http.request("/api/v1/messages", { method: "GET", signal: options.signal }), mapMessageDto);
      return groupMessagesIntoThreads(page.items, viewerUserId, options.directoryById);
    },
    devCall: (store) => {
      const snap = store.snapshot();
      return groupMessagesIntoThreads(snap.messages, viewerUserId, buildDirectoryMap(snap));
    },
  });
}

export async function sendMessage(input, options = {}) {
  const clean = validateMessageInput(input);
  return runDomainOperation({
    ...options,
    apiCall: async (http) => mapMessageDto(await http.request("/api/v1/messages", { method: "POST", body: clean, signal: options.signal })),
    devCall: (store) => {
      const snap = store.sendMessage(clean);
      return mapMessageDto(snap.messages[snap.messages.length - 1]);
    },
  });
}
