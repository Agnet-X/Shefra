export interface UpdateCheckResult {
  updateRequired: boolean;
  mandatory: boolean;
  offline?: boolean;
  platform: 'desktop' | 'android' | 'web';
  currentVersion: string;
  currentBuild: number;
  latestVersion: string;
  latestBuild: number;
  downloadUrl: string;
  notesAr?: string;
  notesEn?: string;
}

export const RELEASE_VERSION_URL =
  'https://github.com/Agnet-X/Shefra/releases/latest/download/version.json';
export const DEFAULT_EXE_URL =
  'https://github.com/Agnet-X/Shefra/releases/latest/download/Shefra-Setup.exe';
export const DEFAULT_APK_URL =
  'https://github.com/Agnet-X/Shefra/releases/latest/download/Shefra-Android.apk';

export async function checkAppUpdate(): Promise<UpdateCheckResult | null> {
  if (typeof window === 'undefined') return null;

  // Windows Electron EXE native update check
  if (typeof window.shefraDesktop?.checkForUpdate === 'function') {
    try {
      const res = await window.shefraDesktop.checkForUpdate();
      if (res) {
        return {
          ...res,
          platform: 'desktop',
        };
      }
    } catch {
      return null;
    }
  }

  // Android APK native update check
  if (typeof window.shefraAndroid?.checkForUpdate === 'function') {
    try {
      const res = await new Promise<UpdateCheckResult | null>((resolve) => {
        const timer = setTimeout(() => {
          window.__onShefraAndroidUpdateCheck = undefined;
          resolve(null);
        }, 12000);

        window.__onShefraAndroidUpdateCheck = (payload) => {
          clearTimeout(timer);
          window.__onShefraAndroidUpdateCheck = undefined;
          resolve(payload ? { ...payload, platform: 'android' } : null);
        };

        try {
          window.shefraAndroid?.checkForUpdate?.();
        } catch {
          clearTimeout(timer);
          window.__onShefraAndroidUpdateCheck = undefined;
          resolve(null);
        }
      });
      return res;
    } catch {
      return null;
    }
  }

  return null;
}

export function openUpdateDownload(result: UpdateCheckResult): void {
  const url =
    result.downloadUrl || (result.platform === 'android' ? DEFAULT_APK_URL : DEFAULT_EXE_URL);

  if (result.platform === 'desktop' && typeof window.shefraDesktop?.openUpdateUrl === 'function') {
    void window.shefraDesktop.openUpdateUrl(url);
    return;
  }

  if (result.platform === 'android' && typeof window.shefraAndroid?.openExternal === 'function') {
    window.shefraAndroid.openExternal(url);
    return;
  }

  try {
    window.location.href = url;
  } catch {
    // ignore
  }
}
