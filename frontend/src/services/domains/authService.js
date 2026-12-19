// This service manages schema-aligned authentication, registration and health checks.
import { canAccountAuthenticate, requireEmail, requirePassword, validateApplicantSignUp, validateClientSignUp, validateSupplierSignUp } from "../schema/waslaSchema.js";
import { apiClient, PendingBackendError } from "../api/apiClient.js";
import { mapUserAccountDto } from "../api/mappers.js";
import { buildDirectoryMap, runDomainOperation } from "./serviceRuntime.js";

export async function signIn({ email, password, rememberMe = false, mode, environment, client = apiClient, customStore, signal } = {}) {
  const cleanEmail = requireEmail(email);
  if (typeof password !== "string" || !password) {
    throw Error("Enter your password.");
  }

  return runDomainOperation({
    mode,
    environment,
    client,
    customStore,
    apiCall: async (http) => {
      try {
        const result = await http.request("/api/v1/auth/sign-in", {
          method: "POST",
          body: { email: cleanEmail, password, rememberMe: Boolean(rememberMe) },
          signal,
        });
        return {
          user: mapUserAccountDto(result?.user ?? result),
          expiresAt: result?.expiresAt ?? null,
        };
      } catch (problem) {
        if (!problem?.accountStatus) {
          if (problem?.code === "ACCOUNT_PENDING") problem.accountStatus = "Pending";
          else if (problem?.code === "ACCOUNT_INACTIVE") problem.accountStatus = "Inactive";
        }
        throw problem;
      }
    },
    devCall: (store) => {
      const snap = store.snapshot();
      const directory = buildDirectoryMap(snap);
      const user = [...directory.values()].find((entry) => entry.email.toLowerCase() === cleanEmail.toLowerCase());
      if (!user) {
        throw Error("No account matched that email address.");
      }
      if (!canAccountAuthenticate(user)) {
        const err = Error(`Account status is ${user.accStatus}. Only Active accounts can sign in.`);
        err.accountStatus = user.accStatus;
        throw err;
      }
      return { user, expiresAt: null, meta: store.meta };
    },
  });
}

export async function registerClient(input, options = {}) {
  const clean = validateClientSignUp(input);
  return runDomainOperation({
    ...options,
    apiCall: (http) => http.request("/api/v1/auth/register/client", { method: "POST", body: clean, signal: options.signal }),
    devCall: (store) => {
      const res = store.registerClient(clean);
      return { userId: res.userId, accStatus: res.accStatus, role: res.role, meta: store.meta };
    },
  });
}

export async function registerSupplier(input, options = {}) {
  const clean = validateSupplierSignUp(input);
  return runDomainOperation({
    ...options,
    apiCall: (http) => http.request("/api/v1/auth/register/supplier", { method: "POST", body: clean, signal: options.signal }),
    devCall: (store) => {
      const res = store.registerSupplier(clean);
      return { userId: res.userId, accStatus: res.accStatus, role: res.role, meta: store.meta };
    },
  });
}

/** A job applicant: a Pending Worker or Engineer account that an administrator approves or deletes. */
export async function registerApplicant(input, options = {}) {
  const { position, body } = validateApplicantSignUp(input);
  return runDomainOperation({
    ...options,
    apiCall: (http) => http.request(`/api/v1/auth/register/${position.toLowerCase()}`, { method: "POST", body, signal: options.signal }),
    devCall: (store) => {
      const res = store.registerApplicant(position, body);
      return { userId: res.userId, accStatus: res.accStatus, role: res.role, meta: store.meta };
    },
  });
}

export async function getCurrentUser(options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: async (http) => {
      const dto = await http.request("/api/v1/auth/me", { method: "GET", signal: options.signal });
      return mapUserAccountDto(dto);
    },
    devCall: (store) => {
      const userId = options.previewUserId;
      if (!userId) return null;
      return buildDirectoryMap(store.snapshot()).get(userId) ?? null;
    },
  });
}

export async function signOut(options = {}) {
  return runDomainOperation({
    ...options,
    apiCall: (http) => http.request("/api/v1/auth/sign-out", { method: "POST", signal: options.signal }),
    devCall: () => ({ ok: true }),
  });
}

export async function changeOwnPassword({ currentPassword, newPassword } = {}, options = {}) {
  if (typeof currentPassword !== "string" || !currentPassword) {
    throw Error("Enter your current password.");
  }
  const cleanNew = requirePassword(newPassword);
  if (currentPassword === cleanNew) {
    throw Error("New password must be different from your current password.");
  }
  return runDomainOperation({
    ...options,
    apiCall: (http) =>
      http.request("/api/v1/auth/me/password", {
        method: "PATCH",
        body: { currentPassword, newPassword: cleanNew },
        signal: options.signal,
      }),
    devCall: () => ({ updated: true, isPreview: true }),
  });
}

export async function requestPasswordRecovery(email, options = {}) {
  const cleanEmail = requireEmail(email);
  return runDomainOperation({
    ...options,
    apiCall: (http) =>
      http.request("/api/v1/auth/forgot-password", {
        method: "POST",
        body: { email: cleanEmail },
        signal: options.signal,
      }),
    devCall: () => {
      throw new PendingBackendError(
        "Password recovery is not available yet. Contact WASLA Administration for assistance.",
      );
    },
  });
}

export async function resetPassword({ token, password } = {}, options = {}) {
  const cleanToken = typeof token === "string" ? token.trim() : "";
  if (!cleanToken) {
    const err = Error("Your password reset link is missing or invalid.");
    err.code = "INVALID_RESET_TOKEN";
    throw err;
  }
  const cleanPassword = requirePassword(password);
  return runDomainOperation({
    ...options,
    apiCall: (http) =>
      http.request("/api/v1/auth/reset-password", {
        method: "POST",
        body: { token: cleanToken, password: cleanPassword },
        signal: options.signal,
      }),
    devCall: () => {
      throw new PendingBackendError(
        "Password reset is not available yet. Contact WASLA Administration for assistance.",
      );
    },
  });
}

export async function checkBackendHealth({ client = apiClient, signal } = {}) {
  return await client.checkHealth({ signal });
}
