/**
 * حسابات التجاوب الخالصة لشاشتي المزايدة والطاولة.
 * كل الدوال هنا خالصة (لا تقرأ أي حالة مخفية) لتُختبر وحدةً على مقاسات
 * الهواتف المستهدفة، وتُستهلك عبر useWindowDimensions في المكونات.
 */

/** الفجوة بين أزرار المزايدة داخل الشبكة. */
export const BID_GRID_GAP = 8;
/** ارتفاع زر المزايدة ثابت للحفاظ على مساحة اللمس. */
export const BID_BUTTON_HEIGHT = 48;
const BID_SCROLL_PADDING = 40; // scrollContent: padding 20 يمينًا ويسارًا
const BID_PANEL_PADDING = 24; // biddingActionPanel: padding 12 يمينًا ويسارًا
const BID_MIN_CELL = 56;
const BID_MAX_COLUMNS = 7;
const BID_MAX_BUTTON_WIDTH = 76;

export interface BidGridLayout {
  columns: number;
  buttonWidth: number;
  buttonHeight: number;
  gap: number;
}

/**
 * شبكة أزرار المزايدة: عدد أعمدة يملأ عرض المحتوى المتاح دون تجاوز،
 * وعرض زر محسوب يملأ الصف تمامًا. يحافظ على 4 أعمدة على 320-360px.
 */
export function getBidGridLayout(screenWidth: number): BidGridLayout {
  const content = Math.max(0, screenWidth - BID_SCROLL_PADDING - BID_PANEL_PADDING);
  const columns = Math.max(
    2,
    Math.min(BID_MAX_COLUMNS, Math.floor((content + BID_GRID_GAP) / (BID_MIN_CELL + BID_GRID_GAP))),
  );
  const buttonWidth = Math.min(BID_MAX_BUTTON_WIDTH, (content - (columns - 1) * BID_GRID_GAP) / columns);
  return { columns, buttonWidth, buttonHeight: BID_BUTTON_HEIGHT, gap: BID_GRID_GAP };
}

/** الفجوة بين زرّي الطرنيب في الصف. */
export const SUIT_GRID_GAP = 12;
const SUIT_MAX_BUTTON_WIDTH = 134;
const SUIT_BUTTON_ASPECT = 124 / 134;
const TRUMP_HORIZONTAL_PADDING = 40; // trumpContent: paddingHorizontal 20

export interface SuitButtonSize {
  width: number;
  height: number;
}

/**
 * حجم زر الطرنيب: ثابت (134×124) على الشاشات القياسية، ويتقلص فقط
 * عندما لا يتسع عمودان مع الفجوة — فيبقى عمودان دائمًا بدل السقوط لعمود واحد.
 */
export function getSuitButtonSize(screenWidth: number): SuitButtonSize {
  const content = Math.max(0, screenWidth - TRUMP_HORIZONTAL_PADDING);
  const width = Math.min(SUIT_MAX_BUTTON_WIDTH, (content - SUIT_GRID_GAP) / 2);
  return { width, height: Math.round(width * SUIT_BUTTON_ASPECT) };
}

/** الفجوة بين بطاقتي القوة في الشبكة. */
export const STRENGTH_GRID_GAP = 8;
const STRENGTH_SCROLL_PADDING = 40; // scrollContent: padding 20 يمينًا ويسارًا
const STRENGTH_PANEL_PADDING = 28; // strengthPanel: padding 14 يمينًا ويسارًا
const STRENGTH_MIN_CARD = 130;

/**
 * عدد أعمدة بطاقات القوة: عمودان متى اتسع المحتوى لبطاقتين مقروءتين،
 * وعمود واحد بعرض كامل على الشاشات الضيقة بدل الانضغاط والقصّ.
 */
export function getStrengthColumns(screenWidth: number): 1 | 2 {
  const content = screenWidth - STRENGTH_SCROLL_PADDING - STRENGTH_PANEL_PADDING;
  return content >= STRENGTH_MIN_CARD * 2 + STRENGTH_GRID_GAP ? 2 : 1;
}

/** عرض خانة الإجراءات وخانة سجل اللطوش في شريط الطاولة العلوي. */
export const TABLE_HUD_ACTION_SLOT = 76;
export const TABLE_HUD_PLACEHOLDER_SLOT = 44;
const TABLE_HUD_POD_MIN = 62;
const TABLE_HUD_CREST_MIN = 60;
const TABLE_HUD_GAP = 6;

export interface TableHudLayout {
  actionSlotWidth: number;
  placeholderWidth: number;
  availableWidth: number;
  minNeededWidth: number;
  fits: boolean;
}

/**
 * ميزانية شريط الطاولة العلوي: هل تتسع عدادات الفريقين وشارة الطرنيب
 * (بعرضيهما الأدنى) في المساحة المتبقية بين الخانتين الجانبيتين؟
 * حد الـ 375px يطابق getNativeTableLayout (compact).
 */
export function getTableHudLayout(screenWidth: number): TableHudLayout {
  const padding = screenWidth <= 375 ? 12 : 14;
  const availableWidth = screenWidth - padding * 2 - TABLE_HUD_ACTION_SLOT - TABLE_HUD_PLACEHOLDER_SLOT;
  const minNeededWidth = TABLE_HUD_POD_MIN * 2 + TABLE_HUD_CREST_MIN + TABLE_HUD_GAP * 2;
  return {
    actionSlotWidth: TABLE_HUD_ACTION_SLOT,
    placeholderWidth: TABLE_HUD_PLACEHOLDER_SLOT,
    availableWidth,
    minNeededWidth,
    fits: availableWidth >= minNeededWidth,
  };
}
