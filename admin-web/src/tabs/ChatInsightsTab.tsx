import { useCallback, useEffect, useMemo, useState } from "react";

import {
  UNMATCHED_CHAT_ADDRESSEE_LABELS,
  UNMATCHED_CHAT_STATUS_LABELS,
  UNMATCHED_CHAT_STATUSES,
  type UnmatchedChatAddressee,
  type UnmatchedChatStatus,
} from "../../../shared/chat-insights";
import {
  CHAT_LEXICON_INTENT_LABELS,
  CHAT_LEXICON_INTENTS,
  type ChatLexiconConfig,
  type ChatLexiconIntent,
} from "../../../shared/chat-lexicon";
import { ChatLexiconEditor } from "../components/ChatLexiconEditor";
import { downloadCsv, errorMessage, formatDate } from "../lib/format";
import { adminApi } from "../lib/trpc";

type StatusFilter = UnmatchedChatStatus | "all";
type SortMode = "hits" | "recent";
type ListResult = NonNullable<Awaited<ReturnType<typeof adminApi.admin.listUnmatchedChat.query>>>;

export interface ChatInsightsTabProps {
  /** يزداد عند ضغط زر التحديث العام في الشريط العلوي. */
  refreshNonce?: number;
  onNotify: (message: string) => void;
  onError: (message: string) => void;
  /** تعديل المعجم (ربط عبارات/ردود) يغيّر إعدادات اللعبة، فهو للمشرف العام فقط. */
  canEditLexicon?: boolean;
  /** يُستدعى بعد حفظ المعجم لمزامنة مسودة الإعدادات في اللوحة (منع الكتابة فوقه بنسخة قديمة). */
  onLexiconSaved?: (lexicon: ChatLexiconConfig, version: number) => void;
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * «تعلّم الدردشة»: الرسائل الحرة التي لم يفهمها المحلّل المحلي، مجمّعة
 * ومجهولة الهوية، لفرزها ثم إضافتها للمعجم (الخطوة 2 من خارطة تعلّم الدردشة).
 */
export function ChatInsightsTab({
  refreshNonce = 0,
  onNotify,
  onError,
  canEditLexicon = false,
  onLexiconSaved,
}: ChatInsightsTabProps) {
  const [status, setStatus] = useState<StatusFilter>("new");
  const [sort, setSort] = useState<SortMode>("hits");
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [data, setData] = useState<ListResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [linkIntents, setLinkIntents] = useState<Record<number, ChatLexiconIntent>>({});
  const [lexiconNonce, setLexiconNonce] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await adminApi.admin.listUnmatchedChat.query({
        status,
        sort,
        search: appliedSearch || undefined,
        limit: 200,
      });
      setData(result ?? null);
      setSelected(new Set());
    } catch (cause) {
      onError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, [status, sort, appliedSearch, onError]);

  useEffect(() => {
    void load();
  }, [load, refreshNonce]);

  useEffect(() => {
    const handle = setTimeout(() => setAppliedSearch(search.trim()), 350);
    return () => clearTimeout(handle);
  }, [search]);

  const items = useMemo(() => data?.items ?? [], [data]);
  const allSelected = items.length > 0 && items.every((item) => selected.has(item.id));
  const totalMessages = data
    ? UNMATCHED_CHAT_STATUSES.reduce((sum, key) => sum + data.totals[key].messages, 0)
    : 0;

  const toggle = (id: number) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const runBulk = async (action: UnmatchedChatStatus | "delete", ids: number[]) => {
    if (ids.length === 0) return;
    if (action === "delete" && !window.confirm(`حذف ${ids.length} رسالة نهائيًا؟`)) return;
    setLoading(true);
    try {
      if (action === "delete") {
        await adminApi.admin.deleteUnmatchedChat.mutate({ ids });
        onNotify(`حُذفت ${ids.length} رسالة.`);
      } else {
        await adminApi.admin.updateUnmatchedChatStatus.mutate({ ids, status: action });
        onNotify(`نُقلت ${ids.length} رسالة إلى «${UNMATCHED_CHAT_STATUS_LABELS[action]}».`);
      }
      await load();
    } catch (cause) {
      onError(errorMessage(cause));
      setLoading(false);
    }
  };

