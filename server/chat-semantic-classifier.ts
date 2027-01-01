/**
 * المصنّف الدلالي المحلي للدردشة (الخطوة 4 — ONNX INT8 على الخادم).
 *
 * - يعمل محليًا بالكامل على سيرفر اللعبة (لا رسوم API، لا إرسال لنصوص اللاعبين لطرف ثالث).
 * - يصنّف النية فقط من قائمة CHAT_LEXICON_INTENTS (13 نية)، بينما يبقى الرد 100% من البنك الفلسطيني المحلي.
 * - يستفيد تلقائيًا من العبارات التي يضيفها المشرف في الخطوة 2 (extraPhrases) دون إعادة تدريب.
 * - محمي بمهلة صارمة 900ms، ذاكرة مؤقتة LRU (2000 عنصر / 24 ساعة)، وسقف يومي قابل للضبط.
 */
import crypto from "crypto";
import path from "path";

import {
  CHAT_LEXICON_INTENTS,
  DEFAULT_SEMANTIC_DAILY_LIMIT,
  type ChatLexiconConfig,
  type ChatLexiconIntent,
} from "../shared/chat-lexicon";
import { sanitizeUnmatchedChatText } from "../lib/tarneeb/chat/unmatched-report";
import {
  createOnnxWorkerClient,
  resolveSemanticWorkerScriptPath,
  type OnnxWorkerClient,
} from "./chat-semantic-worker-client";

export const SEMANTIC_MODEL_ID = "Xenova/multilingual-e5-small";
export const SEMANTIC_TIMEOUT_MS = 900;
export const SEMANTIC_ACCEPT_CONFIDENCE = 0.7;
export const SEMANTIC_CACHE_MAX = 2_000;
export const SEMANTIC_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const SEMANTIC_MIN_SIMILARITY = 0.79;
export const SEMANTIC_MIN_MARGIN = 0.025;
export const SEMANTIC_DECISION_LOG_MAX = 50;

export type SemanticClassifierModelStatus = "idle" | "loading" | "ready" | "unavailable";

export type SemanticClassifySource =
  | "semantic"
  | "cache"
  | "disabled"
  | "warming"
  | "unavailable"
  | "daily_limit"
  | "timeout"
  | "low_confidence"
  | "invalid";

export interface SemanticCandidateScore {
  intent: ChatLexiconIntent;
  score: number;
}

export interface SemanticDecisionLogEntry {
  id: number;
  at: number;
  text: string;
  intent: ChatLexiconIntent | null;
  confidence: number;
  source: SemanticClassifySource;
  latencyMs: number;
  topCandidates: SemanticCandidateScore[];
  isAdminTest: boolean;
}

export interface SemanticTestResult {
  sanitizedText: string;
  intent: ChatLexiconIntent | null;
  confidence: number;
  source: SemanticClassifySource;
  latencyMs: number;
  bestScore: number;
  margin: number;
  topCandidates: SemanticCandidateScore[];
}

export interface SemanticClassifyResult {
  intent: ChatLexiconIntent | null;
  confidence: number;
  source: SemanticClassifySource;
  latencyMs: number;
}

export interface SemanticClassifierStatus {
  modelId: string;
  status: SemanticClassifierModelStatus;
  backend: "onnx-cpu" | "onnx-wasm" | "custom" | null;
  lastError: string | null;
  prototypeCount: number;
  cacheSize: number;
  recentDecisionCount: number;
  todayKey: string;
  dailyRequests: number;
  dailyCacheHits: number;
  dailyAccepted: number;
  dailyErrors: number;
  avgLatencyMs: number;
  workerIsolated: boolean;
  workerRestarts: number;
}

