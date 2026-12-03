import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from './lib/supabase';
import { 
  SystemSettings, 
  NeighborhoodRate, 
  NeighborhoodAlias, 
  Courier, 
  Order, 
  Delivery, 
  AccountsPayable, 
  Freelancer, 
  FreelancerShift, 
  Investment, 
  CashTransaction, 
  CashInitialBalance,
  MonthlyGoal, 
  ClosedDay, 
  PendingIssue,
  DateRange,
  DateFilterCategory,
  FixedCost,
  FixedCostPayment
} from './types';
import { getDefaultDateRange } from './lib/dateUtils';
import { getFixedCostsForSingleMonth } from './lib/fixedCostUtils';
import { Sidebar, TabType } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { DashboardView } from './components/dashboard/DashboardView';
import { PerformanceView } from './components/performance/PerformanceView';
import { OrdersView } from './components/orders/OrdersView';
import { CouriersView } from './components/couriers/CouriersView';
import { PayablesView } from './components/payables/PayablesView';
import { FixedCostsView } from './components/fixed_costs/FixedCostsView';
import { FreelancersView } from './components/freelancers/FreelancersView';
import { ClockInView } from './components/freelancers/ClockInView';
import { CourierPortalView } from './components/couriers/CourierPortalView';
import { InvestmentsView } from './components/investments/InvestmentsView';
import { CashView } from './components/cash/CashView';
import { GoalsView } from './components/goals/GoalsView';
import { SettingsView } from './components/settings/SettingsView';
import { SuppliesControlView } from './components/supplies/SuppliesControlView';
import { SupplySubTab } from './components/supplies/SupplyOverviewSection';
import { ImportModal } from './components/imports/ImportModal';
import { LoginView } from './components/auth/LoginView';
import { EmployeeSuppliesLoginView } from './components/auth/EmployeeSuppliesLoginView';
import { authService, AuthUser, isEmployeeSuppliesPortalUrl } from './lib/auth';
import { registerOrSyncCurrentDevice } from './lib/pushNotifications';
import {
  InstallAppGuideModal,
  BeforeInstallPromptEvent
} from './components/pwa/InstallAppGuideModal';
import {
  detectMobileInstallEnvironment,
  isAppMarkedInstalled,
  markAppInstalled,
  dismissInstallGuideForSession,
  checkRelatedInstalledApps,
  shouldAutoShowInstallGuide
} from './lib/pwaInstall';
import { Bell, X } from 'lucide-react';

const DEFAULT_SETTINGS: SystemSettings = {
  id: 1,
  ifood_fee_pct: 15.00,
  aiqfome_fee_pct: 15.00,
  card_debit_fee_pct: 1.64,
  card_credit_fee_pct: 3.53,
  site_free_shipping_cost: 8.00,
  coupon_suggested_amount: 10.00,
  courier_base_rate: 8.00,
  freelancer_default_rate: 15.00,
  fixed_closed_day: 'tuesday',
  payable_alert_days: 1,
  updated_at: new Date().toISOString()
};

