import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const workflow = readFileSync(join(process.cwd(), ".github/workflows/ssh-preflight.yml"), "utf8");
const ciWorkflow = readFileSync(join(process.cwd(), ".github/workflows/ci.yml"), "utf8");
const fastDeployWorkflow = readFileSync(join(process.cwd(), ".github/workflows/fast-deploy.yml"), "utf8");

describe("فحص SSH التمهيدي للإنتاج", () => {
  it("يعمل يدويًا على main فقط وبصلاحية قراءة للمستودع", () => {
    expect(workflow).toContain("workflow_dispatch:");
    expect(workflow).toContain("if: github.ref == 'refs/heads/main'");
    expect(workflow).toContain("contents: read");
    expect(workflow).toContain("environment: production");
  });

  it("يحترم المستخدم المضبوط، بما فيه root، ويتحقق من المفتاح وبصمة الخادم", () => {
    expect(workflow).toContain('[[ "$(id -un)" == "$EXPECTED_USER" ]]');
    expect([workflow, ciWorkflow, fastDeployWorkflow].join("\n")).not.toContain('VPS_SSH_USER" != "root"');
    expect(workflow).toContain('ssh-keygen -y -P ""');
    expect(workflow).toContain("ssh-keyscan");
    expect(workflow).toContain("StrictHostKeyChecking=yes");
    expect(workflow).toContain("grep -Fxq \"$VPS_SSH_HOST_KEY_SHA256\"");
  });

  it("لا يرفع ملفات ولا يشغّل migrations أو يعيد بناء الحاوية", () => {
    expect(workflow).not.toMatch(/^\s*rsync(?:\s|$)/m);
    expect(workflow).not.toMatch(/docker compose[^\n]*(?:\bup\b|\brun\b|\brestart\b)/);
    expect(workflow).not.toMatch(/drizzle-kit|pnpm (?:install|export:web)/);
    expect(workflow).toContain("docker compose -f \"$APP_DIR/docker-compose.yml\" config -q");
  });
});
