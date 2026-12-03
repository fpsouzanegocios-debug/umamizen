export const PWA_INSTALLED_STORAGE_KEY = 'umami_zen_pwa_installed_v1';
export const PWA_DISMISSED_SESSION_KEY = 'umami_zen_pwa_dismissed_session_v1';

export type MobileDeviceKind = 'ios' | 'android' | 'desktop';

export interface MobileInstallEnvironment {
  deviceKind: MobileDeviceKind;
  deviceLabel: string;
  isIOS: boolean;
  isIPad: boolean;
  isAndroid: boolean;
  isMobile: boolean;
  isSafariIOS: boolean;
  isInAppBrowser: boolean;
  isStandalone: boolean;
}

/**
 * Detecta o tipo de aparelho, navegador e se o aplicativo já está rodando como PWA instalado.
 */
export function detectMobileInstallEnvironment(): MobileInstallEnvironment {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      deviceKind: 'desktop',
      deviceLabel: 'Computador',
      isIOS: false,
      isIPad: false,
      isAndroid: false,
      isMobile: false,
      isSafariIOS: false,
      isInAppBrowser: false,
      isStandalone: false
    };
  }

  const ua = navigator.userAgent || '';
  const isIPhone = /iPhone|iPod/i.test(ua);
  const isIPad = /iPad/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isIOS = isIPhone || isIPad;
  const isAndroid = /Android/i.test(ua);
  const isMobile = isIOS || isAndroid;

  const isInAppBrowser = /WhatsApp|Instagram|FBAN|FBAV|FB_IAB|Messenger|Line/i.test(ua);
  const isSafariIOS =
    isIOS &&
    /Safari/i.test(ua) &&
    !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|WhatsApp|Instagram|FBAN|FBAV/i.test(ua);

  const isStandalone = Boolean(
    (window.matchMedia &&
      (window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches ||
        window.matchMedia('(display-mode: minimal-ui)').matches)) ||
      (navigator as unknown as { standalone?: boolean }).standalone ||
      (document.referrer || '').includes('android-app://')
  );

  let deviceKind: MobileDeviceKind = 'desktop';
  let deviceLabel = 'Computador';

  if (isIPhone) {
    deviceKind = 'ios';
    deviceLabel = 'iPhone';
  } else if (isIPad) {
    deviceKind = 'ios';
    deviceLabel = 'iPad';
  } else if (isAndroid) {
    deviceKind = 'android';
    deviceLabel = 'Celular Android';
  }

  return {
    deviceKind,
    deviceLabel,
    isIOS,
    isIPad,
    isAndroid,
    isMobile,
    isSafariIOS,
    isInAppBrowser,
    isStandalone
  };
}

/**
 * Marca permanentemente neste navegador que o aplicativo já foi baixado.
 */
export function markAppInstalled(): void {
  try {
    localStorage.setItem(PWA_INSTALLED_STORAGE_KEY, 'true');
    sessionStorage.removeItem(PWA_DISMISSED_SESSION_KEY);
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

/**
 * Verifica se o aplicativo já está instalado (rodando em modo standalone ou marcado previamente).
 */
export function isAppMarkedInstalled(): boolean {
  const env = detectMobileInstallEnvironment();
  if (env.isStandalone) {
    markAppInstalled();
    return true;
  }
  try {
    return localStorage.getItem(PWA_INSTALLED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

/**
 * Oculta o guia apenas na sessão atual quando o usuário toca em "Agora não".
 */
export function dismissInstallGuideForSession(): void {
  try {
    sessionStorage.setItem(PWA_DISMISSED_SESSION_KEY, 'true');
  } catch {
    // Ignore storage errors
  }
}

/**
 * Consulta a API getInstalledRelatedApps (quando suportada no Android/Chrome) para detectar instalação prévia.
 */
export async function checkRelatedInstalledApps(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  const navWithRelated = navigator as Navigator & {
    getInstalledRelatedApps?: () => Promise<Array<{ platform?: string; id?: string }>>;
  };
  if (typeof navWithRelated.getInstalledRelatedApps !== 'function') {
    return false;
  }
  try {
    const apps = await navWithRelated.getInstalledRelatedApps();
    if (Array.isArray(apps) && apps.length > 0) {
      markAppInstalled();
      return true;
    }
  } catch {
    // Unsupported or blocked by browser permissions
  }
  return false;
}

/**
 * Define se o guia automático deve aparecer ao abrir no celular.
 */
export function shouldAutoShowInstallGuide(): boolean {
  if (isAppMarkedInstalled()) return false;
  const env = detectMobileInstallEnvironment();
  if (!env.isMobile) return false;
  try {
    return sessionStorage.getItem(PWA_DISMISSED_SESSION_KEY) !== 'true';
  } catch {
    return true;
  }
}
