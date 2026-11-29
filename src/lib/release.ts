/* MOG AI — release metadata for the Windows installer.
 * The static Render deployment has no API; the Render web server exposes
 * /api/version and redirects /download/windows to the real EXE when
 * MOG_EXE_URL is configured. Never fabricate a download URL.
 */
export interface ReleaseInfo {
  version: string;
  available: boolean;
  downloadUrl: string | null;
  releasesUrl: string | null;
  file: string;
  notes?: string;
  localOrigin?: string;
}

const INSTALLER_FILE = "MOG-AI-Setup.exe";

// The repository ships a verified real installer at public/downloads (served
// as /downloads/MOG-AI-Setup.exe). This fallback lets a purely static preview
// download it even when /api/version is unavailable. Pass VITE_MOG_EXE_URL to
// override it (for example with the GitHub Release asset URL).
const BAKED_EXE_URL = String(import.meta.env?.VITE_MOG_EXE_URL ?? "/downloads/MOG-AI-Setup.exe").trim();
const BAKED_RELEASES_URL = String(import.meta.env?.VITE_MOG_RELEASES_URL ?? "").trim();

export async function getReleaseInfo(): Promise<ReleaseInfo> {
  const bakedVersion = "3.0.0";
  try {
    const response = await fetch("/api/version", { cache: "no-store" });
    if (response.ok) {
      const data = (await response.json()) as Partial<ReleaseInfo>;
      if (data.version) {
        return {
          version: String(data.version),
          available: Boolean(data.available && data.downloadUrl),
          downloadUrl: data.available && data.downloadUrl ? String(data.downloadUrl) : null,
          releasesUrl: data.releasesUrl ? String(data.releasesUrl) : null,
          file: data.file ? String(data.file) : INSTALLER_FILE,
          notes: data.notes ? String(data.notes) : undefined,
          localOrigin: data.localOrigin ? String(data.localOrigin) : undefined,
        };
      }
    }
  } catch {
    /* static preview or offline */
  }
  // Static hosting fallback: bake the direct release URL at build time.
  return {
    version: bakedVersion,
    available: Boolean(BAKED_EXE_URL),
    downloadUrl: BAKED_EXE_URL || null,
    releasesUrl: BAKED_RELEASES_URL || null,
    file: INSTALLER_FILE,
    notes: BAKED_EXE_URL
      ? "Windows kurulum dosyası yayın paketinde hazır."
      : "İndirme bağlantısı yayın ortamına tanımlanmamış.",
  };
}

export function detectRuntime(): "local-desktop" | "linux-exe" | "browser" {
  if (!window.mogAPI?.isDesktop) return "browser";
  if (/Windows/i.test(navigator.userAgent)) return "local-desktop";
  return "linux-exe";
}


