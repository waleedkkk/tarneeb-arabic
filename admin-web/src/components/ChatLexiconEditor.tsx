import { useCallback, useEffect, useMemo, useState } from "react";

import {
  CHAT_LEXICON_AUDIENCE_LABELS,
  CHAT_LEXICON_AUDIENCES,
  CHAT_LEXICON_INTENT_LABELS,
  CHAT_LEXICON_INTENTS,
  CHAT_LEXICON_PHRASE_MAX,
  CHAT_LEXICON_PHRASES_PER_INTENT_MAX,
  CHAT_LEXICON_REPLIES_MAX,
  CHAT_LEXICON_REPLY_INTENTS,
  CHAT_LEXICON_VOICE_LABELS,
  CHAT_LEXICON_VOICES,
  CHAT_REPLY_PLACEHOLDERS,
  CHAT_REPLY_RAW_MAX,
  DEFAULT_SEMANTIC_DAILY_LIMIT,
  SEMANTIC_DAILY_LIMIT_MAX,
  SEMANTIC_DAILY_LIMIT_MIN,
  renderReplyPreview,
  validateCustomReplyLine,
  type ChatLexiconAudience,
  type ChatLexiconConfig,
  type ChatLexiconIntent,
  type ChatLexiconReply,
  type ChatLexiconReplyIntent,
  type ChatLexiconVoice,
} from "../../../shared/chat-lexicon";
import { errorMessage } from "../lib/format";
import { adminApi } from "../lib/trpc";
import { ChatClassifierMonitor } from "./ChatClassifierMonitor";
import { ToggleSwitch } from "./ToggleSwitch";

export interface ChatLexiconEditorProps {
  /** يزداد بعد «ربط بنية» من قائمة الرسائل لإعادة تحميل المعجم. */
  reloadNonce: number;
  canEdit: boolean;
  onNotify: (message: string) => void;
  onError: (message: string) => void;
  onSaved?: (lexicon: ChatLexiconConfig, version: number) => void;
}

const EMPTY_LEXICON: ChatLexiconConfig = {
  enabled: true,
  extraPhrases: {},
  extraReplies: [],
  semanticFallbackEnabled: false,
  semanticDailyLimit: DEFAULT_SEMANTIC_DAILY_LIMIT,
};

type ClassifierStatus = Awaited<ReturnType<typeof adminApi.admin.getChatClassifierStatus.query>>;

const CLASSIFIER_STATUS_LABELS: Record<ClassifierStatus["status"], string> = {
  idle: "غير محمّل بعد",
  loading: "جارٍ التحميل…",
  ready: "جاهز ✓",
  unavailable: "غير متاح",
};

/**
 * محرّر معجم الدردشة: عبارات لكل نية + ردود إضافية لكل صوت شخصية + التحكم بالمصنّف الدلالي المحلي،
 * مع معاينة حية وأسباب رفض فورية (نفس حراسة الخادم) قبل الحفظ.
 */
