/**
 * دافع مزامنة مؤجّل (debounce): يجمع التحديثات المتتابعة خلال delayMs في طلب رفع واحد
 * بأحدث حالة، وcancel() يمنع رفع أي حالة قديمة بعد مسح البيانات أو فك التركيب.
 */
import type { ProgressionState } from "./state";

export interface DebouncedPusher<T> {
  schedule: (state: T) => void;
  cancel: () => void;
  flushNow: () => Promise<void>;
}

export function createDebouncedPusher<T>(options: {
  delayMs?: number;
  push: (state: T) => Promise<unknown>;
}): DebouncedPusher<T> {
  const delayMs = options.delayMs ?? 2000;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let latest: T | null = null;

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
    if (state === null) return;
    try {
      await options.push(state);
    } catch {
      // الفشل الشبكي لا يوقف اللعب.
    }
  };

  const schedule = (state: T) => {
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

export type DebouncedProgressPusher = DebouncedPusher<ProgressionState>;

export function createDebouncedProgressPusher(options: {
  delayMs?: number;
  push: (state: ProgressionState) => Promise<unknown>;
}): DebouncedProgressPusher {
  return createDebouncedPusher<ProgressionState>(options);
}

