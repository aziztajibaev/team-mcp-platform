import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  findUserIdBySessionToken,
  getPool,
  resolveUserIdFromAuthSecret,
  userCanAccessPrivateTeam,
  userCanEditTeam,
  userIsTeamOwner,
} from "@team-mcp/db";
import type { TeamRow } from "@team-mcp/db";

export const SESSION_COOKIE_NAME = "mcp_session";

function expectedUserKey(): string | undefined {
  return process.env.USER_API_KEY?.trim() || process.env.ADMIN_API_KEY?.trim() || undefined;
}

function sentApiCredential(request: Request): string | undefined {
  return (
    request.headers.get("x-user-key")?.trim() ||
    request.headers.get("x-admin-key")?.trim() ||
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "")?.trim()
  );
}

/** `.env` dagi `USER_API_KEY` / `ADMIN_API_KEY` — avtomatlashtirish va migratsiya uchun */
export function legacyApiKeyMatches(request: Request): boolean {
  const key = expectedUserKey();
  if (!key) {
    return false;
  }
  return sentApiCredential(request) === key;
}

export async function resolveSessionUserId(request: Request): Promise<string | null> {
  const legacy = expectedUserKey();
  const cookieStore = await cookies();
  const fromCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const fromCookieUser = await findUserIdBySessionToken(getPool(), fromCookie);
  if (fromCookieUser) {
    return fromCookieUser;
  }
  const bearer = sentApiCredential(request);
  if (!bearer || bearer === legacy) {
    return null;
  }
  return resolveUserIdFromAuthSecret(getPool(), bearer, legacy);
}

export async function requireSessionUser(
  request: Request
): Promise<{ userId: string } | NextResponse> {
  const userId = await resolveSessionUserId(request);
  if (userId) {
    return { userId };
  }
  return NextResponse.json(
    {
      error: "Kirish talab qilinadi",
      hint:
        "Cookie sessiya, `Authorization: Bearer <mcp_...>` API token yoki `POST /api/auth/tokens` orqali yaratilgan kalit.",
      code: "AUTH_REQUIRED",
    },
    { status: 401 }
  );
}

export async function requireTeamRead(
  request: Request,
  team: TeamRow
): Promise<NextResponse | null> {
  if (team.is_published) {
    return null;
  }
  if (legacyApiKeyMatches(request)) {
    return null;
  }
  const userId = await resolveSessionUserId(request);
  if (await userCanAccessPrivateTeam(getPool(), team, userId)) {
    return null;
  }
  return NextResponse.json(
    {
      error: "Bu server xususiy (nashr qilinmagan)",
      hint: "Ruxsatli foydalanuvchi bilan kiring yoki egasi serverni nashr qilsin.",
      code: "SERVER_PRIVATE",
    },
    { status: 403 }
  );
}

export async function requireTeamEdit(
  request: Request,
  team: TeamRow
): Promise<NextResponse | null> {
  if (legacyApiKeyMatches(request)) {
    return null;
  }
  const userId = await resolveSessionUserId(request);
  if (await userCanEditTeam(getPool(), team, userId)) {
    return null;
  }
  return NextResponse.json(
    {
      error: "Tahrirlash ruxsati yo‘q",
      code: "FORBIDDEN",
    },
    { status: 403 }
  );
}

export async function requireTeamOwner(
  request: Request,
  team: TeamRow
): Promise<NextResponse | null> {
  if (legacyApiKeyMatches(request)) {
    return null;
  }
  const userId = await resolveSessionUserId(request);
  if (userIsTeamOwner(team, userId)) {
    return null;
  }
  return NextResponse.json(
    {
      error: "Faqat server egasi buni bajarishi mumkin",
      code: "OWNER_REQUIRED",
    },
    { status: 403 }
  );
}

/** @deprecated `legacyApiKeyMatches` yoki `requireTeamEdit` dan foydalaning */
export function verifyUser(request: Request): NextResponse | null {
  const key = expectedUserKey();
  if (!key) {
    return null;
  }
  if (!legacyApiKeyMatches(request)) {
    return NextResponse.json(
      {
        error: "Ruxsat yo‘q",
        hint: "Login qiling yoki .env dagi USER_API_KEY / ADMIN_API_KEY yuboring.",
        code: "USER_UNAUTHORIZED",
      },
      { status: 401 }
    );
  }
  return null;
}

/** @deprecated `verifyUser` dan foydalaning */
export function verifyAdmin(request: Request): NextResponse | null {
  return verifyUser(request);
}
