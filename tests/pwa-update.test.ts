import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const html = readFileSync(join(process.cwd(), "app", "+html.tsx"), "utf8");
const marker = "__html: `";
const scriptStart = html.indexOf(marker) + marker.length;
const scriptEnd = html.indexOf("`,", scriptStart);
const registrationScript = html.slice(scriptStart, scriptEnd);

type Listener = (event: unknown) => void;
type UpdateApi = {
  getStatus: () => string;
  subscribe: (listener: (status: string) => void) => () => void;
  activate: () => void;
};

class EventTargetMock {
  private readonly listeners = new Map<string, Set<Listener>>();

  addEventListener(type: string, listener: Listener) {
    const listeners = this.listeners.get(type) ?? new Set<Listener>();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }

  dispatch(type: string, event: unknown = {}) {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

class WorkerMock extends EventTargetMock {
  state = "installing";
  postMessage = vi.fn();
}

class RegistrationMock extends EventTargetMock {
  installing: WorkerMock | null = new WorkerMock();
  waiting: WorkerMock | null = null;
  active: WorkerMock | null = new WorkerMock();
  update = vi.fn(async () => this);
}

async function flushPromises() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

function createRegistrationFlow(controller: object | null) {
  const registration = new RegistrationMock();
  const serviceWorker = new EventTargetMock() as EventTargetMock & {
    controller: object | null;
    ready: Promise<RegistrationMock>;
    register: ReturnType<typeof vi.fn>;
  };
  serviceWorker.controller = controller;
  serviceWorker.ready = Promise.resolve(registration);
  serviceWorker.register = vi.fn(async () => registration);
  const windowTarget = new EventTargetMock() as EventTargetMock & {
    location: { reload: ReturnType<typeof vi.fn> };
    requestIdleCallback: ReturnType<typeof vi.fn>;
    setTimeout: (callback: () => void) => number;
  };
  const reload = vi.fn();
  windowTarget.location = { reload };
  windowTarget.requestIdleCallback = vi.fn((callback: (deadline: unknown) => void) => {
    callback({ didTimeout: false });
    return 1;
  });
  windowTarget.setTimeout = (callback) => {
    callback();
    return 1;
  };
  const context = {
    __TAR_NEEB_PWA_UPDATE__: null as unknown as UpdateApi,
    navigator: { serviceWorker },
    window: windowTarget,
    document: { visibilityState: "hidden", addEventListener: vi.fn() },
    setTimeout: (callback: () => void) => {
      callback();
      return 1;
    },
    clearTimeout: vi.fn(),
  };
  runInNewContext(registrationScript, context);
  return { context, registration, reload, serviceWorker, windowTarget };
}

describe("PWA update registration", () => {
  it("reports an installed update and reloads once after controllerchange", async () => {
    const flow = createRegistrationFlow({});
    flow.windowTarget.dispatch("load");
    await flushPromises();
    flow.registration.dispatch("updatefound");
    if (!flow.registration.installing) throw new Error("Missing installing worker");
    flow.registration.installing.state = "installed";
    flow.registration.installing.dispatch("statechange");
    const updates: string[] = [];
    flow.context.__TAR_NEEB_PWA_UPDATE__.subscribe((status: string) => updates.push(status));
    expect(flow.context.__TAR_NEEB_PWA_UPDATE__.getStatus()).toBe("update-available");
    expect(updates).toContain("update-available");
    flow.serviceWorker.dispatch("controllerchange");
    flow.serviceWorker.dispatch("controllerchange");
    expect(flow.reload).toHaveBeenCalledOnce();
    expect(flow.context.__TAR_NEEB_PWA_UPDATE__.getStatus()).toBe("activating");
  });

  it("does not reload a first visit when the worker claims the page", async () => {
    const flow = createRegistrationFlow(null);
    if (!flow.registration.installing) throw new Error("Missing installing worker");
    flow.registration.installing.state = "installed";
    flow.windowTarget.dispatch("load");
    await flushPromises();
    flow.serviceWorker.dispatch("controllerchange");
    expect(flow.context.__TAR_NEEB_PWA_UPDATE__.getStatus()).toBe("ready");
    expect(flow.reload).not.toHaveBeenCalled();
    expect(flow.serviceWorker.register).toHaveBeenCalledWith("/sw.js", { updateViaCache: "none" });
  });
});
