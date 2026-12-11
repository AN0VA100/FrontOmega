import { create } from "zustand";

const STORAGE_KEY = "omega_auth_session";

function decodeJwtPayload(token) {
  try {
    if (!token || typeof token !== "string") return null;
    const base64Url = token.split(".")[1];
    if (!base64Url) return null;
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    return JSON.parse(jsonPayload);
  } catch {
    return null;
  }
}

function loadInitialSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.access) return null;
    return {
      ...parsed,
      claims: parsed.claims || decodeJwtPayload(parsed.access),
    };
  } catch {
    return null;
  }
}

export const useAuthStore = create((set) => ({
  session: loadInitialSession(),

  saveSession: (session) => {
    if (!session) {
      localStorage.removeItem(STORAGE_KEY);
      set({ session: null });
      return;
    }
    const enriched = {
      ...session,
      claims: decodeJwtPayload(session.access) || session.claims || null,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(enriched));
    set({ session: enriched });
  },

  clearSession: () => {
    localStorage.removeItem(STORAGE_KEY);
    set({ session: null });
  },
}));