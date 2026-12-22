import type { IncomingMessage } from "node:http";
import { isIP } from "node:net";

const IPV4_MAPPED_REGEX = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i;

export function normalizeIp(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const mappedMatch = IPV4_MAPPED_REGEX.exec(trimmed);
  if (mappedMatch && isIP(mappedMatch[1]) === 4) {
    return mappedMatch[1];
  }
  const family = isIP(trimmed);
  if (family === 4) return trimmed;
  if (family === 6) return trimmed.toLowerCase();
  return null;
}

function ipv4ToBigInt(ip: string): bigint {
  return ip.split(".").reduce((acc, octet) => (acc << 8n) | BigInt(Number(octet)), 0n);
}

function ipv6ToBigInt(ip: string): bigint {
  let normalized = ip.toLowerCase();
  const lastColon = normalized.lastIndexOf(":");
  if (lastColon !== -1 && normalized.slice(lastColon + 1).includes(".")) {
    const v4 = ipv4ToBigInt(normalized.slice(lastColon + 1));
    const hi = ((v4 >> 16n) & 0xffffn).toString(16);
    const lo = (v4 & 0xffffn).toString(16);
    normalized = `${normalized.slice(0, lastColon)}:${hi}:${lo}`;
  }
  const halves = normalized.split("::");
  if (halves.length > 2) return 0n;
  const left = halves[0] ? halves[0].split(":").filter(Boolean) : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":").filter(Boolean) : [];
  const missing = 8 - left.length - right.length;
  const groups = halves.length === 2
    ? [...left, ...Array<string>(Math.max(0, missing)).fill("0"), ...right]
    : left;
  if (groups.length !== 8) return 0n;
  return groups.reduce((acc, group) => (acc << 16n) | BigInt(parseInt(group, 16)), 0n);
}

function ipToBigInt(ip: string, family: 4 | 6): bigint {
  return family === 4 ? ipv4ToBigInt(ip) : ipv6ToBigInt(ip);
}

export function isIpInCidr(ip: string, cidr: string): boolean {
  const normIp = normalizeIp(ip);
  if (!normIp) return false;
  const ipFamily = isIP(normIp);
  if (ipFamily !== 4 && ipFamily !== 6) return false;

  const parts = cidr.trim().split("/");
  if (parts.length > 2) return false;
  const normBase = normalizeIp(parts[0]);
  if (!normBase) return false;
  const baseFamily = isIP(normBase);
  if (baseFamily !== ipFamily) return false;

  const bits = ipFamily === 4 ? 32 : 128;
  let prefix = bits;
  if (parts.length === 2) {
    if (!/^\d+$/.test(parts[1])) return false;
    prefix = Number(parts[1]);
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > bits) return false;
  }

  if (prefix === 0) return true;
  const shift = BigInt(bits - prefix);
  return (ipToBigInt(normIp, ipFamily) >> shift) === (ipToBigInt(normBase, baseFamily) >> shift);
}

export function isTrustedProxy(ip: string, trustedProxyCidrs: readonly string[]): boolean {
  return trustedProxyCidrs.some((cidr) => isIpInCidr(ip, cidr));
}

export function resolveClientIp(req: IncomingMessage, trustedProxyCidrs: readonly string[] = []): string {
  const remoteIp = normalizeIp(req.socket?.remoteAddress);
  if (!remoteIp) return "unknown";
  if (trustedProxyCidrs.length === 0 || !isTrustedProxy(remoteIp, trustedProxyCidrs)) {
    return remoteIp;
  }

  const rawHeader = req.headers["x-forwarded-for"];
  const headerValue = Array.isArray(rawHeader) ? rawHeader.join(",") : rawHeader;
  if (!headerValue) return remoteIp;

  const entries = headerValue.split(",");
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const hop = normalizeIp(entries[i]);
    if (!hop) return remoteIp;
    if (!isTrustedProxy(hop, trustedProxyCidrs)) return hop;
  }
  return remoteIp;
}
