import { useCallback, useEffect, useMemo, useState } from "react";

import {
  CHAT_LEXICON_INTENT_LABELS,
  type ChatLexiconIntent,
} from "../../../shared/chat-lexicon";
import { errorMessage, formatDate } from "../lib/format";
import { adminApi } from "../lib/trpc";

type DecisionsResponse = Awaited<ReturnType<typeof adminApi.admin.getChatClassifierDecisions.query>>;
type ClassifierDecision = DecisionsResponse["decisions"][number];
type ClassifierStatus = DecisionsResponse["status"];
type TestResult = NonNullable<Awaited<ReturnType<typeof adminApi.admin.testChatClassifier.mutate>>>;

type DecisionFilter = "all" | "accepted" | "other" | "players";

const SOURCE_LABELS: Record<ClassifierDecision["source"], string> = {
  semantic: "مقبول ✓",
  cache: "كاش",
  low_confidence: "ثقة منخفضة",
  warming: "قيد التجهيز",
  daily_limit: "السقف اليومي",
  timeout: "تجاوز المهلة",
  disabled: "متوقف",
  unavailable: "غير متاح",
  invalid: "نص قصير",
};

const QUERY_TOPIC_LABELS: Record<string, string> = {
  trump: "الطرنيب",
  contract: "الطلب",
  score: "النتيجة",
  turn: "الدور",
  remaining: "اللطشات المتبقية",
};

function fastIntentLabel(intent: string, queryTopic: string | null): string {
  if (intent === "fallback") return "غير مفهومة محليًا ← تُحوَّل للمصنّف الدلالي";
  if (intent === "game_query") {
    const topic = queryTopic ? QUERY_TOPIC_LABELS[queryTopic] ?? queryTopic : null;
    return topic ? `سؤال مباشر عن الجولة (${topic})` : "سؤال مباشر عن الجولة";
  }
  return CHAT_LEXICON_INTENT_LABELS[intent as ChatLexiconIntent] ?? intent;
}

function sourceBadgeClass(source: ClassifierDecision["source"], accepted: boolean): string {
  if (accepted) return "adm-badge adm-badge-gold";
  if (source === "timeout" || source === "unavailable" || source === "daily_limit") {
    return "adm-badge adm-badge-danger";
  }
  return "adm-badge adm-badge-neutral";
}

export interface ChatClassifierMonitorProps {
  reloadNonce: number;
  canEdit: boolean;
  onStatusSync?: (status: ClassifierStatus) => void;
  onQuickLinkPhrase?: (text: string, intent: ChatLexiconIntent) => Promise<void> | void;
  onNotify: (message: string) => void;
  onError: (message: string) => void;
}

/**
 * مختبر فوري + سجل القرارات الأخيرة للمصنّف الدلالي المحلي (ONNX INT8) داخل تبويب تعلّم الدردشة.
 */
