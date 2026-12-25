/**
 * كتالوج مقدمات الدول (الدول العربية وأبرز دول العالم) مع الكشف التلقائي
 * لبلد الجهاز عبر المنطقة الزمنية واللغة، وتطبيع أرقام الهواتف لصيغة E.164.
 */

export interface CountryCallingCode {
  iso: string;
  nameAr: string;
  nameEn: string;
  dialCode: string;
  flag: string;
  example: string;
}

export const COUNTRY_CALLING_CODES: readonly CountryCallingCode[] = [
  { iso: "PS", nameAr: "فلسطين", nameEn: "Palestine", dialCode: "+970", flag: "🇵🇸", example: "599123456" },
  { iso: "JO", nameAr: "الأردن", nameEn: "Jordan", dialCode: "+962", flag: "🇯🇴", example: "791234567" },
  { iso: "SA", nameAr: "السعودية", nameEn: "Saudi Arabia", dialCode: "+966", flag: "🇸🇦", example: "501234567" },
  { iso: "EG", nameAr: "مصر", nameEn: "Egypt", dialCode: "+20", flag: "🇪🇬", example: "1001234567" },
  { iso: "AE", nameAr: "الإمارات", nameEn: "UAE", dialCode: "+971", flag: "🇦🇪", example: "501234567" },
  { iso: "LB", nameAr: "لبنان", nameEn: "Lebanon", dialCode: "+961", flag: "🇱🇧", example: "71123456" },
  { iso: "SY", nameAr: "سوريا", nameEn: "Syria", dialCode: "+963", flag: "🇸🇾", example: "931234567" },
  { iso: "IQ", nameAr: "العراق", nameEn: "Iraq", dialCode: "+964", flag: "🇮🇶", example: "7701234567" },
  { iso: "KW", nameAr: "الكويت", nameEn: "Kuwait", dialCode: "+965", flag: "🇰🇼", example: "50123456" },
  { iso: "QA", nameAr: "قطر", nameEn: "Qatar", dialCode: "+974", flag: "🇶🇦", example: "55123456" },
  { iso: "BH", nameAr: "البحرين", nameEn: "Bahrain", dialCode: "+973", flag: "🇧🇭", example: "36123456" },
  { iso: "OM", nameAr: "عُمان", nameEn: "Oman", dialCode: "+968", flag: "🇴🇲", example: "92123456" },
  { iso: "YE", nameAr: "اليمن", nameEn: "Yemen", dialCode: "+967", flag: "🇾🇪", example: "771234567" },
  { iso: "MA", nameAr: "المغرب", nameEn: "Morocco", dialCode: "+212", flag: "🇲🇦", example: "612345678" },
  { iso: "DZ", nameAr: "الجزائر", nameEn: "Algeria", dialCode: "+213", flag: "🇩🇿", example: "551234567" },
  { iso: "TN", nameAr: "تونس", nameEn: "Tunisia", dialCode: "+216", flag: "🇹🇳", example: "20123456" },
  { iso: "LY", nameAr: "ليبيا", nameEn: "Libya", dialCode: "+218", flag: "🇱🇾", example: "911234567" },
  { iso: "SD", nameAr: "السودان", nameEn: "Sudan", dialCode: "+249", flag: "🇸🇩", example: "911234567" },
  { iso: "MR", nameAr: "موريتانيا", nameEn: "Mauritania", dialCode: "+222", flag: "🇲🇷", example: "22123456" },
  { iso: "SO", nameAr: "الصومال", nameEn: "Somalia", dialCode: "+252", flag: "🇸🇴", example: "611234567" },
  { iso: "TR", nameAr: "تركيا", nameEn: "Turkey", dialCode: "+90", flag: "🇹🇷", example: "5321234567" },
  { iso: "US", nameAr: "الولايات المتحدة", nameEn: "United States", dialCode: "+1", flag: "🇺🇸", example: "2025550123" },
  { iso: "CA", nameAr: "كندا", nameEn: "Canada", dialCode: "+1", flag: "🇨🇦", example: "4165550123" },
  { iso: "GB", nameAr: "المملكة المتحدة", nameEn: "United Kingdom", dialCode: "+44", flag: "🇬🇧", example: "7700900123" },
  { iso: "DE", nameAr: "ألمانيا", nameEn: "Germany", dialCode: "+49", flag: "🇩🇪", example: "15123456789" },
  { iso: "FR", nameAr: "فرنسا", nameEn: "France", dialCode: "+33", flag: "🇫🇷", example: "612345678" },
  { iso: "NL", nameAr: "هولندا", nameEn: "Netherlands", dialCode: "+31", flag: "🇳🇱", example: "612345678" },
  { iso: "SE", nameAr: "السويد", nameEn: "Sweden", dialCode: "+46", flag: "🇸🇪", example: "701234567" },
  { iso: "ES", nameAr: "إسبانيا", nameEn: "Spain", dialCode: "+34", flag: "🇪🇸", example: "612345678" },
  { iso: "IT", nameAr: "إيطاليا", nameEn: "Italy", dialCode: "+39", flag: "🇮🇹", example: "3123456789" },
  { iso: "AU", nameAr: "أستراليا", nameEn: "Australia", dialCode: "+61", flag: "🇦🇺", example: "412345678" },
  { iso: "MY", nameAr: "ماليزيا", nameEn: "Malaysia", dialCode: "+60", flag: "🇲🇾", example: "123456789" },
  { iso: "ID", nameAr: "إندونيسيا", nameEn: "Indonesia", dialCode: "+62", flag: "🇮🇩", example: "8123456789" },
  { iso: "PK", nameAr: "باكستان", nameEn: "Pakistan", dialCode: "+92", flag: "🇵🇰", example: "3001234567" },
  { iso: "IN", nameAr: "الهند", nameEn: "India", dialCode: "+91", flag: "🇮🇳", example: "9876543210" },
];

