import { supabase } from './supabase';

const DEVICE_FP_KEY = 'umami_zen_device_fingerprint_v1';

export function getOrCreateDeviceFingerprint(): string {
  try {
    let fp = localStorage.getItem(DEVICE_FP_KEY);
    if (!fp) {
      fp = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(DEVICE_FP_KEY, fp);
    }
    return fp;
  } catch {
    return `dev-${Date.now()}`;
  }
}

export function detectDeviceMetadata(): {
  deviceType: 'iphone' | 'android' | 'desktop' | 'tablet';
  suggestedName: string;
  isIOS: boolean;
  isStandalonePWA: boolean;
} {
  if (typeof navigator === 'undefined') {
    return { deviceType: 'desktop', suggestedName: 'Computador', isIOS: false, isStandalonePWA: false };
  }
  const ua = navigator.userAgent || '';
  const isIPhone = /iPhone/i.test(ua);
  const isIPad = /iPad/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isIOS = isIPhone || isIPad;
  const isStandalonePWA =
    (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    Boolean((navigator as any).standalone);

  let deviceType: 'iphone' | 'android' | 'desktop' | 'tablet' = 'desktop';
  let suggestedName = 'Computador';

  if (isIPhone) {
    deviceType = 'iphone';
    suggestedName = 'iPhone';
  } else if (isIPad) {
    deviceType = 'tablet';
    suggestedName = 'iPad';
  } else if (isAndroid) {
    deviceType = 'android';
    suggestedName = 'Celular Android';
  } else if (/Windows/i.test(ua)) {
    deviceType = 'desktop';
    suggestedName = 'Computador Windows';
  } else if (/Mac/i.test(ua)) {
    deviceType = 'desktop';
    suggestedName = 'Mac';
  }

  return { deviceType, suggestedName, isIOS, isStandalonePWA };
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function getBrowserNotificationPermission(): 'granted' | 'denied' | 'default' | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
    return 'unsupported';
  }
  return Notification.permission as 'granted' | 'denied' | 'default';
}

export async function registerOrSyncCurrentDevice(
  sessionToken: string,
  options?: { requestPermission?: boolean; customName?: string; userName?: string }
): Promise<{
  deviceId: string | null;
  permissionStatus: 'granted' | 'denied' | 'default' | 'unsupported';
  hasSubscription: boolean;
  needsIOSInstall: boolean;
  error?: string;
}> {
  const fp = getOrCreateDeviceFingerprint();
  const meta = detectDeviceMetadata();
  const needsIOSInstall = meta.isIOS && !meta.isStandalonePWA;

  const firstName = (options?.userName || '').trim().split(/\s+/)[0];
  const defaultName = options?.customName?.trim()
    || (firstName ? `${meta.suggestedName} (${firstName})` : meta.suggestedName);

  let perm = getBrowserNotificationPermission();

  if (options?.requestPermission && perm !== 'unsupported') {
    if (needsIOSInstall) {
      return {
        deviceId: null,
        permissionStatus: perm,
        hasSubscription: false,
        needsIOSInstall: true,
        error: 'No iPhone/iPad, instale o app na Tela de Início (Compartilhar -> Adicionar à Tela de Início) antes de ativar as notificações push.'
      };
    }
    try {
      perm = await Notification.requestPermission();
    } catch (e: any) {
      return {
        deviceId: null,
        permissionStatus: perm,
        hasSubscription: false,
        needsIOSInstall,
        error: e?.message || 'Não foi possível solicitar permissão de notificação.'
      };
    }
  }

  let endpoint: string | null = null;
  let p256dh: string | null = null;
  let auth: string | null = null;
  let subJson: Record<string, any> | null = null;

  if (perm === 'granted' && 'serviceWorker' in navigator && 'PushManager' in window) {
    try {
      const reg = await navigator.serviceWorker.ready;
      const { data: vapidPublicKey, error: vErr } = await supabase.rpc('get_vapid_public_key');
      if (vErr || !vapidPublicKey) throw new Error('Chave VAPID não encontrada.');

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as unknown as BufferSource
        });
      }

      const raw = sub.toJSON();
      endpoint = raw.endpoint || sub.endpoint || null;
      p256dh = raw.keys?.p256dh || null;
      auth = raw.keys?.auth || null;
      subJson = raw as Record<string, any>;
    } catch (e: any) {
      // Salva o aparelho mesmo sem subscription ativa para diagnóstico
      console.warn('Falha ao obter inscrição Web Push:', e?.message);
    }
  }

  const { data: devId, error: regErr } = await supabase.rpc('supply_register_push_device', {
    p_session_token: sessionToken,
    p_device_fingerprint: fp,
    p_device_name: defaultName,
    p_device_type: meta.deviceType,
    p_push_endpoint: endpoint,
    p_push_p256dh: p256dh,
    p_push_auth: auth,
    p_subscription_json: subJson,
    p_permission_status: perm
  });

  if (regErr) {
    return {
      deviceId: null,
      permissionStatus: perm,
      hasSubscription: Boolean(endpoint),
      needsIOSInstall,
      error: regErr.message
    };
  }

  return {
    deviceId: devId as string,
    permissionStatus: perm,
    hasSubscription: Boolean(endpoint && p256dh && auth),
    needsIOSInstall
  };
}
