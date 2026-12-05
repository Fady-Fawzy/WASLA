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

/**
 * COMM-005: who the signed-in user may start a conversation with, as `{ userId, name, role }`.
 * For a Client: WASLA administrators and the lead engineers of their own projects.
 */
export async function listContacts(options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => normalizePage(await http.request("/api/v1/messages/contacts", { method: "GET", signal: options.signal }), (dto) => ({ userId: dto.userId, name: dto.name, role: dto.role })),
    devCall: () => {
      throw Error("Message contacts in preview mode come from the Client preview workspace.");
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
