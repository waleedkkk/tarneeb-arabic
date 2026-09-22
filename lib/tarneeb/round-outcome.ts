/**
 * تحديد مآل الجولة بالنسبة للمستخدم (فوز / خسارة) وصياغة العناوين والتوصيف البصري.
 */

export interface RoundOutcomeConfig {
  /** هل النتيجة مكسب للمستخدم (فوزه أو خسارة الخصم) */
  isWin: boolean;
  /** العنوان الرئيسي للجولة (في حال لم تحسم المباراة ككل بعد) */
  title: string;
  /** وصف تفصيلي توضيحي يوضح بالضبط ما جرى */
  subtitle: string;
  /** الشارة أو الرمز التعبيري المصاحب */
  badge: string;
  badgeText: string;
}

export function determineRoundOutcome(params: {
  bidderTeam: 0 | 1;
  madeContract: boolean;
  bid: number;
  roundTricks: Record<0 | 1, number>;
  scoreChange: Record<0 | 1, number>;
  matchWinner: string | null;
}): RoundOutcomeConfig {
  const { bidderTeam, madeContract, bid, roundTricks, matchWinner } = params;

  // إذا انتهت المباراة كاملة، فالمعيار هو الفائز بالمباراة
  if (matchWinner !== null) {
    const isMatchWin = matchWinner === "فريقك";
    return {
      isWin: isMatchWin,
      title: isMatchWin ? "🎉 مبروك! فاز فريقك بالمباراة" : "انتهت المباراة بفوز الخصم",
      subtitle: isMatchWin
        ? "أداء رائع وتتويج مستحق بعد جولات حماسية!"
        : "حظًا أوفر في المباراة القادمة، بإمكانك إعادة المحاولة فورًا.",
      badge: isMatchWin ? "🏆" : "💔",
      badgeText: isMatchWin ? "فوز مستحق" : "خسارة المباراة",
    };
  }

  // 1. فريق المستخدم هو صاحب الطلب
  if (bidderTeam === 0) {
    if (madeContract) {
      return {
        isWin: true,
        title: "حققتم الطلب بنجاح! 👏",
        subtitle: `التزمتم بالطلب (${bid}) وحصدتم ${roundTricks[0]} لمم مقابل ${roundTricks[1]} للخصم.`,
        badge: "✨",
        badgeText: "طلب ناجح",
      };
    } else {
      return {
        isWin: false,
        title: "للأسف، تعثر الطلب! 💔",
        subtitle: `كان المطلوب ${bid} لمم وحصلتم على ${roundTricks[0]} فقط، وخُصمت قيمة الطلب.`,
        badge: "⚠️",
        badgeText: "طلب خاسر",
      };
    }
  }

  // 2. الخصم هو صاحب الطلب
  if (madeContract) {
    return {
      isWin: false,
      title: "نجح الخصم في تحقيق طلبه!",
      subtitle: `حقق الخصم طلبه (${bid}) بعد حصد ${roundTricks[1]} لمم مقابل ${roundTricks[0]} لفريقكم.`,
      badge: "🛡️",
      badgeText: "كسب الخصم",
    };
  } else {
    return {
      isWin: true,
      title: "كسرتم طلب الخصم! 🎯",
      subtitle: `فشل الخصم في تحقيق طلبه (${bid}) بعد أن انتزعتم ${roundTricks[0]} لمم وخسر نقاطه!`,
      badge: "🔥",
      badgeText: "كسر الطلب",
    };
  }
}