const COUNTRY_BY_ISO = new Map<string, CountryCallingCode>(
  COUNTRY_CALLING_CODES.map((entry) => [entry.iso, entry]),
);

const TIMEZONE_TO_ISO: Record<string, string> = {
  "Asia/Hebron": "PS",
  "Asia/Gaza": "PS",
  "Asia/Jerusalem": "PS",
  "Asia/Amman": "JO",
  "Asia/Riyadh": "SA",
  "Africa/Cairo": "EG",
  "Asia/Dubai": "AE",
  "Asia/Beirut": "LB",
  "Asia/Damascus": "SY",
  "Asia/Baghdad": "IQ",
  "Asia/Kuwait": "KW",
  "Asia/Qatar": "QA",
  "Asia/Bahrain": "BH",
  "Asia/Muscat": "OM",
  "Asia/Aden": "YE",
  "Africa/Casablanca": "MA",
  "Africa/Algiers": "DZ",
  "Africa/Tunis": "TN",
  "Africa/Tripoli": "LY",
  "Africa/Khartoum": "SD",
  "Africa/Nouakchott": "MR",
  "Africa/Mogadishu": "SO",
  "Europe/Istanbul": "TR",
  "Asia/Istanbul": "TR",
  "Europe/London": "GB",
  "Europe/Berlin": "DE",
  "Europe/Paris": "FR",
  "Europe/Amsterdam": "NL",
  "Europe/Stockholm": "SE",
  "Europe/Madrid": "ES",
  "Europe/Rome": "IT",
  "Australia/Sydney": "AU",
  "Australia/Melbourne": "AU",
  "Australia/Brisbane": "AU",
  "Australia/Perth": "AU",
  "Asia/Kuala_Lumpur": "MY",
  "Asia/Jakarta": "ID",
  "Asia/Karachi": "PK",
  "Asia/Kolkata": "IN",
  "Asia/Calcutta": "IN",
  "America/New_York": "US",
  "America/Chicago": "US",
  "America/Denver": "US",
  "America/Los_Angeles": "US",
  "America/Phoenix": "US",
  "America/Detroit": "US",
  "America/Toronto": "CA",
  "America/Vancouver": "CA",
  "America/Montreal": "CA",
  "America/Edmonton": "CA",
};

export const DEFAULT_COUNTRY_ISO = "PS";

export function findCountryByIso(iso: string | null | undefined): CountryCallingCode {
  if (iso) {
    const found = COUNTRY_BY_ISO.get(iso.trim().toUpperCase());
    if (found) return found;
  }
  return COUNTRY_BY_ISO.get(DEFAULT_COUNTRY_ISO) ?? COUNTRY_CALLING_CODES[0];
}

export function findCountryByDialCode(dialCode: string | null | undefined): CountryCallingCode | null {
  if (!dialCode) return null;
  const clean = `+${toWesternDigits(dialCode).replace(/\D/g, "")}`;
  return COUNTRY_CALLING_CODES.find((entry) => entry.dialCode === clean) ?? null;
}

