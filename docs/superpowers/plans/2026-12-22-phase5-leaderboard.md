# خطة المرحلة 5 — لوحة المتصدرين المزدوجة (ترتيب المجلس + المتصدرون عالميًا)

> **الهدف:** إضافة لوحة متصدرين مزدوجة تحفّز اللاعب سواء كان متصلًا أم دون إنترنت:
> 1. **ترتيب المجلس (محليًا دون إنترنت):** ترتيب اللاعب الحي أمام الشخصيات السبع في المجلس مع عرض النقاط المتبقية لتجاوز الشخصية التالية.
> 2. **المتصدرون عالميًا (من السيرفر):** مسار tRPC عام وآمن `tarneeb.getLeaderboard` يقرأ أفضل 25 لاعبًا من `player_progress` و`player_profiles` مرتبين تنازليًا حسب `totalXp` دون كشف أي بيانات خاصة (`email` / `openId` / JSON خام)، مع تدهور آمن عند انقطاع القاعدة أو الشبكة.

## البنية المعمارية

1. **المنطق المشترك وترتيب المجلس (`lib/tarneeb/leaderboard/`):**
   - `council.ts`: تعريف `LeaderboardEntry` و`COUNCIL_RIVALS` (الشخصيات السبع بمستويات XP متدرجة من المستوى 2 حتى 27)، ودالة `buildCouncilLeaderboard` التي تحسب ترتيب اللاعب والخصم التالي وفرق الـ XP اللازم لتجاوزه.
   - `client.ts`: عميل `fetchGlobalLeaderboard` (مبني على tRPC مع التزام الصمت والعودة الآمنة عند انقطاع الاتصال).
2. **السيرفر (`server/db.ts` و`server/routers.ts`):**
   - `getGlobalLeaderboard(limit, currentUserId)` في `server/db.ts` باستخدام `leftJoin` على `player_profiles` و`users` مع استخراج آمن لـ `avatarFrame` و`streak` فقط (بلا تسريب أي بيانات حساسة)، وحساب `myEntry` للمستخدم المسجّل حتى لو كان خارج أول 25.
   - مسار `tarneeb.getLeaderboard` في `server/routers.ts` كـ `publicProcedure` مع تحقق `limit: 1..50`.
3. **الواجهات العربية (RTL + 360×800):**
   - `components/tarneeb/leaderboard-sheet.tsx`: نافذة لوحة المتصدرين الكاملة بتبويبين («ترتيب المجلس» و«المتصدرون عالميًا»)، ميداليات المراكز الأولى (`🥇🥈🥉`)، إطار الصورة، وزر تحديث.
   - `app/(tabs)/stats.tsx`: بطاقة لوحة المتصدرين البارزة أسفل `ProgressionSection` مع عرض المركز الحالي وفرق XP للمركز التالي وزر فتح اللوحة.
   - `app/(tabs)/index.tsx`: شارة ترتيب مضغوطة (`🏅 #X`) في الشريط العلوي بجانب `حسابي` و`إعدادات` (صفر زيادة في الارتفاع على 360×800) تفتح `LeaderboardSheet`.

## خطة الاختبارات والنشر
- `tests/leaderboard.test.ts` و`tests/leaderboard-ui-wiring.test.ts`.
- فحوصات محلية: `pnpm check` و`pnpm lint` و`pnpm build` و`pnpm test`.
- ملاحظة النشر: بما أن `server/` يتغير، سيُشغَّل مسار `deploy-vps` الكامل لإعادة بناء الحاوية وتشغيل المسار الجديد على `:3100`، ثم فحص `/api/trpc/tarneeb.getLeaderboard` وفحص المتصفح 360×800.
