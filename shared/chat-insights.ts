import { z } from "zod";

/**
 * عقد تقارير «الرسائل غير المفهومة» المشترك بين العميل والخادم.
 * التقارير مجهولة الهوية تمامًا: لا معرّف مستخدم ولا IP يُخزَّن مع النص،
 * والنص يصل مطبَّعًا ومقنَّعًا (روابط/بريد/أرقام طويلة) ومقصوصًا.
 */
export const UNMATCHED_CHAT_TEXT_MAX = 80;
export const UNMATCHED_CHAT_BATCH_MAX = 10;

export const UNMATCHED_CHAT_ADDRESSEES = ["partner", "opponents", "table", "seat"] as const;
export type UnmatchedChatAddressee = (typeof UNMATCHED_CHAT_ADDRESSEES)[number];

export const UNMATCHED_CHAT_STATUSES = ["new", "reviewed", "dismissed"] as const;
export type UnmatchedChatStatus = (typeof UNMATCHED_CHAT_STATUSES)[number];

export const UnmatchedChatItemSchema = z.object({
  text: z.string().trim().min(2).max(UNMATCHED_CHAT_TEXT_MAX),
  addressee: z.enum(UNMATCHED_CHAT_ADDRESSEES),
});

export type UnmatchedChatItem = z.infer<typeof UnmatchedChatItemSchema>;

export const UnmatchedChatReportSchema = z.object({
  items: z.array(UnmatchedChatItemSchema).min(1).max(UNMATCHED_CHAT_BATCH_MAX),
});

export const UNMATCHED_CHAT_STATUS_LABELS: Record<UnmatchedChatStatus, string> = {
  new: "جديدة",
  reviewed: "تمت مراجعتها",
  dismissed: "مستبعدة",
};

export const UNMATCHED_CHAT_ADDRESSEE_LABELS: Record<UnmatchedChatAddressee, string> = {
  partner: "للشريك",
  opponents: "للخصوم",
  table: "للطاولة",
  seat: "لاعب بالاسم",
};
