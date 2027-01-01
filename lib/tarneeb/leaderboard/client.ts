import { createTRPCProxyClient, httpBatchLink } from "@trpc/client";
import superjson from "superjson";
import { Platform } from "react-native";
import { getApiBaseUrl } from "@/constants/oauth";
import * as Auth from "@/lib/_core/auth";
import type { AppRouter } from "@/server/routers";
import type { CurrentSeasonLeaderboardResponse } from "@/shared/seasons";
import type { GlobalLeaderboardResponse } from "./council";

export interface GlobalLeaderboardFetchResult extends GlobalLeaderboardResponse {
  status: "ok" | "offline";
}

export interface SeasonLeaderboardFetchResult extends CurrentSeasonLeaderboardResponse {
  status: "ok" | "offline";
}

export async function fetchGlobalLeaderboard(options: {
  apiBaseUrl: string;
  getToken: () => Promise<string | null>;
  webCookieAuth?: boolean;
  limit?: number;
}): Promise<GlobalLeaderboardFetchResult> {
  if (!options.apiBaseUrl && !options.webCookieAuth) {
    return { status: "offline", available: false, entries: [], myEntry: null };
  }
  try {
    const client = createTRPCProxyClient<AppRouter>({
      links: [
        httpBatchLink({
          url: `${options.apiBaseUrl.replace(/\/$/, "")}/api/trpc`,
          transformer: superjson,
          headers: async () => {
            const token = await options.getToken();
            return token ? { Authorization: `Bearer ${token}` } : {};
          },
          fetch: options.webCookieAuth
            ? (url, init) => fetch(url, { ...init, credentials: "include" })
            : undefined,
        }),
      ],
    });
    const res = await client.tarneeb.getLeaderboard.query({ limit: options.limit ?? 25 });
    return {
      status: "ok",
      available: res.available,
      entries: res.entries,
      myEntry: res.myEntry,
      disabledReason: res.disabledReason,
    };
  } catch {
    return { status: "offline", available: false, entries: [], myEntry: null };
  }
}

export async function fetchDefaultGlobalLeaderboard(limit = 25): Promise<GlobalLeaderboardFetchResult> {
  return fetchGlobalLeaderboard({
    apiBaseUrl: getApiBaseUrl(),
    getToken: () => Auth.getSessionToken(),
    webCookieAuth: Platform.OS === "web",
    limit,
  });
}

export async function fetchSeasonLeaderboard(options: {
  apiBaseUrl: string;
  getToken: () => Promise<string | null>;
  webCookieAuth?: boolean;
  limit?: number;
}): Promise<SeasonLeaderboardFetchResult> {
  if (!options.apiBaseUrl && !options.webCookieAuth) {
    return { status: "offline", available: false, season: null, entries: [], myEntry: null, hallOfFame: [] };
  }
  try {
    const client = createTRPCProxyClient<AppRouter>({
      links: [
        httpBatchLink({
          url: `${options.apiBaseUrl.replace(/\/$/, "")}/api/trpc`,
          transformer: superjson,
          headers: async () => {
            const token = await options.getToken();
            return token ? { Authorization: `Bearer ${token}` } : {};
          },
          fetch: options.webCookieAuth
            ? (url, init) => fetch(url, { ...init, credentials: "include" })
            : undefined,
        }),
      ],
    });
    const res = await client.tarneeb.getSeasonLeaderboard.query({ limit: options.limit ?? 25 });
    return {
      status: "ok",
      available: res.available,
      season: res.season,
      entries: res.entries,
      myEntry: res.myEntry,
      hallOfFame: res.hallOfFame,
      disabledReason: res.disabledReason,
    };
  } catch {
    return { status: "offline", available: false, season: null, entries: [], myEntry: null, hallOfFame: [] };
  }
}

export async function fetchDefaultSeasonLeaderboard(limit = 25): Promise<SeasonLeaderboardFetchResult> {
  return fetchSeasonLeaderboard({
    apiBaseUrl: getApiBaseUrl(),
    getToken: () => Auth.getSessionToken(),
    webCookieAuth: Platform.OS === "web",
    limit,
  });
}