export function ChatLexiconEditor({ reloadNonce, canEdit, onNotify, onError, onSaved }: ChatLexiconEditorProps) {
  const [saved, setSaved] = useState<ChatLexiconConfig | null>(null);
  const [draft, setDraft] = useState<ChatLexiconConfig>(EMPTY_LEXICON);
  const [loading, setLoading] = useState(false);
  const [warming, setWarming] = useState(false);
  const [classifierStatus, setClassifierStatus] = useState<ClassifierStatus | null>(null);
  const [phraseIntent, setPhraseIntent] = useState<ChatLexiconIntent>("praise");
  const [phraseText, setPhraseText] = useState("");
  const [replyVoice, setReplyVoice] = useState<ChatLexiconVoice>("walid");
  const [replyIntent, setReplyIntent] = useState<ChatLexiconReplyIntent>("praise");
  const [replyAudience, setReplyAudience] = useState<ChatLexiconAudience>("any");
  const [replyText, setReplyText] = useState("");
  const [voiceFilter, setVoiceFilter] = useState<ChatLexiconVoice | "all">("all");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [result, statusRes] = await Promise.all([
        adminApi.admin.getChatLexicon.query(),
        adminApi.admin.getChatClassifierStatus.query().catch(() => null),
      ]);
      if (result) {
        setSaved(result.lexicon);
        setDraft(result.lexicon);
      }
      if (statusRes) setClassifierStatus(statusRes);
    } catch (cause) {
      onError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, [onError]);

  const handleWarmup = async () => {
    setWarming(true);
    try {
      const statusRes = await adminApi.admin.warmupChatClassifier.mutate();
      setClassifierStatus(statusRes);
      if (statusRes.status === "ready") {
        onNotify(`تم تجهيز المصنّف الدلالي (${statusRes.prototypeCount} مثالًا مفهرسًا).`);
      } else {
        onError(statusRes.lastError || "تعذّر تجهيز النموذج المحلي حاليًا.");
      }
    } catch (cause) {
      onError(errorMessage(cause));
    } finally {
      setWarming(false);
    }
  };

  const handleQuickLinkPhrase = useCallback(
    async (text: string, intent: ChatLexiconIntent) => {
      try {
        const result = await adminApi.admin.addChatLexiconPhrase.mutate({ text, intent });
        if (result) {
          setSaved(result.lexicon);
          setDraft(result.lexicon);
          onSaved?.(result.lexicon, result.version);
          onNotify(
            result.alreadyPresent
              ? `«${result.phrase}» مربوطة مسبقًا بنية «${CHAT_LEXICON_INTENT_LABELS[intent]}».`
              : `رُبطت «${result.phrase}» بنية «${CHAT_LEXICON_INTENT_LABELS[intent]}».`,
          );
        }
      } catch (cause) {
        onError(errorMessage(cause));
      }
    },
    [onError, onNotify, onSaved],
  );

  useEffect(() => {
    void load();
  }, [load, reloadNonce]);

  const dirty = saved !== null && JSON.stringify(saved) !== JSON.stringify(draft);
  const replyReasons = useMemo(
    () => (replyText.trim() ? validateCustomReplyLine({ voice: replyVoice, text: replyText }) : []),
    [replyText, replyVoice],
  );
  const phraseCount = CHAT_LEXICON_INTENTS.reduce((sum, intent) => sum + (draft.extraPhrases[intent]?.length ?? 0), 0);
  const visibleReplies = draft.extraReplies
    .map((reply, index) => ({ reply, index }))
    .filter(({ reply }) => voiceFilter === "all" || reply.voice === voiceFilter);

  const addPhrase = () => {
    const text = phraseText.trim().replace(/\s+/g, " ");
    if (text.length < 2) return;
    const list = draft.extraPhrases[phraseIntent] ?? [];
    if (list.includes(text)) {
      onError("العبارة موجودة مسبقًا في هذه النية.");
      return;
    }
    if (list.length >= CHAT_LEXICON_PHRASES_PER_INTENT_MAX) {
      onError(`الحد الأقصى ${CHAT_LEXICON_PHRASES_PER_INTENT_MAX} عبارة لكل نية.`);
      return;
    }
    setDraft((cur) => ({ ...cur, extraPhrases: { ...cur.extraPhrases, [phraseIntent]: [...list, text] } }));
    setPhraseText("");
  };

  const removePhrase = (intent: ChatLexiconIntent, phrase: string) => {
    setDraft((cur) => {
      const next = (cur.extraPhrases[intent] ?? []).filter((item) => item !== phrase);
      const extraPhrases = { ...cur.extraPhrases };
      if (next.length > 0) extraPhrases[intent] = next;
      else delete extraPhrases[intent];
      return { ...cur, extraPhrases };
    });
  };

  const addReply = () => {
    const text = replyText.trim();
    if (!text || replyReasons.length > 0) return;
    if (draft.extraReplies.length >= CHAT_LEXICON_REPLIES_MAX) {
      onError(`الحد الأقصى ${CHAT_LEXICON_REPLIES_MAX} ردًا مخصصًا.`);
      return;
    }
    const reply: ChatLexiconReply = { voice: replyVoice, intent: replyIntent, audience: replyAudience, text };
    setDraft((cur) => ({ ...cur, extraReplies: [...cur.extraReplies, reply] }));
    setReplyText("");
  };

  const removeReply = (index: number) =>
    setDraft((cur) => ({ ...cur, extraReplies: cur.extraReplies.filter((_, i) => i !== index) }));

  const save = async () => {
    setLoading(true);
    try {
      const result = await adminApi.admin.saveChatLexicon.mutate({ lexicon: draft });
      if (result) {
        setSaved(result.lexicon);
        setDraft(result.lexicon);
        onSaved?.(result.lexicon, result.version);
      }
      onNotify("حُفظ معجم الدردشة وسيصل للاعبين مع تحديث الإعدادات.");
    } catch (cause) {
      onError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="adm-card">
      <div className="adm-card-header">
        <div className="adm-title-group">
          <h2 className="adm-card-title">معجم الدردشة</h2>
          <span className="adm-count-pill" title="عبارات / ردود">
            {phraseCount} / {draft.extraReplies.length}
          </span>
        </div>
        <div className="adm-chip-row">
          {dirty ? (
            <button type="button" className="adm-btn adm-btn-secondary adm-btn-sm" disabled={loading} onClick={() => saved && setDraft(saved)}>
              تراجع
            </button>
          ) : null}
          <button type="button" className="adm-btn adm-btn-success adm-btn-sm" disabled={!canEdit || !dirty || loading} onClick={() => void save()}>
            {loading ? "جارٍ…" : "حفظ المعجم"}
          </button>
        </div>
      </div>

      <p className="adm-hint">
        العبارات تُفحص بعد المعجم المدمج وقبل «لم أفهم»، فلا تغيّر فهم الرسائل المعروفة. الردود تُضاف لبنك الشخصية وتمر بنفس حراسة اللهجة
        الفلسطينية والطول (≤50 حرفًا بعد التعويض) والتأنيث. كل حفظ يُسجَّل في سجل النسخ ويمكن استرجاعه.
        {canEdit ? "" : " (التعديل متاح للمشرف العام فقط.)"}
      </p>

      <ToggleSwitch
        label="تفعيل المعجم المتعلَّم"
        description="إيقافه يعيد الشخصيات للمعجم والردود المدمجة فقط دون حذف شيء."
        checked={draft.enabled}
        disabled={!canEdit}
        onChange={(value) => setDraft((cur) => ({ ...cur, enabled: value }))}
      />

      <div className="adm-item-box">
        <div className="adm-row-between">
          <span className="adm-audit-title">المصنّف الدلالي المحلي (ONNX INT8)</span>
          {classifierStatus ? (
            <span className={`adm-badge ${classifierStatus.status === "ready" ? "adm-badge-gold" : classifierStatus.status === "unavailable" ? "adm-badge-danger" : "adm-badge-neutral"}`}>
              {CLASSIFIER_STATUS_LABELS[classifierStatus.status]}
              {classifierStatus.backend ? ` · ${classifierStatus.backend}` : ""}
            </span>
          ) : null}
        </div>
        <ToggleSwitch
          label="تفعيل التصنيف الدلالي المحلي للرسائل غير المفهومة"
          description="يعمل محليًا على الخادم (نموذج multilingual-e5-small مكمّم INT8) لتصنيف النية فقط ضمن مهلة 900ms دون تأخير اللعب، ويحفظ اقتراحات عالية الثقة لاعتمادها بنقرة."
          checked={draft.semanticFallbackEnabled}
          disabled={!canEdit}
          onChange={(value) => setDraft((cur) => ({ ...cur, semanticFallbackEnabled: value }))}
        />
        <div className="adm-row-between">
          <label className="adm-field" style={{ flex: 1 }}>
            <span className="adm-hint">
              السقف اليومي للطلبات ({SEMANTIC_DAILY_LIMIT_MIN} – {SEMANTIC_DAILY_LIMIT_MAX})
            </span>
            <input
              type="number"
              className="adm-input"
              min={SEMANTIC_DAILY_LIMIT_MIN}
              max={SEMANTIC_DAILY_LIMIT_MAX}
              value={draft.semanticDailyLimit}
              disabled={!canEdit}
              onChange={(event) => {
                const parsed = Number.parseInt(event.target.value, 10);
                if (Number.isFinite(parsed)) {
                  setDraft((cur) => ({
                    ...cur,
                    semanticDailyLimit: Math.min(SEMANTIC_DAILY_LIMIT_MAX, Math.max(SEMANTIC_DAILY_LIMIT_MIN, parsed)),
                  }));
                }
              }}
            />
          </label>
          {canEdit ? (
            <button
              type="button"
              className="adm-btn adm-btn-secondary adm-btn-sm"
              disabled={warming || loading}
              onClick={() => void handleWarmup()}
            >
              {warming ? "جارٍ تجهيز النموذج…" : "تجهيز النموذج الآن"}
            </button>
          ) : null}
        </div>
        {classifierStatus ? (
          <p className="adm-hint">
            اليوم ({classifierStatus.todayKey}): {classifierStatus.dailyRequests} طلب
            {" · "}كاش: {classifierStatus.dailyCacheHits}
            {" · "}مقبول (≥70%): {classifierStatus.dailyAccepted}
            {" · "}متوسط الزمن: {classifierStatus.avgLatencyMs}ms
            {" · "}أمثلة مفهرسة: {classifierStatus.prototypeCount}
            {classifierStatus.lastError ? ` · آخر خطأ: ${classifierStatus.lastError}` : ""}
          </p>
        ) : null}
      </div>

      <ChatClassifierMonitor
        reloadNonce={reloadNonce}
        canEdit={canEdit}
        onStatusSync={setClassifierStatus}
        onQuickLinkPhrase={handleQuickLinkPhrase}
        onNotify={onNotify}
        onError={onError}
      />

      <h3 className="adm-sub-label">العبارات حسب النية</h3>
      <div className="adm-row-between">
        <select className="adm-select" aria-label="النية" value={phraseIntent} onChange={(event) => setPhraseIntent(event.target.value as ChatLexiconIntent)}>
          {CHAT_LEXICON_INTENTS.map((intent) => (
            <option key={intent} value={intent}>
              {CHAT_LEXICON_INTENT_LABELS[intent]}
            </option>
          ))}
        </select>
        <input
          className="adm-input"
          placeholder="عبارة جديدة، مثل: زبطت معنا"
          maxLength={CHAT_LEXICON_PHRASE_MAX}
          value={phraseText}
          disabled={!canEdit}
          onChange={(event) => setPhraseText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") addPhrase();
          }}
        />
        <button type="button" className="adm-btn adm-btn-secondary adm-btn-sm" disabled={!canEdit || phraseText.trim().length < 2} onClick={addPhrase}>
          إضافة
        </button>
      </div>
      {phraseCount === 0 ? (
        <p className="adm-empty">لا عبارات متعلَّمة بعد. اربط رسائل من القائمة أعلاه أو أضف عبارة يدويًا.</p>
      ) : (
        <div className="adm-stack">
          {CHAT_LEXICON_INTENTS.filter((intent) => (draft.extraPhrases[intent]?.length ?? 0) > 0).map((intent) => (
            <div key={intent} className="adm-item-box">
              <span className="adm-audit-title">
                {CHAT_LEXICON_INTENT_LABELS[intent]} ({draft.extraPhrases[intent]?.length})
              </span>
              <div className="adm-chip-row">
                {(draft.extraPhrases[intent] ?? []).map((phrase) => (
                  <button
                    key={phrase}
                    type="button"
                    className="adm-chip"
                    disabled={!canEdit}
                    title="إزالة العبارة"
                    onClick={() => removePhrase(intent, phrase)}
                  >
                    {phrase} ✕
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <h3 className="adm-sub-label">ردود الشخصيات المخصصة</h3>
      <div className="adm-grid-auto">
        <select className="adm-select" aria-label="الصوت" value={replyVoice} onChange={(event) => setReplyVoice(event.target.value as ChatLexiconVoice)}>
          {CHAT_LEXICON_VOICES.map((voice) => (
            <option key={voice} value={voice}>
              {CHAT_LEXICON_VOICE_LABELS[voice]}
            </option>
          ))}
        </select>
        <select className="adm-select" aria-label="نية الرد" value={replyIntent} onChange={(event) => setReplyIntent(event.target.value as ChatLexiconReplyIntent)}>
          {CHAT_LEXICON_REPLY_INTENTS.map((intent) => (
            <option key={intent} value={intent}>
              {CHAT_LEXICON_INTENT_LABELS[intent]}
            </option>
          ))}
        </select>
        <select className="adm-select" aria-label="الجمهور" value={replyAudience} onChange={(event) => setReplyAudience(event.target.value as ChatLexiconAudience)}>
          {CHAT_LEXICON_AUDIENCES.map((audience) => (
            <option key={audience} value={audience}>
              {CHAT_LEXICON_AUDIENCE_LABELS[audience]}
            </option>
          ))}
        </select>
      </div>
      <input
        className="adm-input"
        placeholder="نص الرد بلهجة فلسطينية…"
        maxLength={CHAT_REPLY_RAW_MAX}
        value={replyText}
        disabled={!canEdit}
        onChange={(event) => setReplyText(event.target.value)}
      />
      <p className="adm-hint">المتغيرات المسموحة: {CHAT_REPLY_PLACEHOLDERS.join(" ")}</p>
      {replyText.trim() ? (
        <div className="adm-item-box">
          <span className="adm-hint">
            معاينة ({CHAT_LEXICON_VOICE_LABELS[replyVoice]}): {renderReplyPreview(replyText.trim())}
          </span>
          {replyReasons.length > 0 ? (
            <ul className="adm-stack">
              {replyReasons.map((reason) => (
                <li key={reason} className="adm-badge adm-badge-danger">
                  {reason}
                </li>
              ))}
            </ul>
          ) : (
            <span className="adm-badge adm-badge-neutral">مقبول ✓</span>
          )}
        </div>
      ) : null}
      <button type="button" className="adm-btn adm-btn-secondary adm-btn-sm" disabled={!canEdit || !replyText.trim() || replyReasons.length > 0} onClick={addReply}>
        إضافة الرد
      </button>

      <div className="adm-chip-row" role="tablist" aria-label="تصفية حسب الصوت">
        {(["all", ...CHAT_LEXICON_VOICES] as const).map((voice) => (
          <button
            key={voice}
            type="button"
            role="tab"
            aria-selected={voiceFilter === voice}
            className={`adm-chip${voiceFilter === voice ? " adm-chip-active" : ""}`}
            onClick={() => setVoiceFilter(voice)}
          >
            {voice === "all" ? "الكل" : CHAT_LEXICON_VOICE_LABELS[voice]}
          </button>
        ))}
      </div>
      {visibleReplies.length === 0 ? (
        <p className="adm-empty">لا ردود مخصصة لهذا الاختيار.</p>
      ) : (
        <div className="adm-stack">
          {visibleReplies.map(({ reply, index }) => (
            <div key={`${index}-${reply.text}`} className="adm-item-box adm-row-between">
              <span>
                <strong>{CHAT_LEXICON_VOICE_LABELS[reply.voice]}</strong>
                {" · "}
                {CHAT_LEXICON_INTENT_LABELS[reply.intent]}
                {" · "}
                {CHAT_LEXICON_AUDIENCE_LABELS[reply.audience]}
                {" — "}
                {reply.text}
              </span>
              <button type="button" className="adm-chip adm-chip-danger" disabled={!canEdit} onClick={() => removeReply(index)}>
                حذف
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default ChatLexiconEditor;
