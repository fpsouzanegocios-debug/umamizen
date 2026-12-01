import React, { useMemo } from 'react';
import {
  AlertTriangle,
  Flame,
  ShoppingCart,
  CheckCircle2,
  Package,
  Layers,
  Users,
  Smartphone,
  Plus,
  Bell,
  History,
  ArrowRight,
  Clock
} from 'lucide-react';
import {
  SupplyCategory,
  SupplyProduct,
  SupplyShoppingItem,
  SupplyHistoryEntry,
  SupplyTeamNotice
} from '../../types';
import { AuthUser } from '../../lib/auth';
import { formatDateTimeSP, getPriorityMeta, formatSupplyUnit } from './supplyConstants';

export type SupplySubTab =
  | 'overview'
  | 'products'
  | 'shopping'
  | 'categories'
  | 'employees'
  | 'notifications'
  | 'notices'
  | 'history';

interface Props {
  currentUser: AuthUser;
  categories: SupplyCategory[];
  products: SupplyProduct[];
  shoppingItems: SupplyShoppingItem[];
  history: SupplyHistoryEntry[];
  notices: SupplyTeamNotice[];
  activeUsersCount: number;
  activeDevicesCount: number;
  onNavigateSubTab: (tab: SupplySubTab) => void;
  onQuickCreateProduct: () => void;
  onQuickCreateCategory: () => void;
}

