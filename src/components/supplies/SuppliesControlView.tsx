import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutGrid,
  Package,
  ShoppingCart,
  Layers,
  Users,
  Bell,
  MessageSquare,
  History,
  ShieldAlert,
  RefreshCw,
  Link2,
  Check
} from 'lucide-react';
import {
  SupplyCategory,
  SupplyProduct,
  SupplyShoppingItem,
  SupplyTeamNotice,
  SupplyHistoryEntry,
  SupplyPushDevice,
  SupplyNotificationSettings,
  SupplyNotificationLog,
  SystemUserProfile,
  Freelancer
} from '../../types';
import { AuthUser, buildTeamSuppliesPortalLink } from '../../lib/auth';
import { supabase } from '../../lib/supabase';
import { SupplyOverviewSection, SupplySubTab } from './SupplyOverviewSection';
import { SupplyProductsSection } from './SupplyProductsSection';
import { SupplyShoppingSection } from './SupplyShoppingSection';
import { SupplyCategoriesSection } from './SupplyCategoriesSection';
import { SupplyEmployeesSection } from './SupplyEmployeesSection';
import { SupplyNotificationsSection } from './SupplyNotificationsSection';
import { SupplyNoticesSection } from './SupplyNoticesSection';
import { SupplyHistorySection } from './SupplyHistorySection';

interface Props {
  currentUser: AuthUser;
  freelancers: Freelancer[];
  deepLinkSubTab?: SupplySubTab | null;
  deepLinkItemId?: string | null;
  onClearDeepLink?: () => void;
}

const DEFAULT_NOTIFICATION_SETTINGS: SupplyNotificationSettings = {
  id: 1,
  notifications_enabled: true,
  reminder_interval_hours: 2,
  use_specific_hours: false,
  specific_hours: ['10:00', '12:00', '15:00', '18:00'],
  quiet_hours_enabled: true,
  quiet_start: '23:00',
  quiet_end: '08:00',
  apply_quiet_to_immediate: false,
  active_days: [0, 1, 2, 3, 4, 5, 6],
  only_urgent: false,
  min_pending_minutes: 30,
  timezone: 'America/Sao_Paulo'
};

