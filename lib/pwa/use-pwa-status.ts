import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";

export type PwaUpdateStatus =
  | "idle"
  | "installing"
  | "ready"
  | "update-available"
  | "activating"
  | "error";

export type PwaStatusBannerKind = "activating" | "update" | "offline" | null;

interface PwaUpdateBridge {
  getStatus: () => PwaUpdateStatus;
  subscribe: (listener: (status: PwaUpdateStatus) => void) => () => void;
  activate: () => void;
}

function getPwaBridge(): PwaUpdateBridge | null {
  if (typeof globalThis === "undefined") return null;
  const candidate = (globalThis as { __TAR_NEEB_PWA_UPDATE__?: PwaUpdateBridge })
    .__TAR_NEEB_PWA_UPDATE__;
  if (
    candidate &&
    typeof candidate.getStatus === "function" &&
    typeof candidate.subscribe === "function" &&
    typeof candidate.activate === "function"
  ) {
    return candidate;
  }
  return null;
}

export function resolvePwaStatusBannerKind({
  updateStatus,
  isOffline,
  dismissedUpdate,
  hideOfflineInPlay,
}: {
  updateStatus: PwaUpdateStatus;
  isOffline: boolean;
  dismissedUpdate: boolean;
  hideOfflineInPlay: boolean;
}): PwaStatusBannerKind {
  if (updateStatus === "activating") return "activating";
  if (updateStatus === "update-available" && !dismissedUpdate) return "update";
  if (isOffline && !hideOfflineInPlay) return "offline";
  return null;
}

export function usePwaStatus() {
  const [updateStatus, setUpdateStatus] = useState<PwaUpdateStatus>("idle");
  const [isOffline, setIsOffline] = useState(false);
  const [dismissedUpdate, setDismissedUpdate] = useState(false);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const bridge = getPwaBridge();
    let unsubscribe = () => {};
    if (bridge) {
      setUpdateStatus(bridge.getStatus());
      unsubscribe = bridge.subscribe((next) => {
        setUpdateStatus(next);
        if (next !== "update-available") {
          setDismissedUpdate(false);
        }
      });
    }

    if (typeof navigator !== "undefined" && typeof navigator.onLine === "boolean") {
      setIsOffline(!navigator.onLine);
    }
    if (typeof window !== "undefined") {
      const handleOnline = () => setIsOffline(false);
      const handleOffline = () => setIsOffline(true);
      window.addEventListener("online", handleOnline);
      window.addEventListener("offline", handleOffline);
      return () => {
        unsubscribe();
        window.removeEventListener("online", handleOnline);
        window.removeEventListener("offline", handleOffline);
      };
    }
    return unsubscribe;
  }, []);

  const activateUpdate = useCallback(() => {
    const bridge = getPwaBridge();
    bridge?.activate();
  }, []);

  const dismissUpdate = useCallback(() => {
    setDismissedUpdate(true);
  }, []);

  return {
    updateStatus,
    isOffline,
    dismissedUpdate,
    activateUpdate,
    dismissUpdate,
  };
}