/** أمثلة دلالية فلسطينية/شامية لكل نية (تُدمج مع عبارات المشرف في الخطوة 2). */
export const SEMANTIC_INTENT_PROTOTYPES: Readonly<Record<ChatLexiconIntent, readonly string[]>> = {
  praise: [
    "كفو عليك يا وحش لعبك بيجنن",
    "تسلم إيديك شو هاللعبة النظيفة",
    "والله إنك فنان ومعلم طرنيب",
    "أبدعت يا شريك رفعت راسنا",
    "شغل مرتب ما شاء الله عليك",
    "برافو عليك على راسي يا غالي",
  ],
  focus: [
    "ركز معي يا شريك انتبه للورق",
    "اصحى شوي لا تغلط بالورقة الجاي",
    "حرام عليك ليش رميت هالورقة",
    "خليك صاحي وراي عد الأوراق",
    "انتبه للطرنيب لا تضيع علينا الأكلة",
    "لا تنسى شو نزل عالطاولة",
  ],
  taunt: [
    "انتو ضعاف ما بتعرفو تلعبو طرنيب",
    "تعلمو اللعب قبل ما تتحدونا",
    "شو هالمستوى الضعيف سلمو الورق",
    "راحت عليكو هالجولة ما إلكو أمل",
    "شوفو كيف بنلعب يا مبتدئين",
    "حكي فاضي بنكسركو عالطاولة",
  ],
  apology: [
    "آسف يا شريك غلطت بالورقة",
    "حقك علي ما انتبهت سامحني",
    "معلش راحت مني غصب عني",
    "بعتذر نسيت أعد الطرنيب",
    "غلطتي والله انضغطت بالورق",
    "لا تؤاخذني خربطت بهالأكلة",
  ],
  greeting: [
    "السلام عليكم يسعد مساكو يا شباب",
    "أهلا وسهلا كيفكو شو الأخبار",
    "مرحبا يا جماعة سهرة ممتعة",
    "مساء الخير منورين الطاولة",
    "صباح الخير يلا نبلش لعب",
    "هلا بالحبايب جاهزين للسهرة",
  ],
  hurry: [
    "يلا أسرع شوي نعسنا العب ورقتك",
    "شو مستني دورك يلا تحرك",
    "طولت كتير العب خلينا نمشي",
    "استعجل شوي الوقت بروح",
    "نام اللاعب يلا انزل بورقة",
    "بسرعة يا عمي ملينا الانتظار",
  ],
  laugh: [
    "هههههه متت ضحك على هالحركة",
    "والله نكتة فرطت من الضحك",
    "شو هالموقف المضحك هههه",
    "ضحكتني عن جد يا زلمة",
    "موتني ضحك عهالأكلة",
    "بتضحك هاللعبة هههه",
  ],
  tactical: [
    "اسحب الطرنيب وخلصهم منه",
    "العب كبة أو بستوني شوف نوعي",
    "معك قص ولا ناشف من الديناري",
    "لا تقص خلي الطرنيب للأخير",
    "ارمي ورقة صغيرة ووفر الأكة",
    "ارجع لنفس النوع اللي فتحته",
  ],
  luck: [
    "شو هالحظ المنحوس ورقي كله صغير",
    "ورقي ناشف ما معي ولا صورة",
    "حظي تعبان التوزيعة كلها ضدنا",
    "كل الورق العالي نزل عندهم بالحظ",
    "ماشية معكو بالحظ بس مو باللعب",
    "دخيل الله شو هالورق الميت",
  ],
  shock: [
    "مستحيل كيف قصها من وين جابتها",
    "يا ساتر راحت الأكة شو هاد",
    "يخرب بيت هالقصة شو قوية",
    "مش معقول انقصت علينا بالطرنيب",
    "يا لطيف أخدتني بالغدر صدمة",
    "واو شو هالحركة غير معقول",
  ],
  cheer: [
    "كسرناهم جبناها الجولة إلنا",
    "ولعت الطاولة هيك اللعب الصح",
    "شدو حيلكو يا شباب قربنا نفوز",
    "مبروك علينا طار طلبهم",
    "مسيطرين عالطاولة دعس للنهاية",
    "أيوا هيك يا سلام علينا",
  ],
  hospitality: [
    "وين القهوة يا جماعة بدنا فنجان سادة",
    "أحلى سهرة وأحلى شاي مع الطرنيب",
    "تفضلو قهوة عربية على حسابي",
    "جهزو الشاي والقهوة السهرة طويلة",
    "بتشربو قهوة وسط ولا سادة",
    "يسعد هالقعدة واللمة الحلوة",
  ],
  good_game: [
    "لعبة حلوة يعطيكو العافية شباب",
    "تشرفت باللعب معكو سهرة فخمة",
    "جولة ممتعة نعيدها قريب إن شاء الله",
    "كفو من الجميع روح رياضية عالية",
    "بدنا نلعب كمان جولة بعد هاي",
    "مباراة نار يسلمو إيديكو جميعا",
  ],
};