export const SuppliesControlView: React.FC<Props> = ({
  currentUser,
  freelancers,
  deepLinkSubTab,
  deepLinkItemId,
  onClearDeepLink
}) => {
  const perms = currentUser.permissions;
  const isOwner = currentUser.is_owner;
  const isAdmin = isOwner || perms.can_access_settings;

  // Sub-tabs autorizadas para o usuário atual
  const availableSubTabs = useMemo(() => {
    const list: Array<{ id: SupplySubTab; label: string; icon: any; badge?: number }> = [
      { id: 'overview', label: 'Visão Geral', icon: LayoutGrid }
    ];
    if (isOwner || perms.can_view_products || perms.can_report_missing) {
      list.push({ id: 'products', label: 'Produtos', icon: Package });
    }
    if (isOwner || perms.can_view_shopping_list) {
      list.push({ id: 'shopping', label: 'Lista de Compras', icon: ShoppingCart });
    }
    list.push({ id: 'notices', label: 'Avisos da Equipe', icon: MessageSquare });
    if (isOwner || perms.can_manage_categories) {
      list.push({ id: 'categories', label: 'Categorias', icon: Layers });
    }
    if (isAdmin) {
      list.push({ id: 'employees', label: 'Funcionários e Permissões', icon: Users });
      list.push({ id: 'notifications', label: 'Notificações', icon: Bell });
    } else if (perms.can_receive_notifications) {
      list.push({ id: 'notifications', label: 'Notificações (Meu Aparelho)', icon: Bell });
    }
    if (isOwner || perms.can_view_history) {
      list.push({ id: 'history', label: 'Histórico', icon: History });
    }
    return list;
  }, [isOwner, isAdmin, perms]);

  const [subTab, setSubTab] = useState<SupplySubTab>('products');
  const [highlightedItemId, setHighlightedItemId] = useState<string | null>(null);
  const [createProdSignal, setCreateProdSignal] = useState(0);
  const [createCatSignal, setCreateCatSignal] = useState(0);
  const [historyActorFilter, setHistoryActorFilter] = useState('all');
  const [copiedEmpLink, setCopiedEmpLink] = useState(false);

  // Module Data State
  const [categories, setCategories] = useState<SupplyCategory[]>([]);
  const [products, setProducts] = useState<SupplyProduct[]>([]);
  const [shoppingItems, setShoppingItems] = useState<SupplyShoppingItem[]>([]);
  const [notices, setNotices] = useState<SupplyTeamNotice[]>([]);
  const [history, setHistory] = useState<SupplyHistoryEntry[]>([]);
  const [users, setUsers] = useState<SystemUserProfile[]>([]);
  const [devices, setDevices] = useState<SupplyPushDevice[]>([]);
  const [notifSettings, setNotifSettings] = useState<SupplyNotificationSettings>(DEFAULT_NOTIFICATION_SETTINGS);
  const [notifLogs, setNotifLogs] = useState<SupplyNotificationLog[]>([]);
  const [overviewCounts, setOverviewCounts] = useState<{ active_users_count: number; active_push_devices_count: number }>({
    active_users_count: 0,
    active_push_devices_count: 0
  });
  const [loading, setLoading] = useState(true);

  const loadModuleData = useCallback(async () => {
    try {
      const [catRes, prodRes, shopRes, notRes, cfgRes, countsRes] = await Promise.all([
        supabase.from('supply_categories').select('*').order('sort_order'),
        supabase.from('supply_products').select('*').order('name'),
        supabase.from('supply_shopping_items').select('*').in('status', ['missing', 'purchased']).order('reported_at', { ascending: false }),
        supabase.from('supply_team_notices').select('*').order('created_at', { ascending: false }).limit(80),
        supabase.from('supply_notification_settings').select('*').eq('id', 1).single(),
        supabase.rpc('supply_get_overview_counts', { p_session_token: currentUser.session_token })
      ]);

      if (catRes.data) setCategories(catRes.data);
      if (prodRes.data) setProducts(prodRes.data);
      if (shopRes.data) setShoppingItems(shopRes.data);
      if (notRes.data) setNotices(notRes.data);
      if (cfgRes.data) setNotifSettings(cfgRes.data);
      if (countsRes.data) setOverviewCounts(countsRes.data);

      // Histórico somente se autorizado no backend
      if (isOwner || perms.can_view_history) {
        const { data: histData } = await supabase.rpc('supply_list_history', {
          p_session_token: currentUser.session_token,
          p_limit: 300
        });
        if (Array.isArray(histData)) setHistory(histData);
      }

      // Contas & Notificações Logs para admins
      if (isAdmin) {
        const [usersRes, devsRes, logsRes] = await Promise.all([
          supabase.rpc('supply_list_users', { p_session_token: currentUser.session_token }),
          supabase.rpc('supply_list_push_devices', { p_session_token: currentUser.session_token }),
          supabase.from('supply_notification_logs').select('*').order('created_at', { ascending: false }).limit(80)
        ]);
        if (Array.isArray(usersRes.data)) setUsers(usersRes.data);
        if (Array.isArray(devsRes.data)) setDevices(devsRes.data);
        if (logsRes.data) setNotifLogs(logsRes.data);
      } else if (perms.can_receive_notifications) {
        const { data: myDevs } = await supabase.rpc('supply_list_push_devices', {
          p_session_token: currentUser.session_token
        });
        if (Array.isArray(myDevs)) setDevices(myDevs);
      }
    } catch (err) {
      console.error('Erro ao carregar Controle de Insumos:', err);
    } finally {
      setLoading(false);
    }
  }, [currentUser.session_token, isAdmin, isOwner, perms.can_view_history, perms.can_receive_notifications]);

  useEffect(() => {
    loadModuleData();
  }, [loadModuleData]);

  // Realtime sync para lista compartilhada, mural, produtos e categorias
  useEffect(() => {
    const channel = supabase
      .channel('supplies-realtime-module')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'supply_categories' }, () => loadModuleData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'supply_products' }, () => loadModuleData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'supply_shopping_items' }, () => loadModuleData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'supply_team_notices' }, () => loadModuleData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'supply_notification_logs' }, () => loadModuleData())
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadModuleData]);

  // Deep link handler (ex: clicar na notificação push abre exatamente o item na lista)
  useEffect(() => {
    if (deepLinkSubTab && availableSubTabs.some((t) => t.id === deepLinkSubTab)) {
      setSubTab(deepLinkSubTab);
      if (deepLinkItemId) {
        setHighlightedItemId(deepLinkItemId);
        setTimeout(() => {
          const el = document.getElementById(`shopping-item-${deepLinkItemId}`);
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 300);
      }
      if (onClearDeepLink) onClearDeepLink();
    }
  }, [deepLinkSubTab, deepLinkItemId, availableSubTabs, onClearDeepLink]);

  // Segurança: impede navegação direta para sub-aba não autorizada
  useEffect(() => {
    if (!availableSubTabs.some((t) => t.id === subTab)) {
      setSubTab(availableSubTabs[0]?.id || 'overview');
    }
  }, [subTab, availableSubTabs]);

  if (!isOwner && !perms.can_access_supplies) {
    return (
      <div className="page-container">
        <div className="card" style={{ textAlign: 'center', padding: '48px 20px' }}>
          <ShieldAlert size={48} color="#F43F5E" style={{ margin: '0 auto 12px' }} />
          <h2 style={{ color: '#F8FAFC', marginBottom: '6px' }}>Acesso Restrito</h2>
          <p style={{ color: 'var(--text-secondary)' }}>
            Sua conta não possui permissão para acessar o Controle de Insumos. Solicite liberação ao administrador.
          </p>
        </div>
      </div>
    );
  }

  const missingCount = shoppingItems.filter((i) => i.status === 'missing').length;
  const openNoticesCount = notices.filter((n) => !n.is_resolved).length;

  return (
    <div className="page-container">
      {/* Header */}
      <div className="view-header" style={{ marginBottom: '16px' }}>
        <div className="view-header-title">
          <h1 style={{ fontSize: '1.75rem', color: '#F8FAFC', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Package size={26} color="#F59E0B" />
            Controle de Insumos
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '2px' }}>
            Operação rápida da cozinha, lista de compras em tempo real, equipe e notificações seletivas
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {isAdmin && (
            <button
              type="button"
              className={`btn btn-sm ${copiedEmpLink ? 'btn-success' : 'btn-gold'}`}
              onClick={async () => {
                const link = buildTeamSuppliesPortalLink();
                await navigator.clipboard.writeText(link);
                setCopiedEmpLink(true);
                setTimeout(() => setCopiedEmpLink(false), 2200);
              }}
              title="Copiar link para enviar aos funcionários"
            >
              {copiedEmpLink ? <Check size={15} /> : <Link2 size={15} />}
              <span>{copiedEmpLink ? 'Link Copiado!' : 'Link dos Funcionários'}</span>
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={loadModuleData}
            disabled={loading}
            title="Sincronizar agora"
          >
            <RefreshCw size={15} />
            <span>Atualizar</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs (Responsive Horizontal Scroll on Mobile) */}
      <div style={{
        display: 'flex',
        gap: '8px',
        overflowX: 'auto',
        paddingBottom: '10px',
        marginBottom: '16px',
        borderBottom: '1px solid var(--border-color)'
      }}>
        {availableSubTabs.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          const badge =
            t.id === 'shopping' && missingCount > 0 ? missingCount :
            t.id === 'notices' && openNoticesCount > 0 ? openNoticesCount : null;

          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 14px',
                borderRadius: '10px',
                border: active ? '1px solid rgba(244, 63, 94, 0.4)' : '1px solid var(--border-color)',
                backgroundColor: active ? 'rgba(244, 63, 94, 0.16)' : 'var(--bg-card)',
                color: active ? '#FB7185' : '#CBD5E1',
                fontWeight: active ? 700 : 600,
                fontSize: '0.84rem',
                whiteSpace: 'nowrap',
                cursor: 'pointer',
                flexShrink: 0
              }}
            >
              <Icon size={16} />
              <span>{t.label}</span>
              {badge ? (
                <span style={{
                  backgroundColor: '#F43F5E',
                  color: '#FFFFFF',
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  padding: '1px 7px',
                  borderRadius: '999px'
                }}>
                  {badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {loading && products.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '48px', color: 'var(--text-secondary)' }}>
          Carregando Controle de Insumos...
        </div>
      ) : (
        <>
          {subTab === 'overview' && (
            <SupplyOverviewSection
              currentUser={currentUser}
              categories={categories}
              products={products}
              shoppingItems={shoppingItems}
              history={history}
              notices={notices}
              activeUsersCount={overviewCounts.active_users_count}
              activeDevicesCount={overviewCounts.active_push_devices_count}
              onNavigateSubTab={setSubTab}
              onQuickCreateProduct={() => { setSubTab('products'); setCreateProdSignal((s) => s + 1); }}
              onQuickCreateCategory={() => { setSubTab('categories'); setCreateCatSignal((s) => s + 1); }}
            />
          )}

          {subTab === 'products' && (
            <SupplyProductsSection
              currentUser={currentUser}
              categories={categories}
              products={products}
              shoppingItems={shoppingItems}
              onRefresh={loadModuleData}
              externalOpenCreateSignal={createProdSignal}
              onNavigateShopping={(itemId) => {
                if (itemId) setHighlightedItemId(itemId);
                setSubTab('shopping');
              }}
            />
          )}

          {subTab === 'shopping' && (
            <SupplyShoppingSection
              currentUser={currentUser}
              categories={categories}
              products={products}
              shoppingItems={shoppingItems}
              highlightedItemId={highlightedItemId}
              onRefresh={loadModuleData}
            />
          )}

          {subTab === 'categories' && (
            <SupplyCategoriesSection
              currentUser={currentUser}
              categories={categories}
              products={products}
              onRefresh={loadModuleData}
              externalOpenCreateSignal={createCatSignal}
            />
          )}

          {subTab === 'employees' && isAdmin && (
            <SupplyEmployeesSection
              currentUser={currentUser}
              users={users}
              freelancers={freelancers}
              onRefresh={loadModuleData}
              onViewUserHistory={(actorName) => {
                setHistoryActorFilter(actorName);
                setSubTab('history');
              }}
            />
          )}

          {subTab === 'notifications' && (
            <SupplyNotificationsSection
              currentUser={currentUser}
              users={users}
              devices={devices}
              settings={notifSettings}
              logs={notifLogs}
              onRefresh={loadModuleData}
            />
          )}

          {subTab === 'notices' && (
            <SupplyNoticesSection
              notices={notices}
              shoppingItems={shoppingItems}
              products={products}
              categories={categories}
              onOpenShoppingItem={(itemId) => {
                setHighlightedItemId(itemId);
                setSubTab('shopping');
              }}
            />
          )}

          {subTab === 'history' && (isOwner || perms.can_view_history) && (
            <SupplyHistorySection
              history={history}
              notificationLogs={notifLogs}
              categories={categories}
              products={products}
              initialActorFilter={historyActorFilter}
            />
          )}
        </>
      )}
    </div>
  );
};
