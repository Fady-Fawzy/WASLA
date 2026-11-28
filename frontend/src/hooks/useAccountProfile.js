import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { profileChanges } from "../services/domains/profileService";

function read(key) {
  try { return JSON.parse(sessionStorage.getItem(key)) ?? {}; }
  catch { return {}; }
}

export function useAccountProfile(role, source) {
  const auth = useAuth();
  const key = `wasla.account.${auth.mode}.${role}.${source.userId}`;
  const [cache, setCache] = useState({});
  const saved = cache[key] ?? read(key);
  const live = auth.mode === "api" && auth.user?.userId === source.userId ? auth.user : null;
  const account = live ? {
    ...source, ...live[role.toLowerCase()], name: live.name, email: live.email, phone: live.phone, avatar: live.avatar,
  } : { ...source };
  if (auth.isDevPreview && saved.profile) {
    try { Object.assign(account, profileChanges(role, saved.profile)); }
    catch { /* Ignore outdated preview fields. */ }
  }
  account.initials = account.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");

  function store(next) {
    sessionStorage.setItem(key, JSON.stringify(next));
    setCache((current) => ({ ...current, [key]: next }));
  }

  return {
    account, role, isPreview: auth.isDevPreview, showHomeActivity: saved.home ?? true,
    setHomeActivity(home) { store({ ...saved, home }); },
    async save(changes) {
      if (auth.isDevPreview) {
        store({ ...saved, profile: { ...saved.profile, ...profileChanges(role, changes) } });
      } else {
        await auth.saveMyProfile(changes);
      }
    },
  };
}
