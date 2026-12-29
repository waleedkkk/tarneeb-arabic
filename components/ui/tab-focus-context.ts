import { createContext, useContext } from "react";

export interface TabFocusState {
  /** هل التبويب نشط ومرئي الآن؟ */
  focused: boolean;
  /** عدّاد متزايد عند كل عودة للتبويب (0 في أول زيارة، 1 في الثانية، ...). */
  visitId: number;
}

const DEFAULT_TAB_FOCUS: TabFocusState = {
  focused: true,
  visitId: 0,
};

export const TabFocusContext = createContext<TabFocusState>(DEFAULT_TAB_FOCUS);

/**
 * قراءة حالة تركيز التبويب الأب بأمان في أي مكوّن (تعيد `{ focused: true, visitId: 0 }`
 * خارج التبويبات مثل النوافذ المنبثقة أو الاختبارات دون رمي خطأ).
 */
export function useTabFocus(): TabFocusState {
  return useContext(TabFocusContext);
}
