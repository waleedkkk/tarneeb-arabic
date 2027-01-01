import { createTRPCProxyClient, httpBatchLink } from "@trpc/client";
import superjson from "superjson";

import type { AppRouter } from "@/server/routers";
import type { FriendSearchResult, FriendsSnapshot } from "../../shared/friends-runtime";

export interface FriendsClient {
  listFriends: () => Promise<FriendsSnapshot>;
  searchPlayers: (query: string) => Promise<FriendSearchResult[]>;
  sendFriendRequest: (targetUserId: number) => Promise<{ ok: boolean; status?: "pending" | "accepted"; error?: string }>;
  respondFriendRequest: (
    requesterId: number,
    action: "accept" | "decline",
  ) => Promise<{ ok: boolean; status?: "accepted" | "declined"; error?: string }>;
  removeFriend: (targetUserId: number) => Promise<{ ok: boolean }>;
}

export function createFriendsClient(options: {
  apiBaseUrl: string;
  getToken: () => Promise<string | null>;
  webCookieAuth?: boolean;
}): FriendsClient {
  let cached: ReturnType<typeof createTRPCProxyClient<AppRouter>> | null = null;
  const proxy = () => {
    if (!cached) {
      cached = createTRPCProxyClient<AppRouter>({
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
    }
    return cached;
  };
  return {
    listFriends: () => proxy().tarneeb.listFriends.query(),
    searchPlayers: (query) => proxy().tarneeb.searchPlayers.query({ query }),
    sendFriendRequest: (targetUserId) => proxy().tarneeb.sendFriendRequest.mutate({ targetUserId }),
    respondFriendRequest: (requesterId, action) =>
      proxy().tarneeb.respondFriendRequest.mutate({ requesterId, action }),
    removeFriend: (targetUserId) => proxy().tarneeb.removeFriend.mutate({ targetUserId }),
  };
}