function extractLocaleRegion(locale: string): string | null {
  const clean = locale.trim().replace(/_/g, "-");
  const parts = clean.split("-");
  for (let i = parts.length - 1; i >= 1; i -= 1) {
    if (/^[A-Za-z]{2}$/.test(parts[i])) {
      return parts[i].toUpperCase();
    }
  }
  return null;
}

export function detectDeviceCountryIso(hints?: {
  serverCountryIso?: string | null;
  timeZone?: string | null;
  locales?: readonly string[] | null;
  fallbackIso?: string | null;
}): string {
  const serverIso = hints?.serverCountryIso?.trim().toUpperCase();
  if (serverIso && COUNTRY_BY_ISO.has(serverIso)) {
    return serverIso;
  }

  let timeZone = hints?.timeZone ?? null;
  if (!timeZone) {
    try {
      timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
    } catch {
      timeZone = null;
    }
  }
  if (timeZone && TIMEZONE_TO_ISO[timeZone]) {
    return TIMEZONE_TO_ISO[timeZone];
  }

  const localeCandidates: string[] = [];
  if (hints?.locales) {
    localeCandidates.push(...hints.locales);
  } else {
    try {
      const intlLocale = Intl.DateTimeFormat().resolvedOptions().locale;
      if (intlLocale) localeCandidates.push(intlLocale);
    } catch {
      // ignore
    }
    if (typeof navigator !== "undefined") {
      if (Array.isArray(navigator.languages)) localeCandidates.push(...navigator.languages);
      if (typeof navigator.language === "string") localeCandidates.push(navigator.language);
    }
  }

  for (const locale of localeCandidates) {
    const region = extractLocaleRegion(locale);
    if (region && COUNTRY_BY_ISO.has(region)) {
      return region;
    }
  }

  const fallbackIso = hints?.fallbackIso?.trim().toUpperCase();
  if (fallbackIso && COUNTRY_BY_ISO.has(fallbackIso)) {
    return fallbackIso;
  }
  return DEFAULT_COUNTRY_ISO;
}

export function toWesternDigits(value: string): string {
  return value
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0));
}

export type PhoneNormalizationResult =
  | { ok: true; e164: string; dialCode: string; localDigits: string }
  | { ok: false; error: string };

export function normalizePhoneNumber(dialCode: string, localInput: string): PhoneNormalizationResult {
  const dialDigits = toWesternDigits(dialCode).replace(/\D/g, "");
  if (dialDigits.length < 1 || dialDigits.length > 4) {
    return { ok: false, error: "مقدمة الدولة غير صالحة." };
  }

  const rawWestern = toWesternDigits(localInput).trim();
  let localDigits = rawWestern.replace(/\D/g, "");

  // إذا كتب اللاعب المقدمة الدولية مرة أخرى داخل حقل الرقم (مثل +970... أو 00970...) نزيل التكرار تلقائيًا.
  if (rawWestern.startsWith("+") && localDigits.startsWith(dialDigits)) {
    localDigits = localDigits.slice(dialDigits.length);
  } else if (localDigits.startsWith(`00${dialDigits}`)) {
    localDigits = localDigits.slice(dialDigits.length + 2);
  }

  // إزالة الأصفار المحلية البادئة (مثل 059... -> 59...)
  localDigits = localDigits.replace(/^0+/, "");

  if (localDigits.length < 6) {
    return { ok: false, error: "رقم الهاتف قصير جدًا، يرجى إدخال الرقم كاملًا." };
  }

  const fullDigits = `${dialDigits}${localDigits}`;
  if (fullDigits.length < 8 || fullDigits.length > 15) {
    return { ok: false, error: "رقم الهاتف غير صالح، تحقق من عدد الأرقام." };
  }

  return {
    ok: true,
    e164: `+${fullDigits}`,
    dialCode: `+${dialDigits}`,
    localDigits,
  };
}

export function filterCountryCodes(query: string): readonly CountryCallingCode[] {
  const trimmed = toWesternDigits(query).trim().toLowerCase();
  if (!trimmed) return COUNTRY_CALLING_CODES;
  const numericQuery = trimmed.replace(/^\+/, "");
  return COUNTRY_CALLING_CODES.filter(
    (item) =>
      item.nameAr.toLowerCase().includes(trimmed) ||
      item.nameEn.toLowerCase().includes(trimmed) ||
      item.iso.toLowerCase().includes(trimmed) ||
      item.dialCode.includes(trimmed) ||
      (numericQuery.length > 0 && item.dialCode.slice(1).startsWith(numericQuery)),
  );
}
