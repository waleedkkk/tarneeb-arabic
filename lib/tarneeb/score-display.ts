/**
 * نص سطر فرق النقاط في لوحة النتيجة: أرقام فقط (موجب بإشارة + وسالب برقمه)،
 * والصفر لا يُرسم إطلاقًا — إن لم يحصل الفريق على شيء يظهر مجموعه وحده.
 */
export function formatScoreChange(change: number): string | null {
  if (change === 0) return null;
  return change > 0 ? `+${change}` : `${change}`;
}