export function ChatClassifierMonitor({
  reloadNonce,
  canEdit,
  onStatusSync,
  onQuickLinkPhrase,
  onNotify,
  onError,
}: ChatClassifierMonitorProps) {
  const [testText, setTestText] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [linkingKey, setLinkingKey] = useState<string | null>(null);

  const [decisions, setDecisions] = useState<ClassifierDecision[]>([]);
  const [loadingLog, setLoadingLog] = useState(false);
  const [clearingLog, setClearingLog] = useState(false);
  const [filter, setFilter] = useState<DecisionFilter>("all");

  const loadDecisions = useCallback(async () => {
    setLoadingLog(true);
    try {
      const res = await adminApi.admin.getChatClassifierDecisions.query({ limit: 40 });
      setDecisions(res.decisions);
      onStatusSync?.(res.status);
    } catch (cause) {
      onError(errorMessage(cause));
    } finally {
      setLoadingLog(false);
    }
  }, [onError, onStatusSync]);

  useEffect(() => {
    void loadDecisions();
  }, [loadDecisions, reloadNonce]);

  const runTest = async () => {
    const clean = testText.trim();
    if (clean.length < 2) {
      onError("اكتب عبارة من حرفين على الأقل للاختبار.");
      return;
    }
    setTesting(true);
    try {
      const result = await adminApi.admin.testChatClassifier.mutate({ text: clean });
      if (result) {
        setTestResult(result);
        onStatusSync?.(result.status);
      }
      await loadDecisions();
    } catch (cause) {
      onError(errorMessage(cause));
    } finally {
      setTesting(false);
    }
  };

  const clearLog = async () => {
    setClearingLog(true);
    try {
      const res = await adminApi.admin.clearChatClassifierDecisions.mutate();
      setDecisions([]);
      onStatusSync?.(res.status);
      onNotify("تم مسح سجل قرارات المصنّف.");
    } catch (cause) {
      onError(errorMessage(cause));
    } finally {
      setClearingLog(false);
    }
  };

  const handleQuickLink = async (key: string, text: string, intent: ChatLexiconIntent) => {
    if (!onQuickLinkPhrase) return;
    setLinkingKey(key);
    try {
      await onQuickLinkPhrase(text, intent);
    } finally {
      setLinkingKey(null);
    }
  };

  const filteredDecisions = useMemo(() => {
    return decisions.filter((entry) => {
      if (filter === "accepted") return entry.intent !== null;
      if (filter === "other") return entry.intent === null;
      if (filter === "players") return !entry.isAdminTest;
      return true;
    });
  }, [decisions, filter]);

  const acceptedCount = useMemo(() => decisions.filter((entry) => entry.intent !== null).length, [decisions]);
  const playerCount = useMemo(() => decisions.filter((entry) => !entry.isAdminTest).length, [decisions]);

  const suggestedTestIntent: ChatLexiconIntent | null =
    testResult?.semantic.intent ?? testResult?.semantic.topCandidates[0]?.intent ?? null;

  return (
    <div className="adm-stack">
      <div className="adm-item-box">
        <div className="adm-row-between">
          <span className="adm-audit-title">مختبر المصنّف الفوري</span>
          <span className="adm-hint">لا يستهلك السقف اليومي ولا يغيّر بيانات اللاعبين</span>
        </div>
        <div className="adm-row-between">
          <input
            type="text"
            className="adm-input"
            placeholder="جرّب جملة مثل: والله إنك مبدع أو ورقنا ضايع اليوم…"
            maxLength={120}
            value={testText}
            onChange={(event) => setTestText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void runTest();
              }
            }}
          />
          <button
            type="button"
            className="adm-btn adm-btn-primary adm-btn-sm"
            disabled={testing || testText.trim().length < 2}
            onClick={() => void runTest()}
          >
            {testing ? "جارٍ الاختبار…" : "اختبار"}
          </button>
        </div>

        {testResult ? (
          <div className="adm-stack">
            <div className="adm-chip-row">
              <span className="adm-hint">المعجم السريع (0ms):</span>
              <span
                className={
                  testResult.fast.intent === "fallback"
                    ? "adm-badge adm-badge-neutral"
                    : "adm-badge adm-badge-active"
                }
              >
                {fastIntentLabel(testResult.fast.intent, testResult.fast.queryTopic)}
                {testResult.fast.intent !== "fallback" && testResult.fast.intent !== "game_query"
                  ? testResult.fast.fromLexicon
                    ? " · معجمك المتعلَّم"
                    : " · المعجم المدمج"
                  : ""}
              </span>
            </div>

            <div className="adm-chip-row">
              <span className="adm-hint">المصنّف الدلالي (ONNX):</span>
              <span className={sourceBadgeClass(testResult.semantic.source, testResult.semantic.intent !== null)}>
                {SOURCE_LABELS[testResult.semantic.source]}
                {testResult.semantic.intent
                  ? ` · ${CHAT_LEXICON_INTENT_LABELS[testResult.semantic.intent]} (${Math.round(testResult.semantic.confidence * 100)}%)`
                  : ""}
              </span>
              <span className="adm-hint">
                {testResult.semantic.latencyMs}ms
                {testResult.semantic.bestScore > 0
                  ? ` · تشابه ${Math.round(testResult.semantic.bestScore * 100)}% · فارق ${(testResult.semantic.margin * 100).toFixed(1)}%`
                  : ""}
              </span>
            </div>

            {testResult.semantic.topCandidates.length > 0 ? (
              <div className="adm-chip-row">
                <span className="adm-hint">أقرب 3 نوايا:</span>
                {testResult.semantic.topCandidates.map((cand) => (
                  <span key={cand.intent} className="adm-badge adm-badge-neutral">
                    {CHAT_LEXICON_INTENT_LABELS[cand.intent]} ({Math.round(cand.score * 100)}%)
                  </span>
                ))}
              </div>
            ) : null}

            {canEdit && onQuickLinkPhrase && suggestedTestIntent && testResult.semantic.sanitizedText.length >= 2 ? (
              <div className="adm-chip-row">
                <button
                  type="button"
                  className="adm-btn adm-btn-secondary adm-btn-sm"
                  disabled={linkingKey === "test"}
                  onClick={() =>
                    void handleQuickLink("test", testResult.text, suggestedTestIntent)
                  }
                >
                  {linkingKey === "test"
                    ? "جارٍ الربط…"
                    : `إضافة «${testResult.text}» لمعجم «${CHAT_LEXICON_INTENT_LABELS[suggestedTestIntent]}»`}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="adm-item-box">
        <div className="adm-row-between">
          <div className="adm-title-group">
            <span className="adm-audit-title">سجل قرارات المصنّف الأخيرة</span>
            <span className="adm-count-pill">{decisions.length}</span>
          </div>
          <div className="adm-chip-row">
            <button
              type="button"
              className="adm-btn adm-btn-secondary adm-btn-sm"
              disabled={loadingLog}
              onClick={() => void loadDecisions()}
            >
              {loadingLog ? "جارٍ التحديث…" : "تحديث السجل"}
            </button>
            {canEdit && decisions.length > 0 ? (
              <button
                type="button"
                className="adm-btn adm-btn-secondary adm-btn-sm"
                disabled={clearingLog}
                onClick={() => void clearLog()}
              >
                {clearingLog ? "جارٍ المسح…" : "مسح السجل"}
              </button>
            ) : null}
          </div>
        </div>

        <p className="adm-hint">
          يعرض آخر 40 قرارًا اتخذها المصنّف على الخادم (بنصوص مجهولة ومقنّعة، في الذاكرة الحية دون حفظ بيانات شخصية).
        </p>

        <div className="adm-chip-row" role="tablist" aria-label="تصفية سجل القرارات">
          {(
            [
              ["all", `الكل (${decisions.length})`],
              ["accepted", `مقبول (${acceptedCount})`],
              ["other", `مرفوض/أخرى (${decisions.length - acceptedCount})`],
              ["players", `رسائل اللاعبين فقط (${playerCount})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={filter === key}
              className={`adm-chip${filter === key ? " adm-chip-active" : ""}`}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {filteredDecisions.length === 0 ? (
          <p className="adm-empty">
            {loadingLog
              ? "جارٍ تحميل السجل…"
              : "لا توجد قرارات مسجّلة في هذه الفئة بعد. جرّب عبارة في المختبر أعلاه أو انتظر رسائل اللاعبين."}
          </p>
        ) : (
          <div className="adm-stack">
            {filteredDecisions.map((entry) => (
              <div key={entry.id} className="adm-item-box">
                <div className="adm-row-between">
                  <span className="adm-audit-title">{entry.text}</span>
                  <div className="adm-chip-row">
                    {entry.isAdminTest ? <span className="adm-badge adm-badge-neutral">اختبار</span> : null}
                    <span className={sourceBadgeClass(entry.source, entry.intent !== null)}>
                      {SOURCE_LABELS[entry.source]}
                      {entry.intent
                        ? ` · ${CHAT_LEXICON_INTENT_LABELS[entry.intent]} (${Math.round(entry.confidence * 100)}%)`
                        : ""}
                    </span>
                  </div>
                </div>
                <p className="adm-hint">
                  {formatDate(entry.at)}
                  {" · "}
                  {entry.latencyMs}ms
                </p>
                {entry.topCandidates.length > 0 ? (
                  <div className="adm-chip-row">
                    {entry.topCandidates.map((cand) => (
                      <span key={cand.intent} className="adm-badge adm-badge-neutral">
                        {CHAT_LEXICON_INTENT_LABELS[cand.intent]} ({Math.round(cand.score * 100)}%)
                      </span>
                    ))}
                    {canEdit && onQuickLinkPhrase && entry.intent && !entry.isAdminTest ? (
                      <button
                        type="button"
                        className="adm-btn adm-btn-success adm-btn-sm"
                        disabled={linkingKey === `dec-${entry.id}`}
                        onClick={() => void handleQuickLink(`dec-${entry.id}`, entry.text, entry.intent!)}
                      >
                        {linkingKey === `dec-${entry.id}` ? "جارٍ…" : "اعتماد للمعجم"}
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
