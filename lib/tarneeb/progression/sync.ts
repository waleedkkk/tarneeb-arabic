/**
 * دافع مزامنة مؤجّل (debounce): يجمع التحديثات المتتابعة خلال delayMs في طلب رفع واحد
 * بأحدث حالة، وcancel() يمنع رفع أي حالة قديمة بعد مسح البيانات أو فك التركيب.
 */
import type { ProgressionState } from "./state";

export interface DebouncedProgressPusher {
  schedule: (state: ProgressionState) => void;
  cancel: () => void;
  flushNow: () => Promise<void>;
}

export function createDebouncedProgressPusher(options: {
  delayMs?: number;
  push: (state: ProgressionState) => Promise<unknown>;
}): DebouncedProgressPusher {
  const delayMs = options.delayMs ?? 2000;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let latest: ProgressionState | null = null;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const flushNow = async () => {
    clearTimer();
    const state = latest;
    latest = null;
    if (!state) return;
    try {
      await options.push(state);
    } catch {
      // الفشل الشبكي لا يوقف اللعب.
    }
  };

  const schedule = (state: ProgressionState) => {
    latest = state;
    clearTimer();
    timer = setTimeout(() => {
      void flushNow();
    }, delayMs);
  };

  const cancel = () => {
    clearTimer();
    latest = null;
  };

  return { schedule, cancel, flushNow };
}
