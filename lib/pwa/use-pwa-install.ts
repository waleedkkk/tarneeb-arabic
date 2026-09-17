import { useCallback, useEffect, useRef, useState } from "react";

import {
  detectInstalled,
  detectIos,
  readDismissedAt,
  shouldShowInstallBanner,
  writeDismissedAt,
} from "./install-policy";

/** حدث التثبيت الأصلي (غير موجود في lib.dom الرسمية). */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type PwaBannerMode = "prompt" | "ios";

interface PwaInstall {
  visible: boolean;
  mode: PwaBannerMode;
  install: () => void;
  dismiss: () => void;
}

/**
 * التقاط beforeinstallprompt مرة واحدة + كشف التثبيت + سياسة عدم الإزعاج.
 * كل وصول للمتصفح داخل useEffect (آمن SSR) مع تنظيف المستمعات عند unmount.
 */
export function usePwaInstall(): PwaInstall {
  const deferredRef = useRef<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState<PwaBannerMode>("prompt");

  const recompute = useCallback((canPrompt: boolean) => {
    const show = shouldShowInstallBanner({
      isInstalled: detectInstalled(),
      canPrompt,
      isIos: detectIos(),
      dismissedAt: readDismissedAt(),
      now: Date.now(),
    });
    if (!show) {
      setVisible(false);
      return;
    }
    setMode(canPrompt ? "prompt" : "ios");
    setVisible(true);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    const onBeforeInstall = (event: Event) => {
      // منع البانر التلقائي للمتصفح — التثبيت يبدأ فقط بزرنا الواضح.
      event.preventDefault();
      deferredRef.current = event as BeforeInstallPromptEvent;
      if (!cancelled) recompute(true);
    };
    const onInstalled = () => {
      deferredRef.current = null;
      if (!cancelled) setVisible(false);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    // التقييم الأولي (iOS بلا حدث: تعليمات مباشرة إن لم يُرفض).
    recompute(deferredRef.current !== null);
    return () => {
      cancelled = true;
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [recompute]);

  const install = useCallback(() => {
    const deferred = deferredRef.current;
    if (!deferred) return;
    void deferred
      .prompt()
      .then(() => deferred.userChoice)
      .then(() => {
        // المرجع لمرة واحدة فقط — أي prompt قديم لا يُستخدم مجددًا.
        deferredRef.current = null;
        setVisible(false);
      })
      .catch(() => {
        // الإلغاء/الخطأ بلا كسر — يبقى البانر قابلًا للمحاولة لاحقًا.
        deferredRef.current = null;
        setVisible(false);
      });
  }, []);

  const dismiss = useCallback(() => {
    writeDismissedAt(Date.now());
    setVisible(false);
  }, []);

  return { visible, mode, install, dismiss };
}
