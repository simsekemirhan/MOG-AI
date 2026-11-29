/* MOG AI — release metadata for the Windows installer.
 *
 * The canonical download is the GitHub Releases asset. The Render server may
 * expose /download/windows as a verified 302 redirect, but the UI prefers the
 * direct GitHub URL so a static-hosting SPA fallback can never return
 * index.html (581 KB) with an .exe name.
 */
export interface ReleaseInfo {
  version: string;
  available: boolean;
  downloadUrl: string | null;
  directUrl: string | null;
  releasesUrl: string | null;
  file: string;
  notes?: string;
  size?: number | null;
  sha256?: string | null;
  source?: string;
  tag?: string | null;
}

const INSTALLER_FILE = "MOG-AI-Setup.exe";
const DEFAULT_REPO = "simsekemirhan/MOG-AI";
const DEFAULT_GITHUB_EXE = `https://github.com/${DEFAULT_REPO}/releases/latest/download/${INSTALLER_FILE}`;

const BAKED_EXE_URL = String(import.meta.env?.VITE_MOG_EXE_URL ?? "").trim();
const BAKED_RELEASES_URL =
  String(import.meta.env?.VITE_MOG_RELEASES_URL ?? "").trim() ||
  `https://github.com/${DEFAULT_REPO}/releases`;

/** Sadece güvenli, doğrudan .exe adreslerini kabul et. */
function safeInstallerUrl(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  try {
    const url = new URL(raw, window.location.origin);
    if (!/^https?:$/.test(url.protocol)) return null;
    if (!/\.exe$/i.test(url.pathname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export async function getReleaseInfo(): Promise<ReleaseInfo> {
  const bakedVersion = "3.1.0";
  try {
    const response = await fetch("/api/version", { cache: "no-store", credentials: "omit" });
    if (response.ok) {
      const data = (await response.json()) as Partial<ReleaseInfo> & { directUrl?: string | null };
      if (data.version) {
        // Doğrudan GitHub asset URL'si varsa onu kullan. `/download/windows`
        // yalnızca API doğrudan URL vermezse yedek olarak kullanılır.
        const direct = safeInstallerUrl(data.directUrl ?? data.downloadUrl);
        const download = direct ?? safeInstallerUrl(data.downloadUrl);
        return {
          version: String(data.version),
          available: Boolean(data.available && download),
          downloadUrl: download,
          directUrl: direct,
          releasesUrl: data.releasesUrl ? String(data.releasesUrl) : BAKED_RELEASES_URL,
          file: data.file ? String(data.file) : INSTALLER_FILE,
          notes: data.notes ? String(data.notes) : undefined,
          size: typeof data.size === "number" ? data.size : null,
          sha256: data.sha256 ? String(data.sha256) : null,
          source: data.source ? String(data.source) : undefined,
          tag: data.tag ? String(data.tag) : null,
        };
      }
    }
  } catch {
    /* static preview or offline */
  }
  const fallback = safeInstallerUrl(BAKED_EXE_URL) ?? safeInstallerUrl(DEFAULT_GITHUB_EXE);
  return {
    version: bakedVersion,
    available: Boolean(fallback),
    downloadUrl: fallback,
    directUrl: fallback,
    releasesUrl: BAKED_RELEASES_URL,
    file: INSTALLER_FILE,
    notes: fallback
      ? "GitHub Releases üzerinden doğrudan indirme."
      : "İndirme bağlantısı yapılandırılmamış.",
    size: null,
    sha256: null,
    source: "github",
    tag: null,
  };
}

export function detectRuntime(): "local-desktop" | "linux-exe" | "browser" {
  if (!window.mogAPI?.isDesktop) return "browser";
  if (/Windows/i.test(navigator.userAgent)) return "local-desktop";
  return "linux-exe";
}