export const SupplyOverviewSection: React.FC<Props> = ({
  currentUser,
  categories,
  products,
  shoppingItems,
  history,
  notices,
  activeUsersCount,
  activeDevicesCount,
  onNavigateSubTab,
  onQuickCreateProduct,
  onQuickCreateCategory
}) => {
  const perms = currentUser.permissions;
  const isAdmin = currentUser.is_owner || perms.can_access_settings;

  const stats = useMemo(() => {
    const missing = shoppingItems.filter((i) => i.status === 'missing');
    const urgent = missing.filter((i) => i.priority === 'urgent');
    const purchasedAwaitingArrival = shoppingItems.filter((i) => i.status === 'purchased');

    const todaySP = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
    const purchasedToday = shoppingItems.filter((i) => {
      if (!i.purchased_at) return false;
      const dSP = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(i.purchased_at));
      return dSP === todaySP;
    });

    const activeProducts = products.filter((p) => p.is_active);
    const activeCategories = categories.filter((c) => !c.is_hidden);

    // Top produtos que mais faltaram no mês atual
    const monthPrefix = todaySP.slice(0, 7); // YYYY-MM
    const freqMap = new Map<string, { name: string; count: number; lastDate: string }>();
    for (const h of history) {
      if (h.action_type !== 'item_missing' || !h.product_name) continue;
      const dSP = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(h.created_at));
      if (!dSP.startsWith(monthPrefix)) continue;
      const key = h.product_id || h.product_name;
      const cur = freqMap.get(key) || { name: h.product_name, count: 0, lastDate: h.created_at };
      cur.count += 1;
      if (h.created_at > cur.lastDate) cur.lastDate = h.created_at;
      freqMap.set(key, cur);
    }
    const topMissing = Array.from(freqMap.values()).sort((a, b) => b.count - a.count).slice(0, 5);

    return {
      missingCount: missing.length,
      urgentCount: urgent.length,
      pendingPurchasesCount: missing.length + purchasedAwaitingArrival.length,
      purchasedTodayCount: purchasedToday.length,
      productsCount: activeProducts.length,
      categoriesCount: activeCategories.length,
      topMissing
    };
  }, [shoppingItems, products, categories, history]);

  const prodMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const missingItems = useMemo(
    () => shoppingItems.filter((i) => i.status === 'missing').slice(0, 6),
    [shoppingItems]
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* KPIs Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '12px' }}>
        <div
          className="kpi-card"
          style={{ cursor: perms.can_view_shopping_list ? 'pointer' : 'default', borderColor: stats.missingCount > 0 ? 'rgba(244, 63, 94, 0.35)' : undefined }}
          onClick={() => perms.can_view_shopping_list && onNavigateSubTab('shopping')}
        >
          <div className="kpi-title">
            <span>Faltando Agora</span>
            <AlertTriangle size={16} color="#FB7185" />
          </div>
          <div className="kpi-value" style={{ color: stats.missingCount > 0 ? '#FB7185' : '#34D399' }}>
            {stats.missingCount}
          </div>
          <div className="kpi-subtitle">Itens na lista compartilhada</div>
        </div>

        <div
          className="kpi-card"
          style={{ cursor: perms.can_view_shopping_list ? 'pointer' : 'default', borderColor: stats.urgentCount > 0 ? 'rgba(239, 68, 68, 0.45)' : undefined }}
          onClick={() => perms.can_view_shopping_list && onNavigateSubTab('shopping')}
        >
          <div className="kpi-title">
            <span>Itens Urgentes</span>
            <Flame size={16} color="#EF4444" />
          </div>
          <div className="kpi-value" style={{ color: stats.urgentCount > 0 ? '#EF4444' : '#F8FAFC' }}>
            {stats.urgentCount}
          </div>
          <div className="kpi-subtitle">Prioridade máxima</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-title">
            <span>Compras Pendentes</span>
            <ShoppingCart size={16} color="#FBBF24" />
          </div>
          <div className="kpi-value" style={{ color: '#FBBF24' }}>
            {stats.pendingPurchasesCount}
          </div>
          <div className="kpi-subtitle">Faltando + aguardando chegada</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-title">
            <span>Confirmadas Hoje</span>
            <CheckCircle2 size={16} color="#10B981" />
          </div>
          <div className="kpi-value" style={{ color: '#10B981' }}>
            {stats.purchasedTodayCount}
          </div>
          <div className="kpi-subtitle">Compras finalizadas hoje</div>
        </div>

        <div
          className="kpi-card"
          style={{ cursor: perms.can_view_products ? 'pointer' : 'default' }}
          onClick={() => perms.can_view_products && onNavigateSubTab('products')}
        >
          <div className="kpi-title">
            <span>Produtos Ativos</span>
            <Package size={16} color="#38BDF8" />
          </div>
          <div className="kpi-value">{stats.productsCount}</div>
          <div className="kpi-subtitle">No catálogo de insumos</div>
        </div>

        <div
          className="kpi-card"
          style={{ cursor: perms.can_manage_categories ? 'pointer' : 'default' }}
          onClick={() => perms.can_manage_categories && onNavigateSubTab('categories')}
        >
          <div className="kpi-title">
            <span>Categorias</span>
            <Layers size={16} color="#A855F7" />
          </div>
          <div className="kpi-value">{stats.categoriesCount}</div>
          <div className="kpi-subtitle">Setores organizados</div>
        </div>

        <div
          className="kpi-card"
          style={{ cursor: isAdmin ? 'pointer' : 'default' }}
          onClick={() => isAdmin && onNavigateSubTab('employees')}
        >
          <div className="kpi-title">
            <span>Funcionários c/ Acesso</span>
            <Users size={16} color="#38BDF8" />
          </div>
          <div className="kpi-value">{activeUsersCount}</div>
          <div className="kpi-subtitle">Contas ativas no módulo</div>
        </div>

        <div
          className="kpi-card"
          style={{ cursor: isAdmin ? 'pointer' : 'default' }}
          onClick={() => isAdmin && onNavigateSubTab('notifications')}
        >
          <div className="kpi-title">
            <span>Aparelhos c/ Push</span>
            <Smartphone size={16} color="#10B981" />
          </div>
          <div className="kpi-value" style={{ color: activeDevicesCount > 0 ? '#10B981' : '#94A3B8' }}>
            {activeDevicesCount}
          </div>
          <div className="kpi-subtitle">Recebendo notificações</div>
        </div>
      </div>

      {/* Atalhos Rápidos Mobile-First */}
      <div className="card">
        <div className="card-title">
          <span>Atalhos Rápidos</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '10px' }}>
          {(currentUser.is_owner || perms.can_report_missing) && (
            <button
              type="button"
              className="btn btn-primary"
              style={{ padding: '14px 16px', justifyContent: 'space-between' }}
              onClick={() => onNavigateSubTab('products')}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertTriangle size={18} />
                Registrar Item Faltante
              </span>
              <ArrowRight size={16} />
            </button>
          )}

          {(currentUser.is_owner || perms.can_create_products) && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '14px 16px', justifyContent: 'space-between' }}
              onClick={onQuickCreateProduct}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Plus size={18} color="#38BDF8" />
                Cadastrar Produto
              </span>
              <ArrowRight size={16} />
            </button>
          )}

          {(currentUser.is_owner || perms.can_manage_categories) && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '14px 16px', justifyContent: 'space-between' }}
              onClick={onQuickCreateCategory}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Layers size={18} color="#A855F7" />
                Criar Categoria
              </span>
              <ArrowRight size={16} />
            </button>
          )}

          {(currentUser.is_owner || perms.can_view_shopping_list) && (
            <button
              type="button"
              className="btn btn-gold"
              style={{ padding: '14px 16px', justifyContent: 'space-between' }}
              onClick={() => onNavigateSubTab('shopping')}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ShoppingCart size={18} />
                {perms.can_mark_purchased ? 'Ver / Confirmar Compras' : 'Ver Lista de Compras'}
              </span>
              <ArrowRight size={16} />
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '14px 16px', justifyContent: 'space-between' }}
              onClick={() => onNavigateSubTab('employees')}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Users size={18} color="#34D399" />
                Gerenciar Funcionários
              </span>
              <ArrowRight size={16} />
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '14px 16px', justifyContent: 'space-between' }}
              onClick={() => onNavigateSubTab('notifications')}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Bell size={18} color="#FBBF24" />
                Configurar Notificações
              </span>
              <ArrowRight size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Coluna dupla: Itens Faltando Agora + Mais Faltaram no Mês / Últimas Atividades */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px' }}>
        <div className="card">
          <div className="card-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ShoppingCart size={18} color="#FB7185" />
              Pendências de Compra Atuais
            </span>
            {perms.can_view_shopping_list && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigateSubTab('shopping')}>
                Ver Todos
              </button>
            )}
          </div>
          {missingItems.length === 0 ? (
            <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
              ✅ Todos os insumos estão abastecidos no momento.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {missingItems.map((item) => {
                const prod = prodMap.get(item.product_id);
                const pm = getPriorityMeta(item.priority);
                return (
                  <div
                    key={item.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      padding: '10px 12px',
                      backgroundColor: 'var(--bg-input)',
                      borderRadius: '10px',
                      border: `1px solid ${pm.border}`
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, color: '#F8FAFC', fontSize: '0.92rem' }}>
                        {prod?.name || 'Produto'}
                      </div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                        {item.quantity} {formatSupplyUnit(Number(item.quantity), item.unit)} • Por {item.reported_by_name}
                      </div>
                    </div>
                    <span className="badge" style={{ backgroundColor: pm.bg, color: pm.color, border: `1px solid ${pm.border}` }}>
                      {pm.shortLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Flame size={18} color="#F59E0B" />
              Produtos que Mais Faltaram no Mês
            </span>
          </div>
          {stats.topMissing.length === 0 ? (
            <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
              Nenhuma ocorrência registrada neste mês ainda.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {stats.topMissing.map((entry, idx) => (
                <div
                  key={entry.name}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    backgroundColor: 'var(--bg-input)'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{ fontWeight: 800, color: '#F59E0B', fontSize: '0.85rem' }}>#{idx + 1}</span>
                    <span style={{ fontWeight: 600, color: '#F8FAFC' }}>{entry.name}</span>
                  </div>
                  <span className="badge badge-warning">{entry.count}x faltou</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Últimas Atividades */}
      <div className="card">
        <div className="card-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Clock size={18} color="#38BDF8" />
            Últimas Atividades e Avisos da Equipe
          </span>
          {(currentUser.is_owner || perms.can_view_history) && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigateSubTab('history')}>
              <History size={14} /> Histórico Completo
            </button>
          )}
        </div>
        {notices.length === 0 ? (
          <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
            Sem atividades recentes.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {notices.slice(0, 6).map((n) => (
              <div
                key={n.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(255,255,255,0.025)',
                  border: '1px solid var(--border-color)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '12px',
                  flexWrap: 'wrap'
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#F8FAFC' }}>{n.title}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px' }}>{n.message}</div>
                </div>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                  {formatDateTimeSP(n.created_at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
