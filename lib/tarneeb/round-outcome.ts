/**
 * تحديد مآل الجولة بالنسبة للمستخدم (فوز / خسارة) وصياغة العناوين والتوصيف البصري.
 */

export type RoundOutcomeIconName = "trophy" | "shield-crack" | "crown" | "shield" | "flame";

export interface RoundOutcomeConfig {
  /** هل النتيجة مكسب للمستخدم (فوزه أو خسارة الخصم) */
  isWin: boolean;
  /** العنوان الرئيسي للجولة (في حال لم تحسم المباراة ككل بعد) */
  title: string;
  /** وصف تفصيلي توضيحي يوضح بالضبط ما جرى */
  subtitle: string;
  /** الشارة أو الرمز التعبيري المصاحب (للتوافق الخلفي مع الاختبارات) */
  badge: string;
  badgeText: string;
  /** معرّف أيقونة SVG الملكية لشارة النتيجة بدون إيموجي */
  iconName: RoundOutcomeIconName;
}

export function determineRoundOutcome(params: {
  bidderTeam: 0 | 1;
  madeContract: boolean;
  bid: number;
  roundTricks: Record<0 | 1, number>;
  scoreChange: Record<0 | 1, number>;
  matchWinner: string | null;
  kaboot?: boolean;
  kabootBonus?: number;
  isSun?: boolean;
}): RoundOutcomeConfig {
  const { bidderTeam, madeContract, bid, roundTricks, matchWinner, kaboot, kabootBonus, isSun } = params;

  // إذا انتهت المباراة كاملة، فالمعيار هو الفائز بالمباراة
  if (matchWinner !== null) {
    const isMatchWin = matchWinner === "فريقك";
    return {
      isWin: isMatchWin,
      title: isMatchWin ? "مبروك! فاز فريقك بالمباراة" : "انتهت المباراة بفوز الخصم",
      subtitle: isMatchWin
        ? "أداء رائع وتتويج مستحق بعد جولات حماسية!"
        : "حظًا أوفر في المباراة القادمة، بإمكانك إعادة المحاولة فورًا.",
      badge: isMatchWin ? "🏆" : "💔",
      badgeText: isMatchWin ? "فوز مستحق" : "خسارة المباراة",
      iconName: isMatchWin ? "trophy" : "shield-crack",
    };
  }

  const sunTag = isSun ? " (صن ☀)" : "";

  if (kaboot) {
    const ourKaboot = roundTricks[0] === 13;
    const bonus = kabootBonus ?? 3;
    if (ourKaboot) {
      return {
        isWin: true,
        title: `كبوت 13/13!${sunTag}`,
        subtitle: `حصد فريقكم كل اللطوش الـ 13 وكسبتم +${13 + bonus} نقطة كاملة!`,
        badge: "👑",
        badgeText: `كبوت +${bonus}`,
        iconName: "crown",
      };
    }
    return {
      isWin: false,
      title: `كبوت الخصم 13/13!${sunTag}`,
      subtitle: `حصد الخصم كل اللطوش الـ 13 في جولة قاسية.`,
      badge: "⚠️",
      badgeText: `كبوت +${bonus}`,
      iconName: "shield-crack",
    };
  }

  // 1. فريق المستخدم هو صاحب الطلب
  if (bidderTeam === 0) {
    if (madeContract) {
      return {
        isWin: true,
        title: `حققتم الطلب بنجاح!${sunTag}`,
        subtitle: `طلبكم (${bid}) وحصدتم ${roundTricks[0]} لطوش مقابل ${roundTricks[1]} للخصم.`,
        badge: "✨",
        badgeText: "طلب ناجح",
        iconName: "crown",
      };
    } else {
      return {
        isWin: false,
        title: `للأسف، خسر الطلب!${sunTag}`,
        subtitle: `كان المطلوب ${bid} لطوش وحصلتم على ${roundTricks[0]} فقط، وخُصمت قيمة الطلب.`,
        badge: "⚠️",
        badgeText: "طلب خاسر",
        iconName: "shield-crack",
      };
    }
  }

  // 2. الخصم هو صاحب الطلب
  if (madeContract) {
    return {
      isWin: false,
      title: `نجح الخصم في طلبه!${sunTag}`,
      subtitle: `طلب الخصم (${bid}) وحصد ${roundTricks[1]} لطوش مقابل ${roundTricks[0]} لفريقكم.`,
      badge: "🛡️",
      badgeText: "كسب الخصم",
      iconName: "shield",
    };
  } else {
    return {
      isWin: true,
      title: `كسرتم طلب الخصم!${sunTag}`,
      subtitle: `فشل الخصم في تحقيق طلبه (${bid}) بعد أن انتزعتم ${roundTricks[0]} لطوش وخسر نقاطه!`,
      badge: "🔥",
      badgeText: "كسر الطلب",
      iconName: "flame",
    };
  }
}
