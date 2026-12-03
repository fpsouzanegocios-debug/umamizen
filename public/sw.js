const CACHE_NAME = 'sushi-gestao-v4';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/logo-umami-zen.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-192.svg',
  '/icons/icon-512.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  if (event.request.url.includes('supabase.co') || event.request.url.includes('/api/')) return;

  const isHtmlNav = event.request.mode === 'navigate' || event.request.headers.get('accept')?.includes('text/html');
  if (isHtmlNav) {
    event.respondWith(
      fetch(event.request)
        .then((resp) => {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((c) => c.put(event.request, clone)).catch(() => {});
          return resp;
        })
        .catch(() => caches.match(event.request).then((c) => c || caches.match('/index.html')))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request))
  );
});

// ============================================================================
// WEB PUSH NOTIFICATIONS (App aberto, em segundo plano ou fechado)
// ============================================================================
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Umami Zen — Controle de Insumos',
    body: 'Há uma nova atualização na lista de compras.',
    url: '/#controle-insumos/compras/',
    tag: 'umami-supply-notification',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png'
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch {
    if (event.data) {
      payload.body = event.data.text();
    }
  }

  event.waitUntil((async () => {
    const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });

    // Avisa todas as abas abertas para mostrar o alerta visual sem duplicar notificações
    for (const client of clientList) {
      client.postMessage({ type: 'SUPPLY_PUSH_RECEIVED', payload });
    }

    // Exibe a notificação do sistema operacional (usa tag para evitar duplicidade no aparelho)
    await self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: payload.icon || '/icons/icon-192.png',
      badge: payload.badge || '/icons/icon-192.png',
      tag: payload.tag || 'umami-supply-notification',
      renotify: true,
      requireInteraction: false,
      vibrate: [200, 100, 200],
      data: {
        url: payload.url || '/#controle-insumos/compras/',
        target_tab: payload.target_tab || null,
        shopping_item_id: payload.shopping_item_id || null
      }
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawData = event.notification.data || {};
  const targetUrl = rawData.url || '/#controle-insumos/compras/';
  const isPayables =
    rawData.target_tab === 'payables' ||
    String(targetUrl).includes('insumos-pagar') ||
    String(targetUrl).includes('payables');
  const resolvedPath = isPayables ? '/#insumos-pagar' : targetUrl;
  const fullTargetUrl = new URL(resolvedPath, self.location.origin).href;
  const msgType = isPayables ? 'NAVIGATE_PAYABLES' : 'NAVIGATE_SUPPLY';

  event.waitUntil((async () => {
    const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });

    for (const client of clientList) {
      if ('focus' in client) {
        await client.focus();
        client.postMessage({ type: msgType, url: fullTargetUrl });
        if ('navigate' in client) {
          try { await client.navigate(fullTargetUrl); } catch { /* handled via postMessage */ }
        }
        return;
      }
    }

    if (self.clients.openWindow) {
      await self.clients.openWindow(fullTargetUrl);
    }
  })());
});
