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
  checkForUpdate: () => void;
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

function createRegistrationFlow(
  controller: object | null,
  options: { visibilityState?: "visible" | "hidden"; onLine?: boolean } = {},
) {
  const registration = new RegistrationMock();
  const serviceWorker = new EventTargetMock() as EventTargetMock & {
    controller: object | null;
    ready: Promise<RegistrationMock>;
    register: ReturnType<typeof vi.fn>;
  };
  serviceWorker.controller = controller;
  serviceWorker.ready = Promise.resolve(registration);
  serviceWorker.register = vi.fn(async () => registration);

  const intervalCallbacks: Array<{ fn: () => void; ms: number }> = [];
  const windowTarget = new EventTargetMock() as EventTargetMock & {
    location: { reload: ReturnType<typeof vi.fn> };
    requestIdleCallback: ReturnType<typeof vi.fn>;
    setTimeout: (callback: () => void) => number;
    setInterval: (callback: () => void, ms: number) => number;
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
  windowTarget.setInterval = vi.fn((callback: () => void, ms: number) => {
    intervalCallbacks.push({ fn: callback, ms });
    return intervalCallbacks.length;
  });

  const documentTarget = new EventTargetMock() as EventTargetMock & {
    visibilityState: "visible" | "hidden";
  };
  documentTarget.visibilityState = options.visibilityState ?? "visible";

  const navigatorMock = {
    serviceWorker,
    onLine: options.onLine ?? true,
  };

  const context = {
    __TAR_NEEB_PWA_UPDATE__: null as unknown as UpdateApi,
    navigator: navigatorMock,
    window: windowTarget,
    document: documentTarget,
    setTimeout: (callback: () => void) => {
      callback();
      return 1;
    },
    clearTimeout: vi.fn(),
  };
  runInNewContext(registrationScript, context);
  return {
    context,
    documentTarget,
    intervalCallbacks,
    navigatorMock,
    registration,
    reload,
    serviceWorker,
    windowTarget,
  };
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

  it("checks periodically every 5 minutes when visible and online, skipping hidden/offline/update-available", async () => {
    const flow = createRegistrationFlow({}, { visibilityState: "visible", onLine: true });
    flow.windowTarget.dispatch("load");
    await flushPromises();

    expect(flow.intervalCallbacks).toHaveLength(1);
    expect(flow.intervalCallbacks[0].ms).toBe(300_000);
    const runPeriodicCheck = flow.intervalCallbacks[0].fn;

    runPeriodicCheck();
    expect(flow.registration.update).toHaveBeenCalledTimes(1);

    flow.documentTarget.visibilityState = "hidden";
    runPeriodicCheck();
    expect(flow.registration.update).toHaveBeenCalledTimes(1);

    flow.documentTarget.visibilityState = "visible";
    flow.navigatorMock.onLine = false;
    runPeriodicCheck();
    expect(flow.registration.update).toHaveBeenCalledTimes(1);

    flow.navigatorMock.onLine = true;
    runPeriodicCheck();
    expect(flow.registration.update).toHaveBeenCalledTimes(2);

    // Once an update is already available, periodic checks stop hitting the network.
    const nextWorker = new WorkerMock();
    flow.registration.installing = nextWorker;
    flow.registration.dispatch("updatefound");
    nextWorker.state = "installed";
    nextWorker.dispatch("statechange");
    expect(flow.context.__TAR_NEEB_PWA_UPDATE__.getStatus()).toBe("update-available");

    runPeriodicCheck();
    expect(flow.registration.update).toHaveBeenCalledTimes(2);
  });

  it("triggers update checks on visibilitychange to visible and window online events", async () => {
    const flow = createRegistrationFlow({}, { visibilityState: "hidden", onLine: true });
    flow.windowTarget.dispatch("load");
    await flushPromises();

    flow.documentTarget.dispatch("visibilitychange");
    expect(flow.registration.update).toHaveBeenCalledTimes(0);

    flow.documentTarget.visibilityState = "visible";
    flow.documentTarget.dispatch("visibilitychange");
    expect(flow.registration.update).toHaveBeenCalledTimes(1);

    flow.navigatorMock.onLine = false;
    flow.windowTarget.dispatch("online");
    expect(flow.registration.update).toHaveBeenCalledTimes(1);

    flow.navigatorMock.onLine = true;
    flow.windowTarget.dispatch("online");
    expect(flow.registration.update).toHaveBeenCalledTimes(2);

    // Also promotes an already-waiting worker without forcing a network poll.
    const waitingWorker = new WorkerMock();
    flow.registration.waiting = waitingWorker;
    flow.context.__TAR_NEEB_PWA_UPDATE__.checkForUpdate();
    expect(flow.context.__TAR_NEEB_PWA_UPDATE__.getStatus()).toBe("update-available");
    expect(flow.registration.update).toHaveBeenCalledTimes(2);
  });

  it("detects a subsequent in-session update after first-visit clients.claim()", async () => {
    const flow = createRegistrationFlow(null);
    const firstWorker = flow.registration.installing;
    if (!firstWorker) throw new Error("Missing first installing worker");

    flow.windowTarget.dispatch("load");
    await flushPromises();
    expect(flow.context.__TAR_NEEB_PWA_UPDATE__.getStatus()).toBe("ready");

    // First worker installs and claims the page — must NOT reload, must mark controller acquired.
    firstWorker.state = "installed";
    firstWorker.dispatch("statechange");
    expect(flow.context.__TAR_NEEB_PWA_UPDATE__.getStatus()).toBe("ready");

    flow.serviceWorker.controller = firstWorker;
    flow.registration.active = firstWorker;
    flow.registration.installing = null;
    flow.serviceWorker.dispatch("controllerchange");
    expect(flow.reload).not.toHaveBeenCalled();

    // Later in the same session, a second worker arrives — must report update-available.
    const secondWorker = new WorkerMock();
    flow.registration.installing = secondWorker;
    flow.registration.dispatch("updatefound");
    secondWorker.state = "installed";
    secondWorker.dispatch("statechange");
    flow.registration.waiting = secondWorker;
    expect(flow.context.__TAR_NEEB_PWA_UPDATE__.getStatus()).toBe("update-available");

    flow.context.__TAR_NEEB_PWA_UPDATE__.activate();
    expect(secondWorker.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    flow.serviceWorker.controller = secondWorker;
    flow.serviceWorker.dispatch("controllerchange");
    expect(flow.reload).toHaveBeenCalledOnce();
    expect(flow.context.__TAR_NEEB_PWA_UPDATE__.getStatus()).toBe("activating");
  });
});
