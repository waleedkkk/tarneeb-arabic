// تثبيت عشوائية المحرك (خلط الورق وقرارات AI) لجعل المحاكاة حتمية.
// الاستخدام: npx tsx --import ./scripts/seed-random.mjs scripts/simulate-full-round.ts 7 3
// البذرة من SEED (افتراضي 1234). ملاحظة: عشوائية المخرج الحواري لها مولدها الخاص.
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
globalThis.Math.random = mulberry32(Number(process.env.SEED ?? 1234));
