import { createTRPCProxyClient, httpBatchLink } from "@trpc/client";
import superjson from "superjson";
import { Platform } from "react-native";

import { getApiBaseUrl } from "@/constants/oauth";
import * as Auth from "@/lib/_core/auth";
import type { AppRouter } from "@/server/routers";

let cachedClient: ReturnType<typeof createTRPCProxyClient<AppRouter>> | null = null;

/** عميل tRPC مستقل عن React Query؛ يخدم لوحة التحكم الإدارية دون إضافة Provider عالمي. */
export function getAppApi() {
  if (cachedClient) return cachedClient;
  const baseUrl = getApiBaseUrl().replace(/\/$/, "");
  cachedClient = createTRPCProxyClient<AppRouter>({
    links: [
      httpBatchLink({
        url: `${baseUrl}/api/trpc`,
        transformer: superjson,
        async headers() {
          const token = await Auth.getSessionToken();
          return token ? { Authorization: `Bearer ${token}` } : {};
        },
        fetch(url, options) {
          return fetch(url, {
            ...options,
            credentials: Platform.OS === "web" ? "include" : "omit",
          });
        },
      }),
    ],
  });
  return cachedClient;
}
