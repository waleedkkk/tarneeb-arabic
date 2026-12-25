import { adminApi, type AdminMeUser } from "./trpc";

export interface LoginUserPayload {
  id: number;
  openId?: string;
  username?: string | null;
  name?: string | null;
  email?: string | null;
  role: string;
}

export async function loginAdmin(identifier: string, password: string): Promise<LoginUserPayload> {
  const response = await fetch("/api/auth/login", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
    body: JSON.stringify({
      identifier: identifier.trim(),
      password,
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    user?: LoginUserPayload;
    error?: string;
  };

  if (!response.ok || !payload.user) {
    throw new Error(payload.error || "بيانات الدخول غير صحيحة.");
  }

  return payload.user;
}

export async function logoutAdmin(): Promise<void> {
  await adminApi.auth.logout.mutate();
}

export type CurrentSessionUser = NonNullable<AdminMeUser>;
