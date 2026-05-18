/** Brauzer: tahrirlash uchun saqlangan foydalanuvchi kaliti */
export const USER_SESSION_KEY = "mcp-user-session-key";

const LEGACY_ADMIN_SESSION_KEY = "team-mcp-admin-key";

export function readStoredUserKey(): string {
  if (typeof window === "undefined") {
    return "";
  }
  try {
    const cur = sessionStorage.getItem(USER_SESSION_KEY);
    if (cur) {
      return cur;
    }
    const legacy = sessionStorage.getItem(LEGACY_ADMIN_SESSION_KEY);
    if (legacy) {
      sessionStorage.setItem(USER_SESSION_KEY, legacy);
      sessionStorage.removeItem(LEGACY_ADMIN_SESSION_KEY);
      return legacy;
    }
  } catch {
    /* */
  }
  return "";
}

export function persistUserKey(value: string): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    if (value) {
      sessionStorage.setItem(USER_SESSION_KEY, value);
      sessionStorage.removeItem(LEGACY_ADMIN_SESSION_KEY);
    } else {
      sessionStorage.removeItem(USER_SESSION_KEY);
      sessionStorage.removeItem(LEGACY_ADMIN_SESSION_KEY);
    }
  } catch {
    /* */
  }
}
