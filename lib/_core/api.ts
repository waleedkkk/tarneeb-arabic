import { Platform } from "react-native";
import { getApiBaseUrl } from "@/constants/oauth";
import * as Auth from "./auth";

export async function apiCall<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((options.headers as Record<string, string>) || {}),
  };

  // Native uses a bearer token; web uses the HttpOnly session cookie.
  if (Platform.OS !== "web") {
    const sessionToken = await Auth.getSessionToken();
    if (sessionToken) headers.Authorization = `Bearer ${sessionToken}`;
  }

  const baseUrl = getApiBaseUrl();
  const cleanBaseUrl = baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
  const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  const url = baseUrl ? `${cleanBaseUrl}${cleanEndpoint}` : endpoint;

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: "include",
  });

  if (!response.ok) {
    const errorText = await response.text();
    let errorMessage = `API request failed (${response.status})`;
    try {
      const errorJson = JSON.parse(errorText);
      if (typeof errorJson.error === "string") errorMessage = errorJson.error;
      else if (typeof errorJson.message === "string") errorMessage = errorJson.message;
    } catch {
      // Do not include arbitrary response bodies in diagnostics or exceptions.
    }
    throw new Error(errorMessage);
  }

  const contentType = response.headers.get("content-type");
  if (contentType?.includes("application/json")) return await response.json() as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : {}) as T;
}

export async function exchangeOAuthCode(
  code: string,
  state: string,
): Promise<{ sessionToken: string; user: any }> {
  const params = new URLSearchParams({ code, state });
  const endpoint = `/api/oauth/mobile?${params.toString()}`;
  const result = await apiCall<{ app_session_id: string; user: any }>(endpoint);
  return {
    sessionToken: result.app_session_id,
    user: result.user,
  };
}

export interface ApiAuthUser {
  id: number;
  openId: string;
  username?: string | null;
  name: string | null;
  email: string | null;
  phone?: string | null;
  phoneCountryCode?: string | null;
  loginMethod: string | null;
  role?: "user" | "moderator" | "admin";
  status?: "active" | "suspended";
  chatMutedUntil?: string | null;
  chatMuteReason?: string | null;
  lastSignedIn: string;
}

export interface RegisterAccountPayload {
  username: string;
  name?: string;
  email?: string;
  phone?: string;
  phoneCountryCode?: string;
  phoneDialCode?: string;
  password: string;
}

export interface LoginAccountPayload {
  identifier: string;
  password: string;
  phoneDialCode?: string;
}

export async function fetchGeoCountryIso(): Promise<string | null> {
  try {
    const result = await apiCall<{ countryIso?: string | null }>("/api/auth/geo");
    return typeof result.countryIso === "string" && result.countryIso.length === 2
      ? result.countryIso.toUpperCase()
      : null;
  } catch {
    return null;
  }
}

export async function registerAccount(
  payload: RegisterAccountPayload,
): Promise<{ sessionToken: string; user: ApiAuthUser }> {
  const result = await apiCall<{ app_session_id: string; user: ApiAuthUser }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return {
    sessionToken: result.app_session_id,
    user: result.user,
  };
}

export async function loginAccount(
  payload: LoginAccountPayload,
): Promise<{ sessionToken: string; user: ApiAuthUser }> {
  const result = await apiCall<{ app_session_id: string; user: ApiAuthUser }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return {
    sessionToken: result.app_session_id,
    user: result.user,
  };
}

export async function changeAccountPassword(payload: {
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  await apiCall<{ success: boolean }>("/api/auth/change-password", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function logout(): Promise<void> {
  await apiCall<void>("/api/auth/logout", { method: "POST" });
}

export async function getMe(): Promise<ApiAuthUser | null> {
  try {
    const result = await apiCall<{ user: ApiAuthUser | null }>("/api/auth/me");
    return result.user || null;
  } catch {
    return null;
  }
}

export async function establishSession(token: string): Promise<boolean> {
  try {
    const baseUrl = getApiBaseUrl();
    const response = await fetch(`${baseUrl}/api/auth/session`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      credentials: "include",
    });
    return response.ok;
  } catch {
    return false;
  }
}
