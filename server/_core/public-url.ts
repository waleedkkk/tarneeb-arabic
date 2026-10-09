export function buildPublicWssUrl(publicServerUrl: string, path: string): string | null {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("?") || path.includes("#")) return null;
  try {
    const base = new URL(publicServerUrl);
    if (
      base.protocol !== "https:"
      || !base.hostname
      || base.username
      || base.password
      || (base.pathname !== "/" && base.pathname !== "")
      || base.search
      || base.hash
    ) return null;
    const target = new URL(path, base);
    target.protocol = "wss:";
    return target.toString();
  } catch {
    return null;
  }
}
