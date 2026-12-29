import { useCallback, useEffect, useRef, useState } from "react";

import {
  detectAndroid,
  detectInstalled,
  detectIos,
  detectSwRegistered,
  isBrowser,
  readDismissedAt,
  readInstalledFlag,
  resolveBannerMode,
  shouldShowInstallBanner,
  writeDismissedAt,
  writeInstalledFlag,
  type InstallBannerMode,
} from "./install-policy";
import { requestPersistentStorage, triggerFullPrecache } from "./offline-readiness";

/** حدث التثبيت الأصلي (غير موجود في lib.dom الرسمية). */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface PwaInstall {
  visible: boolean;
  mode: InstallBannerMode;
  install: () => void;
  dismiss: () => void;
}

/**
 * التقاط beforeinstallprompt مرة واحدة + كشف التثبيت + سياسة عدم الإزعاج.
 * كل وصول للمتصفح داخل useEffect (آمن SSR) مع تنظيف المستمعات عند unmount.
 * إن تأخر حدث كروم (يتطلب تفاعل المستخدم أولًا) نعرض وضع تعليمات القائمة
 * على أندرويد متى كان الـSW مسجلًا — بلا زر ميت أبدًا.
 */
export function usePwaInstall(): PwaInstall {
  const deferredRef = useRef<BeforeInstallPromptEvent | null>(null);
  const swRegisteredRef = useRef(false);
  const [mode, setMode] = useState<InstallBannerMode | null>(null);

  const recompute = useCallback(() => {
    const input = {
      isInstalled: detectInstalled(),
      hasInstalledFlag: readInstalledFlag(),
      canPrompt: deferredRef.current !== null,
      isIos: detectIos(),
      isAndroid: detectAndroid(),
      swRegistered: swRegisteredRef.current,
      dismissedAt: readDismissedAt(),
      now: Date.now(),
    };
    setMode(shouldShowInstallBanner(input) ? resolveBannerMode(input) : null);
  }, []);

  useEffect(() => {
    if (!isBrowser()) return;
    let cancelled = false;
    const safeRecompute = () => {
      if (!cancelled) recompute();
    };
    const checkSw = () => {
      void detectSwRegistered().then((registered) => {
        swRegisteredRef.current = registered;
        safeRecompute();
      });
    };
    const onBeforeInstall = (event: Event) => {
      // منع البانر التلقائي للمتصفح — التثبيت يبدأ فقط بزرنا الواضح.
      event.preventDefault();
      deferredRef.current = event as BeforeInstallPromptEvent;
      safeRecompute();
    };
    const onInstalled = () => {
      deferredRef.current = null;
      writeInstalledFlag();
      void requestPersistentStorage();
      void triggerFullPrecache(true);
      if (!cancelled) setMode(null);
    };
    if (detectInstalled() || readInstalledFlag()) {
      void requestPersistentStorage();
    }
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    window.addEventListener("load", checkSw);
    // إعادة تقييم بعد التسجيل المحتمل للـSW (التسجيل يتم عند load).
    const timer = setTimeout(checkSw, 3000);
    // التقييم الأولي (iOS بلا حدث: تعليمات مباشرة إن لم يُرفض).
    recompute();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("load", checkSw);
    };
  }, [recompute]);

  const install = useCallback(() => {
    const deferred = deferredRef.current;
    if (!deferred) return;
    let prompted: Promise<unknown>;
    try {
      // prompt قد يرمي بشكل متزامن (حدث مستهلك/غير صالح) — نمسكه هنا.
      prompted = deferred.prompt();
    } catch {
      deferredRef.current = null;
      recompute();
      return;
    }
    void Promise.resolve(prompted)
      .then(() => deferred.userChoice)
      .then((choice) => {
        // المرجع لمرة واحدة فقط — أي prompt قديم لا يُستخدم مجددًا.
        deferredRef.current = null;
        if (choice?.outcome === "accepted") {
          writeInstalledFlag();
          void requestPersistentStorage();
          void triggerFullPrecache(true);
        } else {
          // رفض النافذة الأصلية = رفض — مهلة عدم إزعاج بدل الظهور المتكرر.
          writeDismissedAt(Date.now());
        }
        setMode(null);
      })
      .catch(() => {
        // الإلغاء/الخطأ بلا كسر — نعود لوضع القائمة بدل الاختفاء الصامت.
        deferredRef.current = null;
        recompute();
      });
  }, [recompute]);

  const dismiss = useCallback(() => {
    writeDismissedAt(Date.now());
    setMode(null);
  }, []);

  return { visible: mode !== null, mode: mode ?? "prompt", install, dismiss };
}
