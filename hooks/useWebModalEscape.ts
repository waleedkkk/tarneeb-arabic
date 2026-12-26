import { useEffect, useRef } from "react";
import { Platform } from "react-native";

/**
 * Closes active modals/popovers on web when the user presses Escape.
 * No-op on native platforms where Modal `onRequestClose` handles hardware Back.
 */
export function useWebModalEscape(visible: boolean, onClose: () => void): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (Platform.OS !== "web" || !visible || typeof window === "undefined") return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onCloseRef.current();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [visible]);
}
