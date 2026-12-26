import { useState } from "react";

import {
  pickLocalMediaFile,
  resolveMediaPreviewUrl,
  uploadAdminMedia,
} from "../lib/media-client";
import type { AdminMediaAssetItem } from "../lib/trpc";

export interface AdminImageFieldProps {
  label: string;
  value: string | null | undefined;
  placeholder?: string;
  mediaAssets: AdminMediaAssetItem[];
  busy?: boolean;
  onChange: (nextUrl: string | null) => void;
  onRefreshMedia: () => Promise<void>;
  onNotify: (message: string) => void;
  onError: (message: string) => void;
  clearLabel?: string;
}

export function AdminImageField({
  label,
  value,
  placeholder = "اتركه فارغًا للصورة الأصلية أو الصق رابط https://",
  mediaAssets,
  busy = false,
  onChange,
  onRefreshMedia,
  onNotify,
  onError,
  clearLabel = "استعادة الأصلية",
}: AdminImageFieldProps) {
  const [uploading, setUploading] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);

  const imageAssets = mediaAssets.filter((asset) => asset.category === "image");
  const previewUrl = resolveMediaPreviewUrl(value);
  const disabled = busy || uploading;

  const handleUpload = async () => {
    const picked = await pickLocalMediaFile("image");
    if (!picked) return;
    setUploading(true);
    try {
      const uploaded = await uploadAdminMedia({
        category: "image",
        fileName: picked.fileName,
        bytes: picked.bytes,
      });
      await onRefreshMedia();
      onChange(uploaded.url);
      onNotify(`تم رفع «${uploaded.originalName}» وربطها بنجاح.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "تعذر رفع الصورة.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="adm-field adm-img-field">
      <span className="adm-sub-label">{label}</span>
      <div className="adm-img-preview-row">
        {previewUrl ? (
          <img
            src={previewUrl}
            alt={label}
            className="adm-media-thumb"
          />
        ) : null}
        <input
          className="adm-input adm-ltr"
          placeholder={placeholder}
          value={value ?? ""}
          onChange={(e) => {
            const trimmed = e.target.value.trim();
            onChange(trimmed === "" ? null : trimmed);
          }}
        />
      </div>
      <div className="adm-actions-wrap">
        <button
          type="button"
          className="adm-btn adm-btn-secondary adm-btn-sm"
          disabled={disabled}
          onClick={() => void handleUpload()}
        >
          {uploading ? "جارٍ الرفع…" : "رفع صورة"}
        </button>
        {imageAssets.length > 0 ? (
          <button
            type="button"
            className={`adm-chip${libraryOpen ? " adm-chip-active" : ""}`}
            onClick={() => setLibraryOpen((open) => !open)}
          >
            {libraryOpen
              ? "إخفاء المكتبة"
              : `اختيار من المكتبة (${imageAssets.length})`}
          </button>
        ) : null}
        {value ? (
          <button
            type="button"
            className="adm-btn adm-btn-danger adm-btn-sm"
            disabled={disabled}
            onClick={() => onChange(null)}
          >
            {clearLabel}
          </button>
        ) : null}
      </div>
      {libraryOpen && imageAssets.length > 0 ? (
        <div className="adm-img-lib-grid">
          {imageAssets.map((asset) => {
            const thumb = resolveMediaPreviewUrl(asset.url) ?? asset.url;
            const active = value === asset.url;
            return (
              <button
                key={asset.id}
                type="button"
                className={`adm-img-lib-item${active ? " adm-img-lib-item-active" : ""}`}
                onClick={() => {
                  onChange(asset.url);
                  setLibraryOpen(false);
                }}
              >
                <img src={thumb} alt={asset.originalName} className="adm-img-lib-thumb" />
                <span className="adm-img-lib-name">{asset.originalName}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