export type TextEmbedder = (texts: readonly string[]) => Promise<Float32Array[]>;

export interface SemanticClassifierOptions {
  /** دالة تضمين مخصصة (للاختبارات بدون تحميل نموذج ONNX). */
  embedTexts?: TextEmbedder;
  /** مهلة التصنيف بالمللي ثانية (الافتراضي 900ms). */
  timeoutMs?: number;
  /** دالة الوقت (للاختبارات). */
  now?: () => number;
  /** حجم ذاكرة LRU المؤقتة. */
  cacheMax?: number;
  /** عمر عنصر الذاكرة المؤقتة بالمللي ثانية. */
  cacheTtlMs?: number;
  /** تفعيل العزل داخل worker_threads عند توفر ملف العامل المبني (افتراضيًا true). */
  useWorker?: boolean;
  /** مسار مخصص لملف العامل (للاختبارات أو التهيئة المخصصة). */
  workerScriptPath?: string;
}

interface CacheEntry {
  intent: ChatLexiconIntent | null;
  confidence: number;
  topCandidates: SemanticCandidateScore[];
  expiresAt: number;
}

interface PrototypeEntry {
  intent: ChatLexiconIntent;
  vector: Float32Array;
}

export function l2Normalize(vec: Float32Array): Float32Array {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i += 1) sumSq += vec[i] * vec[i];
  const norm = Math.sqrt(sumSq);
  if (norm <= 1e-12) return vec;
  const out = new Float32Array(vec.length);
  for (let i = 0; i < vec.length; i += 1) out[i] = vec[i] / norm;
  return out;
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  for (let i = 0; i < len; i += 1) dot += a[i] * b[i];
  return dot;
}

/**
 * معايرة درجة التشابه الدلالي إلى ثقة واضحة [0..0.96] مع فحص الهامش بين أفضل نيتين
 * حتى لا تُقبل الجمل العشوائية خارج سياق الطاولة.
 */
export function calibrateSemanticConfidence(bestScore: number, margin: number): number {
  if (!Number.isFinite(bestScore) || !Number.isFinite(margin)) return 0;
  if (bestScore < SEMANTIC_MIN_SIMILARITY || margin < SEMANTIC_MIN_MARGIN) return 0;
  const simNorm = Math.min(1, Math.max(0, (bestScore - SEMANTIC_MIN_SIMILARITY) / (0.93 - SEMANTIC_MIN_SIMILARITY)));
  const marginBonus = Math.min(0.12, Math.max(0, (margin - SEMANTIC_MIN_MARGIN) * 1.5));
  return Math.round(Math.min(0.96, 0.62 + simNorm * 0.28 + marginBonus) * 100) / 100;
}

function utcDateKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function hashKey(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex").slice(0, 24);
}

function buildPrototypeList(extraPhrases?: ChatLexiconConfig["extraPhrases"]): Array<{
  intent: ChatLexiconIntent;
  text: string;
}> {
  const list: Array<{ intent: ChatLexiconIntent; text: string }> = [];
  for (const intent of CHAT_LEXICON_INTENTS) {
    const seen = new Set<string>();
    for (const sample of SEMANTIC_INTENT_PROTOTYPES[intent]) {
      const clean = sample.trim();
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      list.push({ intent, text: clean });
    }
    for (const extra of extraPhrases?.[intent] ?? []) {
      const clean = extra.trim();
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      list.push({ intent, text: clean });
    }
  }
  return list;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("SEMANTIC_TIMEOUT")), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function modelCacheDir(): string {
  const base = process.env.MEDIA_STORAGE_DIR?.trim() || "/var/lib/tarneeb-media";
  return path.join(base, "ai-models");
}

