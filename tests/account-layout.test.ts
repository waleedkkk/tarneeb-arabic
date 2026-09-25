import { describe, expect, it } from "vitest";

import { ACCOUNT_VIEWPORTS, accountContentWidth, accountGridColumns, accountTendencyColumns } from "../lib/tarneeb/account-layout";

describe("تخطيط شاشة الحساب", () => {
  it("يحسب العرض المتاح داخل البطاقات", () => {
    expect(accountContentWidth(ACCOUNT_VIEWPORTS.compact.width)).toBe(284);
    expect(accountContentWidth(ACCOUNT_VIEWPORTS.standard.width)).toBe(336);
  });

  it("يختار عدد أعمدة قابلًا للقراءة على الشاشات الصغيرة", () => {
    expect(accountGridColumns(ACCOUNT_VIEWPORTS.compact.width, 96)).toBe(2);
    expect(accountGridColumns(ACCOUNT_VIEWPORTS.standard.width, 96)).toBe(3);
  });

  it("يبقي خيارات الأسلوب قابلة للالتفاف", () => {
    expect(accountTendencyColumns(ACCOUNT_VIEWPORTS.compact.width)).toBe(2);
    expect(accountTendencyColumns(ACCOUNT_VIEWPORTS.standard.width)).toBe(3);
  });
});