  const linkToIntent = async (id: number, text: string, overrideIntent?: ChatLexiconIntent) => {
    const intent = overrideIntent ?? linkIntents[id] ?? "praise";
    setLoading(true);
    try {
      const result = await adminApi.admin.addChatLexiconPhrase.mutate({ text, intent, messageIds: [id] });
      if (result) {
        onLexiconSaved?.(result.lexicon, result.version);
        onNotify(
          result.alreadyPresent
            ? `«${result.phrase}» مربوطة مسبقًا بنية «${CHAT_LEXICON_INTENT_LABELS[intent]}».`
            : `رُبطت «${result.phrase}» بنية «${CHAT_LEXICON_INTENT_LABELS[intent]}».`,
        );
      }
      setLexiconNonce((value) => value + 1);
      await load();
    } catch (cause) {
      onError(errorMessage(cause));
      setLoading(false);
    }
  };

  const exportCsv = () => {
    const header = "text,hits,addressee,status,firstSeenAt,lastSeenAt";
    const rows = items.map((item) =>
      [
        csvCell(item.text),
        item.hits,
        item.addressee,
        item.status,
        new Date(item.firstSeenAt).toISOString(),
        new Date(item.lastSeenAt).toISOString(),
      ].join(","),
    );
    downloadCsv([header, ...rows].join("\n"), `chat-unmatched-${status}.csv`);
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify("نُسخ النص.");
    } catch {
      onError("تعذّر النسخ من المتصفح.");
    }
  };

  const selectedIds = [...selected];

  return (
    <div className="adm-stack">
      <section className="adm-card">
        <div className="adm-card-header">
          <div className="adm-title-group">
            <h2 className="adm-card-title">تعلّم الدردشة</h2>
            <span className="adm-count-pill">{totalMessages}</span>
          </div>
          <div className="adm-chip-row">
            <button type="button" className="adm-btn adm-btn-secondary adm-btn-sm" disabled={loading || items.length === 0} onClick={exportCsv}>
              تصدير CSV
            </button>
            <button type="button" className="adm-btn adm-btn-secondary adm-btn-sm" disabled={loading} onClick={() => void load()}>
              {loading ? "جارٍ التحديث…" : "تحديث"}
            </button>
          </div>
        </div>

        <p className="adm-hint">
          رسائل كتبها اللاعبون ولم تفهمها الشخصيات. تصل دون اسم أو حساب أو عنوان IP، وبعد إخفاء الأرقام الطويلة والروابط والبريد.
          الرسائل الأكثر تكرارًا هي الأولى بالإضافة إلى المعجم.
          {data ? ` السعة: ${totalMessages} / ${data.capacity}.` : ""}
        </p>

        <div className="adm-chip-row" role="tablist" aria-label="حالة الرسائل">
          {[...UNMATCHED_CHAT_STATUSES, "all" as const].map((key) => {
            const count = key === "all" ? totalMessages : data?.totals[key].messages ?? 0;
            const label = key === "all" ? "الكل" : UNMATCHED_CHAT_STATUS_LABELS[key];
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={status === key}
                className={`adm-chip${status === key ? " adm-chip-active" : ""}`}
                onClick={() => setStatus(key)}
              >
                {label} ({count})
              </button>
            );
          })}
        </div>

        <div className="adm-row-between">
          <input
            type="search"
            className="adm-input"
            placeholder="ابحث داخل الرسائل…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <select
            className="adm-select"
            aria-label="الترتيب"
            value={sort}
            onChange={(event) => setSort(event.target.value as SortMode)}
          >
            <option value="hits">الأكثر تكرارًا</option>
            <option value="recent">الأحدث</option>
          </select>
        </div>

        {items.length > 0 ? (
          <div className="adm-chip-row">
            <label className="adm-hint">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={() => setSelected(allSelected ? new Set() : new Set(items.map((item) => item.id)))}
              />{" "}
              تحديد الكل ({selected.size})
            </label>
            <button type="button" className="adm-btn adm-btn-secondary adm-btn-sm" disabled={loading || selected.size === 0} onClick={() => void runBulk("reviewed", selectedIds)}>
              تمت المراجعة
            </button>
            <button type="button" className="adm-btn adm-btn-secondary adm-btn-sm" disabled={loading || selected.size === 0} onClick={() => void runBulk("dismissed", selectedIds)}>
              استبعاد
            </button>
            <button type="button" className="adm-btn adm-btn-secondary adm-btn-sm" disabled={loading || selected.size === 0} onClick={() => void runBulk("new", selectedIds)}>
              إعادة إلى الجديدة
            </button>
            <button type="button" className="adm-btn adm-btn-danger adm-btn-sm" disabled={loading || selected.size === 0} onClick={() => void runBulk("delete", selectedIds)}>
              حذف
            </button>
          </div>
        ) : null}

        {items.length === 0 ? (
          <p className="adm-empty">
            {loading
              ? "جارٍ التحميل…"
              : appliedSearch
                ? "لا توجد رسائل مطابقة للبحث."
                : "لا توجد رسائل في هذه الحالة بعد. ستظهر هنا عندما يكتب اللاعبون رسائل لا تفهمها الشخصيات."}
          </p>
        ) : (
          <div className="adm-stack">
            {items.map((item) => {
              const suggested =
                item.suggestedIntent &&
                (CHAT_LEXICON_INTENTS as readonly string[]).includes(item.suggestedIntent)
                  ? (item.suggestedIntent as ChatLexiconIntent)
                  : null;
              const selectedIntent = linkIntents[item.id] ?? suggested ?? "praise";
              return (
                <div key={item.id} className="adm-item-box">
                  <div className="adm-row-between">
                    <label className="adm-audit-title">
                      <input type="checkbox" checked={selected.has(item.id)} onChange={() => toggle(item.id)} /> {item.text}
                    </label>
                    <span className="adm-count-pill" title="عدد مرات الكتابة">×{item.hits}</span>
                  </div>
                  <p className="adm-hint">
                    {UNMATCHED_CHAT_ADDRESSEE_LABELS[item.addressee as UnmatchedChatAddressee] ?? item.addressee}
                    {" · "}
                    {UNMATCHED_CHAT_STATUS_LABELS[item.status]}
                    {" · آخر ظهور: "}
                    {formatDate(item.lastSeenAt)}
                    {" · أول ظهور: "}
                    {formatDate(item.firstSeenAt)}
                  </p>
                  {suggested ? (
                    <div className="adm-chip-row">
                      <span className="adm-badge adm-badge-gold">
                        اقتراح ذكي: {CHAT_LEXICON_INTENT_LABELS[suggested]}
                        {typeof item.suggestedConfidence === "number" ? ` (${item.suggestedConfidence}%)` : ""}
                      </span>
                      {canEditLexicon ? (
                        <button
                          type="button"
                          className="adm-btn adm-btn-success adm-btn-sm"
                          disabled={loading}
                          onClick={() => void linkToIntent(item.id, item.text, suggested)}
                        >
                          اعتماد الاقتراح
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  <div className="adm-chip-row">
                    <button type="button" className="adm-chip" onClick={() => void copyText(item.text)}>
                      نسخ
                    </button>
                    {canEditLexicon ? (
                      <>
                        <select
                          className="adm-select"
                          aria-label="النية المقصودة"
                          value={selectedIntent}
                          onChange={(event) =>
                            setLinkIntents((current) => ({ ...current, [item.id]: event.target.value as ChatLexiconIntent }))
                          }
                        >
                          {CHAT_LEXICON_INTENTS.map((intent) => (
                            <option key={intent} value={intent}>
                              {CHAT_LEXICON_INTENT_LABELS[intent]}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="adm-chip adm-chip-active"
                          disabled={loading}
                          onClick={() => void linkToIntent(item.id, item.text, selectedIntent)}
                        >
                          ربط بنية
                        </button>
                      </>
                    ) : null}
                    {item.status !== "reviewed" ? (
                      <button type="button" className="adm-chip" disabled={loading} onClick={() => void runBulk("reviewed", [item.id])}>
                        تمت المراجعة
                      </button>
                    ) : null}
                    {item.status !== "dismissed" ? (
                      <button type="button" className="adm-chip" disabled={loading} onClick={() => void runBulk("dismissed", [item.id])}>
                        استبعاد
                      </button>
                    ) : null}
                    {item.status !== "new" ? (
                      <button type="button" className="adm-chip" disabled={loading} onClick={() => void runBulk("new", [item.id])}>
                        إعادة إلى الجديدة
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
      <ChatLexiconEditor
        reloadNonce={lexiconNonce + refreshNonce}
        canEdit={canEditLexicon}
        onNotify={onNotify}
        onError={onError}
        onSaved={onLexiconSaved}
      />
    </div>
  );
}

export default ChatInsightsTab;
