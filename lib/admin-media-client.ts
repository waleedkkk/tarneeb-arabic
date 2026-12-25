import { Platform } from "react-native";

import { getApiBaseUrl } from "@/constants/oauth";
import * as Auth from "@/lib/_core/auth";

export type AdminMediaCategory = "music" | "sfx" | "image";

export interface UploadedMediaAsset {
  id: string;
  category: AdminMediaCategory;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
}

export interface PickedLocalMediaFile {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
}

const ACCEPT_BY_CATEGORY: Record<AdminMediaCategory, string> = {
  music: "audio/mpeg,audio/mp4,audio/ogg,audio/wav,.mp3,.m4a,.ogg,.wav",
  sfx: "audio/mpeg,audio/mp4,audio/ogg,audio/wav,.mp3,.m4a,.ogg,.wav",
  image: "image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp",
};

export function resolveMediaPreviewUrl(urlOrPath: string | null | undefined): string | null {
  if (!urlOrPath) return null;
  const trimmed = urlOrPath.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/api/media/")) {
    const base = getApiBaseUrl().replace(/\/$/, "");
    return base ? `${base}${trimmed}` : trimmed;
  }
  return trimmed;
}

export function formatBytesArabic(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 ك.ب";
  if (bytes < 1024) return `${bytes} بايت`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} ك.ب`;
  return `${(kb / 1024).toFixed(2)} م.ب`;
}

/**
 * يفتح منتقي الملفات المحلي على الويب (لوحة التحكم). على الأجهزة الأصلية
 * يُرجع `null` لتوجيه المشرف لاستخدام رابط HTTPS أو لوحة الويب.
 */
export async function pickLocalMediaFile(
  category: AdminMediaCategory,
): Promise<PickedLocalMediaFile | null> {
  if (Platform.OS !== "web" || typeof document === "undefined") {
    return null;
  }
  return new Promise<PickedLocalMediaFile | null>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ACCEPT_BY_CATEGORY[category];
    input.style.display = "none";

    let settled = false;
    const finish = (value: PickedLocalMediaFile | null) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(value);
    };

    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        finish(null);
        return;
      }
      file
        .arrayBuffer()
        .then((buf) => {
          finish({
            fileName: file.name || "media-file",
            mimeType: file.type || "application/octet-stream",
            bytes: new Uint8Array(buf),
          });
        })
        .catch(() => finish(null));
    };

    input.oncancel = () => finish(null);
    document.body.appendChild(input);
    input.click();
  });
}

export async function uploadAdminMedia(input: {
  category: AdminMediaCategory;
  fileName: string;
  bytes: Uint8Array;
}): Promise<UploadedMediaAsset> {
  const baseUrl = getApiBaseUrl().replace(/\/$/, "");
  const token = await Auth.getSessionToken().catch(() => null);
  const headers: Record<string, string> = {
    "Content-Type": "application/octet-stream",
    "x-media-category": input.category,
    "x-media-filename": encodeURIComponent(input.fileName || "media-file"),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const bodyBytes = input.bytes.slice();
  const response = await fetch(`${baseUrl}/api/admin/media/upload`, {
    method: "POST",
    headers,
    body: bodyBytes.buffer,
    credentials: Platform.OS === "web" ? "include" : "omit",
  });

  const payload = (await response.json().catch(() => ({}))) as Partial<UploadedMediaAsset> & {
    error?: string;
  };
  if (!response.ok || !payload.id || !payload.url) {
    throw new Error(payload.error || "تعذر رفع الملف إلى الخادم.");
  }
  return {
    id: payload.id,
    category: (payload.category ?? input.category) as AdminMediaCategory,
    originalName: payload.originalName ?? input.fileName,
    mimeType: payload.mimeType ?? "application/octet-stream",
    sizeBytes: payload.sizeBytes ?? input.bytes.byteLength,
    url: payload.url,
  };
}
