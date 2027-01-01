import { createTRPCProxyClient, httpBatchLink } from "@trpc/client";
import superjson from "superjson";

import type { AppRouter } from "../../../server/routers";

export const adminApi = createTRPCProxyClient<AppRouter>({
  links: [
    httpBatchLink({
      url: "/api/trpc",
      transformer: superjson,
      fetch(url, options) {
        return fetch(url, {
          ...options,
          credentials: "include",
        });
      },
    }),
  ],
});

export type AdminMeUser = Awaited<ReturnType<typeof adminApi.auth.me.query>>;
export type OverviewData = Awaited<ReturnType<typeof adminApi.admin.overview.query>>;
export type UserPage = Awaited<ReturnType<typeof adminApi.admin.listUsers.query>>;
export type AdminUser = UserPage["items"][number];
export type PlayerDetailData = Awaited<ReturnType<typeof adminApi.admin.getPlayerDetail.query>>;
export type AuditLogs = Awaited<ReturnType<typeof adminApi.admin.listAuditLogs.query>>;
export type SeasonList = Awaited<ReturnType<typeof adminApi.admin.listLeaderboardSeasons.query>>;
export type ActiveRoomsData = Awaited<ReturnType<typeof adminApi.admin.listActiveRooms.query>>;
export type ActiveRoomsTotals = ActiveRoomsData["totals"];
export type ActiveRoomItem = ActiveRoomsData["rooms"][number];
export type AdminAnalyticsData = Awaited<ReturnType<typeof adminApi.admin.getAnalytics.query>>;
export type AdminTelemetrySummaryData = Awaited<ReturnType<typeof adminApi.admin.getTelemetrySummary.query>>;
export type AdminCrashSummaryData = Awaited<ReturnType<typeof adminApi.admin.getCrashSummary.query>>;
export type AdminDiagnosticsData = Awaited<ReturnType<typeof adminApi.admin.getDiagnosticsSummary.query>>;
export type ConfigHistoryEntry = Awaited<ReturnType<typeof adminApi.admin.listConfigHistory.query>>[number];
export type MediaAssetsResponse = Awaited<ReturnType<typeof adminApi.admin.listMediaAssets.query>>;
export type AdminMediaAssetItem = MediaAssetsResponse["items"][number];
export type GameConfigWithMeta = Awaited<ReturnType<typeof adminApi.admin.getGameConfig.query>>;
export type LobbySimulationConfig = GameConfigWithMeta["lobbySimulation"];