/**
 * إنشاء مثيل مصنّف دلالي محلي (ONNX INT8 أو دالة تضمين محقونة للاختبارات).
 */
export function createSemanticChatClassifier(options: SemanticClassifierOptions = {}) {
  const timeoutMs = options.timeoutMs ?? SEMANTIC_TIMEOUT_MS;
  const now = options.now ?? (() => Date.now());
  const cacheMax = options.cacheMax ?? SEMANTIC_CACHE_MAX;
  const cacheTtlMs = options.cacheTtlMs ?? SEMANTIC_CACHE_TTL_MS;

  let status: SemanticClassifierModelStatus = options.embedTexts ? "ready" : "idle";
  let backend: SemanticClassifierStatus["backend"] = options.embedTexts ? "custom" : null;
  let lastError: string | null = null;
  let embedder: TextEmbedder | null = options.embedTexts ?? null;
  let loadPromise: Promise<TextEmbedder | null> | null = null;
  let workerClient: OnnxWorkerClient | null = null;
  let workerIsolated = false;

  let indexedLexiconKey: string | null = null;
  let prototypeIndex: PrototypeEntry[] = [];
  let indexBuildPromise: Promise<void> | null = null;

  // ذاكرة LRU (Map تحفظ ترتيب الإدراج: نعيد إدراج العنصر عند القراءة)
  const cache = new Map<string, CacheEntry>();

  // سجل القرارات الأخيرة (حلقي محدود بـ 50 قرارًا، الأحدث أولًا، بنص مقنّع ومجهول الهوية)
  let nextDecisionId = 1;
  const recentDecisions: SemanticDecisionLogEntry[] = [];

  let todayKey = utcDateKey(now());
  let dailyRequests = 0;
  let dailyCacheHits = 0;
  let dailyAccepted = 0;
  let dailyErrors = 0;
  let totalLatencyMs = 0;
  let latencySamples = 0;

  function rollDailyCounters() {
    const key = utcDateKey(now());
    if (key !== todayKey) {
      todayKey = key;
      dailyRequests = 0;
      dailyCacheHits = 0;
      dailyAccepted = 0;
      dailyErrors = 0;
      totalLatencyMs = 0;
      latencySamples = 0;
    }
  }

  function recordDecision(entry: Omit<SemanticDecisionLogEntry, "id" | "at">) {
    recentDecisions.unshift({
      id: nextDecisionId++,
      at: now(),
      ...entry,
    });
    if (recentDecisions.length > SEMANTIC_DECISION_LOG_MAX) {
      recentDecisions.length = SEMANTIC_DECISION_LOG_MAX;
    }
  }

  function cacheGet(key: string): CacheEntry | null {
    const entry = cache.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= now()) {
      cache.delete(key);
      return null;
    }
    // تحديث ترتيب LRU
    cache.delete(key);
    cache.set(key, entry);
    return entry;
  }

  function cacheSet(
    key: string,
    intent: ChatLexiconIntent | null,
    confidence: number,
    topCandidates: SemanticCandidateScore[],
  ) {
    if (cache.has(key)) cache.delete(key);
    cache.set(key, { intent, confidence, topCandidates, expiresAt: now() + cacheTtlMs });
    while (cache.size > cacheMax) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  }

  async function loadOnnxBackend(): Promise<TextEmbedder | null> {
    if (embedder) return embedder;
    if (loadPromise) return loadPromise;

    status = "loading";
    lastError = null;
    loadPromise = (async () => {
      try {
        if (!options.embedTexts && options.useWorker !== false) {
          const scriptPath = resolveSemanticWorkerScriptPath(options.workerScriptPath);
          if (scriptPath) {
            const client = createOnnxWorkerClient({
              workerScriptPath: scriptPath,
              modelId: SEMANTIC_MODEL_ID,
              cacheDir: modelCacheDir(),
              embedTimeoutMs: Math.max(timeoutMs, 3_000),
            });
            try {
              const detectedBackend = await client.init();
              workerClient = client;
              workerIsolated = true;
              backend = detectedBackend;
              const fn: TextEmbedder = (texts) => client.embed(texts);
              embedder = fn;
              status = "ready";
              return fn;
            } catch (workerError) {
              await client.dispose().catch(() => undefined);
              if (options.workerScriptPath) {
                throw workerError;
              }
              // احتياط تلقائي للعمل داخل العملية في بيئات التطوير أو عند تعذر إنشاء خيط عامل.
            }
          }
        }

        const transformers = await import("@huggingface/transformers");
        transformers.env.cacheDir = modelCacheDir();
        transformers.env.allowLocalModels = true;
        if (transformers.env.backends?.onnx?.wasm) {
          transformers.env.backends.onnx.wasm.numThreads = 2;
        }

        const createPipe = async (device?: "cpu" | "wasm") =>
          transformers.pipeline("feature-extraction", SEMANTIC_MODEL_ID, {
            dtype: "q8",
            ...(device ? { device } : {}),
            session_options: {
              intraOpNumThreads: 2,
              interOpNumThreads: 1,
            },
          });

        let extractor: Awaited<ReturnType<typeof createPipe>>;
        try {
          extractor = await createPipe("cpu");
          backend = "onnx-cpu";
        } catch {
          // احتياط تلقائي: إن تعذّر تشغيل الثنائي الأصلي على الحاوية ننتقل إلى WASM
          extractor = await createPipe("wasm");
          backend = "onnx-wasm";
        }

        const fn: TextEmbedder = async (texts) => {
          const output = await extractor(Array.from(texts), {
            pooling: "mean",
            normalize: true,
          });
          const raw = output.data as Float32Array;
          const dims = output.dims;
          const dim = dims[dims.length - 1] ?? 384;
          const vectors: Float32Array[] = [];
          for (let i = 0; i < texts.length; i += 1) {
            const slice = new Float32Array(raw.subarray(i * dim, (i + 1) * dim));
            vectors.push(l2Normalize(slice));
          }
          return vectors;
        };

        workerIsolated = false;
        embedder = fn;
        status = "ready";
        return fn;
      } catch (error) {
        status = "unavailable";
        backend = null;
        workerIsolated = false;
        lastError = error instanceof Error ? error.message.slice(0, 180) : "تعذّر تحميل نموذج ONNX.";
        return null;
      } finally {
        loadPromise = null;
      }
    })();
    return loadPromise;
  }

  async function ensurePrototypeIndex(extraPhrases?: ChatLexiconConfig["extraPhrases"]): Promise<boolean> {
    if (!embedder) return false;
    const key = hashKey(JSON.stringify(extraPhrases ?? {}));
    if (indexedLexiconKey === key && prototypeIndex.length > 0) return true;
    if (indexBuildPromise) {
      await indexBuildPromise;
      return indexedLexiconKey === key && prototypeIndex.length > 0;
    }

    indexBuildPromise = (async () => {
      const items = buildPrototypeList(extraPhrases);
      const passageTexts = items.map((item) => `passage: ${item.text}`);
      const vectors = await embedder!(passageTexts);
      const built: PrototypeEntry[] = [];
      for (let i = 0; i < items.length && i < vectors.length; i += 1) {
        built.push({ intent: items[i].intent, vector: l2Normalize(vectors[i]) });
      }
      prototypeIndex = built;
      indexedLexiconKey = key;
    })();

    try {
      await indexBuildPromise;
      return prototypeIndex.length > 0;
    } finally {
      indexBuildPromise = null;
    }
  }

  /** تحميل وتجهيز النموذج والفهرس مسبقًا (يُستدعى من لوحة الإدارة أو بالخلفية عند أول طلب). */
  async function warmup(extraPhrases?: ChatLexiconConfig["extraPhrases"]): Promise<SemanticClassifierStatus> {
    const loaded = await loadOnnxBackend();
    if (loaded) {
      try {
        await ensurePrototypeIndex(extraPhrases);
      } catch (error) {
        lastError = error instanceof Error ? error.message.slice(0, 180) : "فشل بناء فهرس الأمثلة.";
      }
    }
    return getStatus();
  }

  async function scoreSanitizedQuery(
    sanitized: string,
    extraPhrases?: ChatLexiconConfig["extraPhrases"],
  ): Promise<{
    intent: ChatLexiconIntent | null;
    confidence: number;
    bestScore: number;
    margin: number;
    topCandidates: SemanticCandidateScore[];
  }> {
    const ok = await ensurePrototypeIndex(extraPhrases);
    if (!ok) {
      return { intent: null, confidence: 0, bestScore: 0, margin: 0, topCandidates: [] };
    }

    const [queryVec] = await embedder!([`query: ${sanitized}`]);
    if (!queryVec) {
      return { intent: null, confidence: 0, bestScore: 0, margin: 0, topCandidates: [] };
    }
    const qNorm = l2Normalize(queryVec);

    // أفضل تشابه ومتوسط أعلى مثالين لكل نية لثبات أعلى ضد الضوضاء
    const top1 = new Map<ChatLexiconIntent, number>();
    const top2 = new Map<ChatLexiconIntent, number>();
    for (const entry of prototypeIndex) {
      const sim = cosineSimilarity(qNorm, entry.vector);
      const cur1 = top1.get(entry.intent) ?? -1;
      const cur2 = top2.get(entry.intent) ?? -1;
      if (sim > cur1) {
        top2.set(entry.intent, cur1);
        top1.set(entry.intent, sim);
      } else if (sim > cur2) {
        top2.set(entry.intent, sim);
      }
    }

    const scored: SemanticCandidateScore[] = [];
    for (const intent of CHAT_LEXICON_INTENTS) {
      const s1 = top1.get(intent);
      if (s1 === undefined) continue;
      const s2 = top2.get(intent);
      const combined = s2 !== undefined && s2 > -1 ? 0.7 * s1 + 0.3 * s2 : s1;
      scored.push({ intent, score: Math.round(Math.max(0, combined) * 1000) / 1000 });
    }
    scored.sort((a, b) => b.score - a.score);

    const topCandidates = scored.slice(0, 3);
    const best = scored[0] ?? null;
    const runnerUp = scored[1] ?? null;
    const bestScore = best ? best.score : 0;
    const margin = best ? Math.round((best.score - (runnerUp ? runnerUp.score : 0)) * 1000) / 1000 : 0;
    const confidence = best ? calibrateSemanticConfidence(bestScore, margin) : 0;

    if (!best || confidence < SEMANTIC_ACCEPT_CONFIDENCE) {
      return { intent: null, confidence, bestScore, margin, topCandidates };
    }
    return { intent: best.intent, confidence, bestScore, margin, topCandidates };
  }

  async function classify(
    rawText: string,
    config: Pick<ChatLexiconConfig, "semanticFallbackEnabled" | "semanticDailyLimit" | "extraPhrases">,
  ): Promise<SemanticClassifyResult> {
    const started = now();
    rollDailyCounters();

    const sanitized = sanitizeUnmatchedChatText(rawText);
    if (!config.semanticFallbackEnabled) {
      return { intent: null, confidence: 0, source: "disabled", latencyMs: 0 };
    }

    if (!sanitized || sanitized.length < 2) {
      return { intent: null, confidence: 0, source: "invalid", latencyMs: 0 };
    }

    const lexiconKey = hashKey(JSON.stringify(config.extraPhrases ?? {}));
    const cacheKey = `${lexiconKey}:${hashKey(sanitized)}`;
    const cached = cacheGet(cacheKey);
    if (cached) {
      dailyCacheHits += 1;
      const latencyMs = Math.max(0, now() - started);
      recordDecision({
        text: sanitized,
        intent: cached.intent,
        confidence: cached.confidence,
        source: "cache",
        latencyMs,
        topCandidates: cached.topCandidates,
        isAdminTest: false,
      });
      return {
        intent: cached.intent,
        confidence: cached.confidence,
        source: "cache",
        latencyMs,
      };
    }

    const dailyLimit = config.semanticDailyLimit ?? DEFAULT_SEMANTIC_DAILY_LIMIT;
    if (dailyRequests >= dailyLimit) {
      recordDecision({
        text: sanitized,
        intent: null,
        confidence: 0,
        source: "daily_limit",
        latencyMs: 0,
        topCandidates: [],
        isAdminTest: false,
      });
      return { intent: null, confidence: 0, source: "daily_limit", latencyMs: 0 };
    }

    // إن لم يكن النموذج جاهزًا بعد، نبدأ تحميله بالخلفية ونعيد warming فورًا دون تأخير اللاعب
    if (!embedder) {
      const latencyMs = Math.max(0, now() - started);
      if (status === "idle") {
        void warmup(config.extraPhrases);
        recordDecision({
          text: sanitized,
          intent: null,
          confidence: 0,
          source: "warming",
          latencyMs,
          topCandidates: [],
          isAdminTest: false,
        });
        return { intent: null, confidence: 0, source: "warming", latencyMs };
      }
      if (status === "loading") {
        recordDecision({
          text: sanitized,
          intent: null,
          confidence: 0,
          source: "warming",
          latencyMs,
          topCandidates: [],
          isAdminTest: false,
        });
        return { intent: null, confidence: 0, source: "warming", latencyMs };
      }
      recordDecision({
        text: sanitized,
        intent: null,
        confidence: 0,
        source: "unavailable",
        latencyMs,
        topCandidates: [],
        isAdminTest: false,
      });
      return { intent: null, confidence: 0, source: "unavailable", latencyMs };
    }

    dailyRequests += 1;

    try {
      const outcome = await withTimeout(scoreSanitizedQuery(sanitized, config.extraPhrases), timeoutMs);

      const latencyMs = Math.max(0, now() - started);
      totalLatencyMs += latencyMs;
      latencySamples += 1;

      cacheSet(cacheKey, outcome.intent, outcome.confidence, outcome.topCandidates);
      if (outcome.intent) {
        dailyAccepted += 1;
        recordDecision({
          text: sanitized,
          intent: outcome.intent,
          confidence: outcome.confidence,
          source: "semantic",
          latencyMs,
          topCandidates: outcome.topCandidates,
          isAdminTest: false,
        });
        return { intent: outcome.intent, confidence: outcome.confidence, source: "semantic", latencyMs };
      }
      recordDecision({
        text: sanitized,
        intent: null,
        confidence: outcome.confidence,
        source: "low_confidence",
        latencyMs,
        topCandidates: outcome.topCandidates,
        isAdminTest: false,
      });
      return { intent: null, confidence: outcome.confidence, source: "low_confidence", latencyMs };
    } catch (error) {
      dailyErrors += 1;
      const latencyMs = Math.max(0, now() - started);
      const isTimeout = error instanceof Error && error.message === "SEMANTIC_TIMEOUT";
      const source: SemanticClassifySource = isTimeout ? "timeout" : "unavailable";
      recordDecision({
        text: sanitized,
        intent: null,
        confidence: 0,
        source,
        latencyMs,
        topCandidates: [],
        isAdminTest: false,
      });
      return {
        intent: null,
        confidence: 0,
        source,
        latencyMs,
      };
    }
  }

  /**
   * فحص مباشر من لوحة الإدارة بدون استهلاك السقف اليومي أو تعديل الكاش أو جدول الرسائل غير المفهومة.
   */
  async function inspect(
    rawText: string,
    extraPhrases?: ChatLexiconConfig["extraPhrases"],
  ): Promise<SemanticTestResult> {
    const started = now();
    const sanitized = sanitizeUnmatchedChatText(rawText);
    if (!sanitized || sanitized.length < 2) {
      return {
        sanitizedText: sanitized ?? "",
        intent: null,
        confidence: 0,
        source: "invalid",
        latencyMs: 0,
        bestScore: 0,
        margin: 0,
        topCandidates: [],
      };
    }

    if (!embedder) {
      const latencyMs = Math.max(0, now() - started);
      const source: SemanticClassifySource = status === "idle" || status === "loading" ? "warming" : "unavailable";
      recordDecision({
        text: sanitized,
        intent: null,
        confidence: 0,
        source,
        latencyMs,
        topCandidates: [],
        isAdminTest: true,
      });
      return {
        sanitizedText: sanitized,
        intent: null,
        confidence: 0,
        source,
        latencyMs,
        bestScore: 0,
        margin: 0,
        topCandidates: [],
      };
    }

    try {
      const outcome = await withTimeout(scoreSanitizedQuery(sanitized, extraPhrases), Math.max(timeoutMs, 3000));
      const latencyMs = Math.max(0, now() - started);
      const source: SemanticClassifySource = outcome.intent ? "semantic" : "low_confidence";
      recordDecision({
        text: sanitized,
        intent: outcome.intent,
        confidence: outcome.confidence,
        source,
        latencyMs,
        topCandidates: outcome.topCandidates,
        isAdminTest: true,
      });
      return {
        sanitizedText: sanitized,
        intent: outcome.intent,
        confidence: outcome.confidence,
        source,
        latencyMs,
        bestScore: outcome.bestScore,
        margin: outcome.margin,
        topCandidates: outcome.topCandidates,
      };
    } catch (error) {
      const latencyMs = Math.max(0, now() - started);
      const isTimeout = error instanceof Error && error.message === "SEMANTIC_TIMEOUT";
      const source: SemanticClassifySource = isTimeout ? "timeout" : "unavailable";
      recordDecision({
        text: sanitized,
        intent: null,
        confidence: 0,
        source,
        latencyMs,
        topCandidates: [],
        isAdminTest: true,
      });
      return {
        sanitizedText: sanitized,
        intent: null,
        confidence: 0,
        source,
        latencyMs,
        bestScore: 0,
        margin: 0,
        topCandidates: [],
      };
    }
  }

  function getRecentDecisions(limit = 40): SemanticDecisionLogEntry[] {
    const safeLimit = Math.max(1, Math.min(SEMANTIC_DECISION_LOG_MAX, Math.floor(limit)));
    return recentDecisions.slice(0, safeLimit).map((entry) => ({
      ...entry,
      topCandidates: entry.topCandidates.map((c) => ({ ...c })),
    }));
  }

  function clearRecentDecisions(): void {
    recentDecisions.length = 0;
  }

  function clearCache(): number {
    const cleared = cache.size;
    cache.clear();
    return cleared;
  }

  function getStatus(): SemanticClassifierStatus {
    rollDailyCounters();
    return {
      modelId: SEMANTIC_MODEL_ID,
      status,
      backend,
      lastError,
      prototypeCount: prototypeIndex.length,
      cacheSize: cache.size,
      recentDecisionCount: recentDecisions.length,
      todayKey,
      dailyRequests,
      dailyCacheHits,
      dailyAccepted,
      dailyErrors,
      avgLatencyMs: latencySamples > 0 ? Math.round(totalLatencyMs / latencySamples) : 0,
      workerIsolated,
      workerRestarts: workerClient?.getStats().restarts ?? 0,
    };
  }

  async function dispose(): Promise<void> {
    const active = workerClient;
    workerClient = null;
    workerIsolated = false;
    if (active) {
      await active.dispose().catch(() => undefined);
    }
  }

  return { classify, inspect, warmup, getStatus, getRecentDecisions, clearRecentDecisions, clearCache, dispose };
}

/** المثيل الموحّد للمصنّف الدلالي على الخادم (تحميل كسول عند التفعيل أو التجهيز فقط). */
export const serverChatSemanticClassifier = createSemanticChatClassifier();
