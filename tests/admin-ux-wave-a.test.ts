import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { getAdminTabScopes } from "../components/admin/admin-format";

const readRepo = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

describe("Admin UX Wave A — image upload fields and floating auto-dismissing toast", () => {
  it("uses reusable AdminImageField across all 5 image URL slots and loads media scope for ui tab", () => {
    expect(getAdminTabScopes("ui")).toEqual(["config", "media"]);

    const uiTab = readRepo("admin-web/src/tabs/UiBrandingTab.tsx");
    expect(uiTab).toContain("<AdminImageField");
    expect(uiTab).toContain('updateHome("customLogoUrl"');
    expect(uiTab).toContain('updateHome("customBackdropUrl"');
    expect(uiTab).toContain('updateBoot("customLogoUrl"');

    const contentTab = readRepo("admin-web/src/tabs/ContentPersonasTab.tsx");
    expect(contentTab).toContain("<AdminImageField");
    expect(contentTab).toContain("updatePersona(id, { customAvatarUrl: url })");

    const progTab = readRepo("admin-web/src/tabs/ProgressionTab.tsx");
    expect(progTab).not.toContain("<AdminImageField");
    expect(uiTab).toContain("updateBackOverride(id, { customImageUrl: url })");
  });

  it("renders floating top toast notifications with auto-dismiss in App.tsx and PlayerDetailDrawer", () => {
    const app = readRepo("admin-web/src/App.tsx");
    expect(app).toContain("adm-toast-viewport");
    expect(app).toContain("adm-toast-notice");
    expect(app).toContain("window.setTimeout");
    expect(app).toContain("3500");
    // Keep AdminImageField and media-client out of App.tsx initial closure
    expect(app).not.toContain("AdminImageField");
    expect(app).not.toContain("media-client");

    const drawer = readRepo("admin-web/src/components/PlayerDetailDrawer.tsx");
    expect(drawer).toContain("window.setTimeout(() => setNotice(null), 3500)");

    const css = readRepo("admin-web/src/styles/admin.css");
    expect(css).toContain(".adm-toast-viewport");
    expect(css).toContain("position: fixed;");
  });
});