export const App: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() => authService.getCurrentUser());
  const [activeTab, setActiveTab] = useState<TabType>(() => {
    const u = authService.getCurrentUser();
    const h = typeof window !== 'undefined' ? (window.location.hash || '').toLowerCase() : '';
    if (isEmployeeSuppliesPortalUrl() || (u && !u.is_owner && !u.can_access_financial)) return 'supplies_control';
    if (h.includes('insumos-pagar') || h.includes('payables')) return 'payables';
    return 'dashboard';
  });
  const [isEmployeeSuppliesPortal, setIsEmployeeSuppliesPortal] = useState<boolean>(() => isEmployeeSuppliesPortalUrl());
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(false);
  const [suppliesAlertCount, setSuppliesAlertCount] = useState<number>(0);
  const [supplyDeepLink, setSupplyDeepLink] = useState<{ subTab: SupplySubTab; itemId?: string | null } | null>(null);
  const [inAppToast, setInAppToast] = useState<{
    title: string;
    body: string;
    itemId?: string | null;
    targetTab?: 'supplies_control' | 'payables';
    actionLabel?: string;
  } | null>(null);
  const lastPushToastIdsRef = React.useRef<Set<string>>(new Set());
  const lastPayableAlertSigRef = React.useRef<string>('');
  const lastPayableSyncAtRef = React.useRef<number>(0);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isAppInstalled, setIsAppInstalled] = useState<boolean>(() => isAppMarkedInstalled());
  const [showInstallGuide, setShowInstallGuide] = useState<boolean>(() => shouldAutoShowInstallGuide());

  useEffect(() => {
    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      markAppInstalled();
      setIsAppInstalled(true);
      setShowInstallGuide(false);
      setDeferredInstallPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);

    checkRelatedInstalledApps().then((installed) => {
      if (installed) {
        setIsAppInstalled(true);
        setShowInstallGuide(false);
      }
    });

    const mql = window.matchMedia ? window.matchMedia('(display-mode: standalone)') : null;
    const onDisplayModeChange = (ev: MediaQueryListEvent) => {
      if (ev.matches) {
        markAppInstalled();
        setIsAppInstalled(true);
        setShowInstallGuide(false);
      }
    };
    mql?.addEventListener?.('change', onDisplayModeChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
      mql?.removeEventListener?.('change', onDisplayModeChange);
    };
  }, []);

  const handleLogout = async () => {
    await authService.logout();
    setCurrentUser(null);
  };

  // Per-category independent date filters (ensuring no global cross-category overwrite)
  const [categoryDateRanges, setCategoryDateRanges] = useState<Record<DateFilterCategory, DateRange>>({
    dashboard: getDefaultDateRange(),
    performance: getDefaultDateRange(),
    orders: getDefaultDateRange(),
    couriers: getDefaultDateRange(),
    payables: getDefaultDateRange(),
    fixed_costs: getDefaultDateRange(),
    freelancers: getDefaultDateRange(),
    investments: getDefaultDateRange(),
    cash: getDefaultDateRange(),
    goals: getDefaultDateRange(),
  });

  const handleCategoryDateRangeChange = useCallback((category: DateFilterCategory, newRange: DateRange) => {
    setCategoryDateRanges((prev) => ({
      ...prev,
      [category]: newRange,
    }));
  }, []);

  const activeCategoryRange = (activeTab in categoryDateRanges)
    ? categoryDateRanges[activeTab as DateFilterCategory]
    : undefined;

  const handleActiveCategoryDateRangeChange = useCallback((newRange: DateRange) => {
    if (activeTab in categoryDateRanges) {
      handleCategoryDateRangeChange(activeTab as DateFilterCategory, newRange);
    }
  }, [activeTab, handleCategoryDateRangeChange]);

  // Global Modals
  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);
  const [importModalTab, setImportModalTab] = useState<'import' | 'history'>('import');
  const [isClosedDayModalOpen, setIsClosedDayModalOpen] = useState<boolean>(false);
  const [isNewCashModalOpen, setIsNewCashModalOpen] = useState<boolean>(false);
  const [isNewPayableModalOpen, setIsNewPayableModalOpen] = useState<boolean>(false);
  const [isNewInvestmentModalOpen, setIsNewInvestmentModalOpen] = useState<boolean>(false);
  const [isNewFixedCostModalOpen, setIsNewFixedCostModalOpen] = useState<boolean>(false);

  const handleOpenImport = (tab: 'import' | 'history' = 'import') => {
    setImportModalTab(tab);
    setIsImportModalOpen(true);
  };

  // Data states
  const [settings, setSettings] = useState<SystemSettings>(DEFAULT_SETTINGS);
  const [neighborhoodRates, setNeighborhoodRates] = useState<NeighborhoodRate[]>([]);
  const [neighborhoodAliases, setNeighborhoodAliases] = useState<NeighborhoodAlias[]>([]);
  const [couriers, setCouriers] = useState<Courier[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [payables, setPayables] = useState<AccountsPayable[]>([]);
  const [fixedCosts, setFixedCosts] = useState<FixedCost[]>([]);
  const [fixedCostPayments, setFixedCostPayments] = useState<FixedCostPayment[]>([]);
  const [freelancers, setFreelancers] = useState<Freelancer[]>([]);
  const [shifts, setShifts] = useState<FreelancerShift[]>([]);
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [cashTransactions, setCashTransactions] = useState<CashTransaction[]>([]);
  const [initialBalances, setInitialBalances] = useState<CashInitialBalance[]>([]);
  const [monthlyGoals, setMonthlyGoals] = useState<MonthlyGoal[]>([]);
  const [closedDays, setClosedDays] = useState<ClosedDay[]>([]);
  const [pendingIssues, setPendingIssues] = useState<PendingIssue[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const fetchAllData = useCallback(async () => {
    try {
      // 1. Settings
      const { data: sData } = await supabase.from('settings').select('*').limit(1).single();
      if (sData) setSettings(sData);

      // 2. Neighborhood Rates & Aliases
      const { data: nrData } = await supabase.from('neighborhood_rates').select('*').order('name');
      if (nrData) setNeighborhoodRates(nrData);

      const { data: naData } = await supabase.from('neighborhood_aliases').select('*');
      if (naData) setNeighborhoodAliases(naData);

      // 3. Couriers
      const { data: cData } = await supabase.from('couriers').select('*').order('name');
      if (cData) setCouriers(cData);

      // 4. Orders
      const { data: oData } = await supabase.from('orders').select('*').order('order_date', { ascending: false });
      if (oData) setOrders(oData);

      // 5. Deliveries
      const { data: dData } = await supabase.from('deliveries').select('*').order('delivery_date', { ascending: false });
      if (dData) setDeliveries(dData);

      // 6. Payables
      const { data: pData } = await supabase.from('accounts_payable').select('*').order('due_date', { ascending: true });
      if (pData) setPayables(pData);

      // 6.1. Fixed Costs (Custos Fixos) & Payments
      const { data: fcData } = await supabase.from('fixed_costs').select('*').order('due_date', { ascending: true });
      if (fcData) setFixedCosts(fcData);

      const { data: fcpData } = await supabase.from('fixed_cost_payments').select('*');
      if (fcpData) setFixedCostPayments(fcpData);

      // 7. Freelancers & Shifts
      const { data: fData } = await supabase.from('freelancers').select('*').order('name');
      if (fData) setFreelancers(fData);

      const { data: fsData } = await supabase.from('freelancer_shifts').select('*').order('shift_date', { ascending: false });
      if (fsData) setShifts(fsData);

      // 8. Investments
      const { data: iData } = await supabase.from('investments').select('*').order('investment_date', { ascending: false });
      if (iData) setInvestments(iData);

      // 9. Cash Transactions & Initial Balance
      const { data: ctData } = await supabase.from('cash_transactions').select('*').order('transaction_date', { ascending: false });
      if (ctData) setCashTransactions(ctData);

      const { data: cibData } = await supabase.from('cash_initial_balance').select('*').order('created_at', { ascending: false });
      if (cibData) setInitialBalances(cibData);

      // 10. Goals & Closed Days
      const { data: mgData } = await supabase.from('monthly_goals').select('*');
      if (mgData) setMonthlyGoals(mgData);

      const { data: cdData } = await supabase.from('closed_days').select('*').order('closed_date');
      if (cdData) setClosedDays(cdData);

      // 11. Pending Issues
      const { data: piData } = await supabase.from('pending_issues').select('*').eq('status', 'open');
      if (piData) setPendingIssues(piData);
    } catch (err) {
      console.error('Error fetching data from Supabase:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const [isCourierPortalRoute, setIsCourierPortalRoute] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const hash = window.location.hash.toLowerCase();
    const search = window.location.search.toLowerCase();
    return hash.includes('motoboy') || search.includes('motoboy');
  });

  useEffect(() => {
    const handleUrlRouting = () => {
      const rawHash = window.location.hash || '';
      const hash = rawHash.toLowerCase();
      const search = window.location.search.toLowerCase();
      if (hash.includes('motoboy') || search.includes('motoboy')) {
        setIsCourierPortalRoute(true);
        setActiveTab('courier_portal');
      } else {
        setIsCourierPortalRoute(false);
        if (hash.includes('ponto') || search.includes('ponto')) {
          setActiveTab('clockin');
        } else if (isEmployeeSuppliesPortalUrl()) {
          setIsEmployeeSuppliesPortal(true);
          setActiveTab('supplies_control');
        } else if (hash.includes('insumos-pagar') || hash.includes('payables')) {
          setActiveTab('payables');
        } else if (hash.includes('controle-insumos')) {
          setActiveTab('supplies_control');
          const match = /compras\/([0-9a-f-]+)/i.exec(rawHash);
          if (match) {
            setSupplyDeepLink({ subTab: 'shopping', itemId: match[1] });
          } else if (hash.includes('compras')) {
            setSupplyDeepLink({ subTab: 'shopping', itemId: null });
          }
        }
      }
    };
    handleUrlRouting();
    window.addEventListener('hashchange', handleUrlRouting);
    return () => window.removeEventListener('hashchange', handleUrlRouting);
  }, []);

  // Verificação contínua de sessão e permissões no backend + sincronia automática do dispositivo
  useEffect(() => {
    if (!currentUser) return;
    let active = true;

    const verify = async () => {
      const res = await authService.verifySession(currentUser);
      if (!active) return;
      if (!res.valid) {
        setCurrentUser(null);
        if (res.error) alert(res.error);
      } else if (res.user) {
        setCurrentUser(res.user);
      }
    };

    verify();
    registerOrSyncCurrentDevice(currentUser.session_token, {
      requestPermission: false,
      userName: currentUser.name
    }).catch(() => {});

    const interval = setInterval(verify, 45000);
    const onFocus = () => verify();
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [currentUser?.session_token]);

  // Proteção rigorosa de rotas: impede que usuários sem acesso financeiro entrem em áreas restritas pela URL
  useEffect(() => {
    if (!currentUser) return;
    const canFinancial = Boolean(currentUser.is_owner || currentUser.can_access_financial);
    const canSupplies = Boolean(currentUser.is_owner || currentUser.permissions?.can_access_supplies);
    if (!canFinancial && activeTab !== 'supplies_control' && activeTab !== 'courier_portal' && activeTab !== 'clockin') {
      if (canSupplies) {
        setActiveTab('supplies_control');
      }
    }
  }, [currentUser, activeTab]);

  // Listener de mensagens do Service Worker (Notificação Push recebida / Clique na notificação)
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data) return;
      if (data.type === 'SUPPLY_PUSH_RECEIVED' && data.payload) {
        const url = String(data.payload.url || '');
        const isPayable = url.includes('insumos-pagar') || url.includes('payables');
        const itemId = data.payload.shopping_item_id || null;
        if (itemId) lastPushToastIdsRef.current.add(itemId);
        setInAppToast({
          title: data.payload.title || (isPayable ? 'Insumos / Pagar' : 'Controle de Insumos'),
          body: data.payload.body || '',
          itemId,
          targetTab: isPayable ? 'payables' : 'supplies_control',
          actionLabel: isPayable ? 'Abrir Insumos / Pagar' : 'Abrir Lista de Compras'
        });
      } else if (data.type === 'NAVIGATE_PAYABLES') {
        setActiveTab('payables');
      } else if (data.type === 'NAVIGATE_SUPPLY') {
        const url = String(data.url || '');
        if (url.includes('insumos-pagar') || url.includes('payables')) {
          setActiveTab('payables');
        } else {
          setActiveTab('supplies_control');
          const match = /compras\/([0-9a-f-]+)/i.exec(url);
          setSupplyDeepLink({ subTab: 'shopping', itemId: match ? match[1] : null });
        }
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    document.title = 'Umami Zen - Gestão Financeira e Operacional';
    if (currentUser || isCourierPortalRoute) {
      fetchAllData();
    } else {
      setIsLoading(false);
    }
  }, [currentUser, isCourierPortalRoute, fetchAllData]);

  // Sincronização em tempo real global entre o painel administrativo e o portal do motoboy
  useEffect(() => {
    const channel = supabase
      .channel('app-global-realtime-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'deliveries' }, () => {
        supabase.from('deliveries').select('*').order('delivery_date', { ascending: false }).then(({ data }) => {
          if (data) setDeliveries(data);
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
        supabase.from('orders').select('*').order('order_date', { ascending: false }).then(({ data }) => {
          if (data) setOrders(data);
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'couriers' }, () => {
        supabase.from('couriers').select('*').order('name').then(({ data }) => {
          if (data) setCouriers(data);
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'neighborhood_rates' }, () => {
        supabase.from('neighborhood_rates').select('*').order('name').then(({ data }) => {
          if (data) setNeighborhoodRates(data);
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'supply_shopping_items' }, () => {
        supabase.from('supply_shopping_items').select('id', { count: 'exact', head: true }).eq('status', 'missing').then(({ count }) => {
          if (typeof count === 'number') setSuppliesAlertCount(count);
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'accounts_payable' }, () => {
        supabase.from('accounts_payable').select('*').order('due_date', { ascending: true }).then(({ data }) => {
          if (data) setPayables(data);
        });
      })
      .subscribe();

    supabase.from('supply_shopping_items').select('id', { count: 'exact', head: true }).eq('status', 'missing').then(({ count }) => {
      if (typeof count === 'number') setSuppliesAlertCount(count);
    });

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    const canFinancial = Boolean(currentUser && (currentUser.is_owner || currentUser.can_access_financial));
    if (!canFinancial || isLoading) return;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const limitDays = Number(settings.payable_alert_days ?? 1);

    const overdue: AccountsPayable[] = [];
    const dueSoon: AccountsPayable[] = [];

    for (const p of payables) {
      if (p.is_paid || p.status === 'paid') continue;
      const due = new Date(p.due_date + 'T00:00:00');
      const diff = Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      if (diff < 0) overdue.push(p);
      else if (diff <= limitDays) dueSoon.push(p);
    }

    if (overdue.length === 0 && dueSoon.length === 0) {
      lastPayableAlertSigRef.current = '';
      setInAppToast((prev) => (prev?.targetTab === 'payables' ? null : prev));
      return;
    }

    const sig = [
      overdue.map((x) => x.id).join(','),
      dueSoon.map((x) => x.id).join(','),
      String(limitDays)
    ].join('|');

    if (lastPayableAlertSigRef.current !== sig) {
      lastPayableAlertSigRef.current = sig;

      const fmtMoney = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`;
      const listBills = [...overdue, ...dueSoon];
      const totalAlert = listBills.reduce((acc, x) => acc + Number(x.amount || 0), 0);
      const title =
        overdue.length > 0 && dueSoon.length > 0
          ? `🚨 ${overdue.length} vencido(s) e ${dueSoon.length} a vencer (${fmtMoney(totalAlert)})`
          : overdue.length > 0
            ? `🚨 ${overdue.length} ${overdue.length === 1 ? 'boleto vencido' : 'boletos vencidos'} — Total ${fmtMoney(totalAlert)}`
            : `📅 ${dueSoon.length} ${dueSoon.length === 1 ? 'boleto a vencer' : 'boletos a vencer'} — Total ${fmtMoney(totalAlert)}`;

      const summaryParts = listBills
        .slice(0, 3)
        .map((b) => `${b.supplier} (${b.description}): ${fmtMoney(Number(b.amount || 0))}`);
      const body =
        summaryParts.join(' | ') +
        (listBills.length > 3 ? ` e +${listBills.length - 3} boleto(s)` : '');

      setInAppToast({
        title,
        body,
        targetTab: 'payables',
        actionLabel: 'Abrir Insumos / Pagar'
      });
    }

    const nowMs = Date.now();
    if (nowMs - lastPayableSyncAtRef.current > 15 * 60 * 1000 && currentUser?.session_token) {
      lastPayableSyncAtRef.current = nowMs;
      supabase.functions
        .invoke('payables-push-dispatcher', {
          body: { action: 'check_payables', session_token: currentUser.session_token }
        })
        .catch(() => {});
    }
  }, [currentUser, isLoading, payables, settings.payable_alert_days]);

  const installGuideModal = (
    <InstallAppGuideModal
      isOpen={showInstallGuide && !isAppInstalled}
      deferredPrompt={deferredInstallPrompt}
      onClearDeferredPrompt={() => setDeferredInstallPrompt(null)}
      onMarkInstalled={() => {
        markAppInstalled();
        setIsAppInstalled(true);
        setShowInstallGuide(false);
      }}
      onDismissForSession={() => {
        dismissInstallGuideForSession();
        setShowInstallGuide(false);
      }}
    />
  );

  // Se rota de motoboy ativa ou aba de motoboy selecionada, exibe o portal do entregador
  if (isCourierPortalRoute || activeTab === 'courier_portal') {
    return (
      <>
        <CourierPortalView
          couriers={couriers}
          deliveries={deliveries}
          orders={orders}
          neighborhoodRates={neighborhoodRates}
          onBackToMain={() => {
            window.location.hash = '';
            setIsCourierPortalRoute(false);
            setActiveTab('couriers');
          }}
          onRefreshData={fetchAllData}
        />
        {installGuideModal}
      </>
    );
  }

  // Se não estiver autenticado, exibe Portal dos Funcionários (/#insumos) ou Login padrão
  if (!currentUser) {
    if (isEmployeeSuppliesPortal) {
      return (
        <>
          <EmployeeSuppliesLoginView
            onLoginSuccess={(user) => {
              setCurrentUser(user);
              setActiveTab('supplies_control');
            }}
          />
          {installGuideModal}
        </>
      );
    }
    return (
      <>
        <LoginView
          onLoginSuccess={(user) => {
            setCurrentUser(user);
            if (!user.is_owner && !user.can_access_financial) {
              setActiveTab('supplies_control');
            }
          }}
        />
        {installGuideModal}
      </>
    );
  }

  const pendingOrdersCount = orders.filter((o) => o.has_pending_issue).length;

  // Contadores de alerta para a barra lateral (vencidas ou vencendo dentro do prazo configurado)
  const todayDate = new Date();
  todayDate.setHours(0, 0, 0, 0);
  const alertDaysLimit = settings.payable_alert_days ?? 1;

  const payablesAlertCount = payables.filter((p) => {
    if (p.is_paid || p.status === 'paid') return false;
    const due = new Date(p.due_date + 'T00:00:00');
    const diffDays = Math.ceil((due.getTime() - todayDate.getTime()) / (1000 * 60 * 60 * 24));
    return diffDays <= alertDaysLimit;
  }).length;

  const fixedCostsAlertCount = (() => {
    const currentMonthCosts = getFixedCostsForSingleMonth(
      fixedCosts,
      fixedCostPayments,
      todayDate.getFullYear(),
      todayDate.getMonth() + 1
    );
    return currentMonthCosts.filter((fc) => {
      if (fc.is_paid) return false;
      const due = new Date(fc.due_date + 'T00:00:00');
      const diffDays = Math.ceil((due.getTime() - todayDate.getTime()) / (1000 * 60 * 60 * 24));
      return diffDays <= alertDaysLimit;
    }).length;
  })();

  // Render isolated Clock-In view for Freelancers (Section 18 & 33)
  if (activeTab === 'clockin') {
    return (
      <ClockInView
        freelancers={freelancers}
        onBackToDashboard={() => setActiveTab('dashboard')}
        onSuccess={fetchAllData}
      />
    );
  }

  return (
    <div className="app-container">
      {/* Sidebar Navigation */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isOpen={isSidebarOpen}
        setIsOpen={setIsSidebarOpen}
        pendingCount={pendingOrdersCount}
        payablesAlertCount={payablesAlertCount}
        fixedCostsAlertCount={fixedCostsAlertCount}
        suppliesAlertCount={suppliesAlertCount}
        currentUser={currentUser}
        onLogout={handleLogout}
      />

      {/* Main Content Area */}
      <div className="main-content">
        {/* Toast Visual de Notificação Push com o App Aberto (sem duplicar) */}
        {inAppToast && (
          <div style={{
            position: 'fixed',
            top: '68px',
            right: '18px',
            zIndex: 1100,
            maxWidth: '380px',
            width: 'calc(100vw - 36px)',
            backgroundColor: '#131B2A',
            border: '1px solid rgba(245, 158, 11, 0.55)',
            boxShadow: '0 20px 40px rgba(0, 0, 0, 0.65)',
            borderRadius: '14px',
            padding: '14px 16px'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                <Bell size={20} color="#FBBF24" style={{ flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <div style={{ fontWeight: 700, color: '#F8FAFC', fontSize: '0.92rem' }}>{inAppToast.title}</div>
                  <div style={{ fontSize: '0.8rem', color: '#CBD5E1', marginTop: '3px', lineHeight: 1.4 }}>{inAppToast.body}</div>
                  <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
                    <button
                      type="button"
                      className="btn btn-gold btn-sm"
                      onClick={() => {
                        if (inAppToast.targetTab === 'payables') {
                          setActiveTab('payables');
                        } else {
                          setActiveTab('supplies_control');
                          setSupplyDeepLink({ subTab: 'shopping', itemId: inAppToast.itemId || null });
                        }
                        setInAppToast(null);
                      }}
                    >
                      {inAppToast.actionLabel || 'Abrir Lista de Compras'}
                    </button>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInAppToast(null)}
                style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer' }}
              >
                <X size={16} />
              </button>
            </div>
          </div>
        )}
        <Header
          activeTab={activeTab}
          onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
          onOpenImport={() => handleOpenImport('import')}
          onOpenClosedDay={() => setIsClosedDayModalOpen(true)}
          onOpenNewCash={() => { setActiveTab('cash'); setIsNewCashModalOpen(true); }}
          onOpenNewPayable={() => { setActiveTab('payables'); setIsNewPayableModalOpen(true); }}
          onOpenNewInvestment={() => { setActiveTab('investments'); setIsNewInvestmentModalOpen(true); }}
          dateRange={activeCategoryRange}
          onDateRangeChange={handleActiveCategoryDateRangeChange}
          selectedMonth={activeCategoryRange ? activeCategoryRange.startDate.getMonth() + 1 : 9}
          selectedYear={activeCategoryRange ? activeCategoryRange.startDate.getFullYear() : 2026}
          currentUser={currentUser}
          onLogout={handleLogout}
          showInstallButton={!isAppInstalled && (Boolean(deferredInstallPrompt) || detectMobileInstallEnvironment().isMobile)}
          onOpenInstallGuide={() => setShowInstallGuide(true)}
        />

        {/* View Switcher */}
        <main style={{ flex: 1 }}>
          {activeTab === 'dashboard' && (currentUser.is_owner || currentUser.can_access_financial) && (
            <DashboardView
              orders={orders}
              deliveries={deliveries}
              payables={payables}
              shifts={shifts}
              investments={investments}
              cashTransactions={cashTransactions}
              initialBalances={initialBalances}
              monthlyGoals={monthlyGoals}
              closedDays={closedDays}
              settings={settings}
              fixedCosts={fixedCosts}
              fixedCostPayments={fixedCostPayments}
              selectedMonth={categoryDateRanges.dashboard.startDate.getMonth() + 1}
              selectedYear={categoryDateRanges.dashboard.startDate.getFullYear()}
              dateRange={categoryDateRanges.dashboard}
              onDateRangeChange={(range) => handleCategoryDateRangeChange('dashboard', range)}
              onNavigate={setActiveTab}
              onOpenImport={() => handleOpenImport('import')}
              onOpenClosedDay={() => setIsClosedDayModalOpen(true)}
              onOpenNewCash={() => { setActiveTab('cash'); setIsNewCashModalOpen(true); }}
              onOpenNewPayable={() => { setActiveTab('payables'); setIsNewPayableModalOpen(true); }}
              onOpenNewInvestment={() => { setActiveTab('investments'); setIsNewInvestmentModalOpen(true); }}
            />
          )}

          {activeTab === 'performance' && (currentUser.is_owner || currentUser.can_access_financial) && (
            <PerformanceView
              orders={orders}
              deliveries={deliveries}
              payables={payables}
              fixedCosts={fixedCosts}
              fixedCostPayments={fixedCostPayments}
              shifts={shifts}
              investments={investments}
              cashTransactions={cashTransactions}
              settings={settings}
              selectedMonth={categoryDateRanges.performance.startDate.getMonth() + 1}
              selectedYear={categoryDateRanges.performance.startDate.getFullYear()}
              dateRange={categoryDateRanges.performance}
              onDateRangeChange={(range) => handleCategoryDateRangeChange('performance', range)}
              onRefresh={fetchAllData}
            />
          )}

          {activeTab === 'orders' && (currentUser.is_owner || currentUser.can_access_financial) && (
            <OrdersView
              orders={orders}
              onRefresh={fetchAllData}
              settings={settings}
              neighborhoodRates={neighborhoodRates}
              couriers={couriers}
              selectedMonth={categoryDateRanges.orders.startDate.getMonth() + 1}
              selectedYear={categoryDateRanges.orders.startDate.getFullYear()}
              dateRange={categoryDateRanges.orders}
              onDateRangeChange={(range) => handleCategoryDateRangeChange('orders', range)}
              onOpenImport={handleOpenImport}
            />
          )}

          {activeTab === 'couriers' && (currentUser.is_owner || currentUser.can_access_financial) && (
            <CouriersView
              couriers={couriers}
              deliveries={deliveries}
              orders={orders}
              neighborhoodRates={neighborhoodRates}
              settings={settings}
              onRefresh={fetchAllData}
              selectedMonth={categoryDateRanges.couriers.startDate.getMonth() + 1}
              selectedYear={categoryDateRanges.couriers.startDate.getFullYear()}
              dateRange={categoryDateRanges.couriers}
              onDateRangeChange={(range) => handleCategoryDateRangeChange('couriers', range)}
            />
          )}

          {activeTab === 'payables' && (currentUser.is_owner || currentUser.can_access_financial) && (
            <PayablesView
              payables={payables}
              settings={settings}
              onRefresh={fetchAllData}
              selectedMonth={categoryDateRanges.payables.startDate.getMonth() + 1}
              selectedYear={categoryDateRanges.payables.startDate.getFullYear()}
              dateRange={categoryDateRanges.payables}
              onDateRangeChange={(range) => handleCategoryDateRangeChange('payables', range)}
              isCreateModalOpen={isNewPayableModalOpen}
              onCloseCreateModal={() => setIsNewPayableModalOpen(false)}
              monthlyGoals={monthlyGoals}
              currentUser={currentUser}
            />
          )}

          {activeTab === 'supplies_control' && (
            <SuppliesControlView
              currentUser={currentUser}
              freelancers={freelancers}
              deepLinkSubTab={supplyDeepLink?.subTab || null}
              deepLinkItemId={supplyDeepLink?.itemId || null}
              onClearDeepLink={() => setSupplyDeepLink(null)}
            />
          )}

          {activeTab === 'fixed_costs' && (currentUser.is_owner || currentUser.can_access_financial) && (
            <FixedCostsView
              fixedCosts={fixedCosts}
              fixedCostPayments={fixedCostPayments}
              onRefresh={fetchAllData}
              selectedMonth={categoryDateRanges.fixed_costs.startDate.getMonth() + 1}
              selectedYear={categoryDateRanges.fixed_costs.startDate.getFullYear()}
              dateRange={categoryDateRanges.fixed_costs}
              onDateRangeChange={(range) => handleCategoryDateRangeChange('fixed_costs', range)}
              isCreateModalOpen={isNewFixedCostModalOpen}
              onCloseCreateModal={() => setIsNewFixedCostModalOpen(false)}
              alertDays={settings.payable_alert_days || 3}
            />
          )}

          {activeTab === 'freelancers' && (currentUser.is_owner || currentUser.can_access_financial) && (
            <FreelancersView
              freelancers={freelancers}
              shifts={shifts}
              settings={settings}
              onRefresh={fetchAllData}
              selectedMonth={categoryDateRanges.freelancers.startDate.getMonth() + 1}
              selectedYear={categoryDateRanges.freelancers.startDate.getFullYear()}
              dateRange={categoryDateRanges.freelancers}
              onDateRangeChange={(range) => handleCategoryDateRangeChange('freelancers', range)}
            />
          )}

          {activeTab === 'investments' && (currentUser.is_owner || currentUser.can_access_financial) && (
            <InvestmentsView
              investments={investments}
              onRefresh={fetchAllData}
              selectedMonth={categoryDateRanges.investments.startDate.getMonth() + 1}
              selectedYear={categoryDateRanges.investments.startDate.getFullYear()}
              dateRange={categoryDateRanges.investments}
              onDateRangeChange={(range) => handleCategoryDateRangeChange('investments', range)}
              isCreateModalOpen={isNewInvestmentModalOpen}
              onCloseCreateModal={() => setIsNewInvestmentModalOpen(false)}
            />
          )}

          {activeTab === 'cash' && (currentUser.is_owner || currentUser.can_access_financial) && (
            <CashView
              transactions={cashTransactions}
              initialBalances={initialBalances}
              onRefresh={fetchAllData}
              selectedMonth={categoryDateRanges.cash.startDate.getMonth() + 1}
              selectedYear={categoryDateRanges.cash.startDate.getFullYear()}
              dateRange={categoryDateRanges.cash}
              onDateRangeChange={(range) => handleCategoryDateRangeChange('cash', range)}
              isCreateModalOpen={isNewCashModalOpen}
              onCloseCreateModal={() => setIsNewCashModalOpen(false)}
            />
          )}

          {activeTab === 'goals' && (currentUser.is_owner || currentUser.can_access_financial) && (
            <GoalsView
              monthlyGoals={monthlyGoals}
              closedDays={closedDays}
              orders={orders}
              onRefresh={fetchAllData}
              selectedMonth={categoryDateRanges.goals.startDate.getMonth() + 1}
              selectedYear={categoryDateRanges.goals.startDate.getFullYear()}
              dateRange={categoryDateRanges.goals}
              onDateRangeChange={(range) => handleCategoryDateRangeChange('goals', range)}
              isClosedDayModalOpen={isClosedDayModalOpen}
              onCloseClosedDayModal={() => setIsClosedDayModalOpen(false)}
            />
          )}

          {activeTab === 'settings' && (currentUser.is_owner || currentUser.can_access_financial) && (
            <SettingsView
              settings={settings}
              neighborhoodRates={neighborhoodRates}
              neighborhoodAliases={neighborhoodAliases}
              onRefresh={fetchAllData}
            />
          )}
        </main>
      </div>

      {/* Global Import Modal */}
      <ImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onSuccess={fetchAllData}
        settings={settings}
        neighborhoodRates={neighborhoodRates}
        neighborhoodAliases={neighborhoodAliases}
        initialTab={importModalTab}
      />
      {installGuideModal}
    </div>
  );
};
export default App;
