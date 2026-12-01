import React, { useMemo, useState } from 'react';
import { MessageSquare, Share2, CheckCircle2, AlertTriangle, RefreshCw } from 'lucide-react';
import { SupplyCategory, SupplyProduct, SupplyShoppingItem, SupplyTeamNotice } from '../../types';
import { buildWhatsAppShoppingMessage, formatDateTimeSP, getPriorityMeta } from './supplyConstants';

interface Props {
  notices: SupplyTeamNotice[];
  shoppingItems: SupplyShoppingItem[];
  products: SupplyProduct[];
  categories: SupplyCategory[];
  onOpenShoppingItem?: (itemId: string) => void;
}

export const SupplyNoticesSection: React.FC<Props> = ({
  notices,
  shoppingItems,
  products,
  categories,
  onOpenShoppingItem
}) => {
  const [filter, setFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [copiedMsg, setCopiedMsg] = useState(false);

  const prodMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const missingForWhatsApp = useMemo(() => {
    return shoppingItems
      .filter((i) => i.status === 'missing')
      .map((i) => {
        const p = prodMap.get(i.product_id);
        const c = p?.category_id ? catMap.get(p.category_id) : undefined;
        return {
          productName: p?.name || 'Produto',
          categoryName: c?.name || 'Outros',
          quantity: i.quantity,
          unit: i.unit,
          priority: i.priority,
          notes: i.notes,
          reportedByName: i.reported_by_name
        };
      });
  }, [shoppingItems, prodMap, catMap]);

  const filteredNotices = useMemo(() => {
    return notices.filter((n) => {
      if (filter === 'open') return !n.is_resolved;
      if (filter === 'resolved') return n.is_resolved;
      return true;
    });
  }, [notices, filter]);

  const handleShareWhatsApp = () => {
    const text = buildWhatsAppShoppingMessage(missingForWhatsApp);
    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleCopyList = async () => {
    const text = buildWhatsAppShoppingMessage(missingForWhatsApp);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsg(true);
      setTimeout(() => setCopiedMsg(false), 2500);
    } catch {
      handleShareWhatsApp();
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h3 style={{ fontSize: '1.1rem', color: '#F8FAFC', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <MessageSquare size={20} color="#FBBF24" />
            Mural — Avisos da Equipe (Tempo Real)
          </h3>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
            Todo item marcado como faltando ou comprado aparece automaticamente aqui para toda a equipe.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-success" onClick={handleShareWhatsApp}>
            <Share2 size={16} />
            <span>Compartilhar no grupo do WhatsApp ({missingForWhatsApp.length})</span>
          </button>
          <button type="button" className="btn btn-secondary" onClick={handleCopyList}>
            {copiedMsg ? '✓ Mensagem Copiada!' : 'Copiar Texto'}
          </button>
        </div>
      </div>

      {/* Filter Pills */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn btn-sm ${filter === 'all' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setFilter('all')}
        >
          Todos ({notices.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${filter === 'open' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setFilter('open')}
        >
          Em Aberto ({notices.filter((n) => !n.is_resolved).length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${filter === 'resolved' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setFilter('resolved')}
        >
          Resolvidos ({notices.filter((n) => n.is_resolved).length})
        </button>
      </div>

      {/* Notices Feed */}
      {filteredNotices.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
          Nenhum aviso encontrado neste filtro.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {filteredNotices.map((n) => {
            const pm = getPriorityMeta(n.priority);
            const isDone = n.notice_type === 'purchased' || n.notice_type === 'received' || n.is_resolved;
            return (
              <div
                key={n.id}
                className="card"
                style={{
                  padding: '16px',
                  borderLeft: `4px solid ${isDone ? '#10B981' : pm.color}`,
                  opacity: n.is_resolved && n.notice_type === 'missing' ? 0.72 : 1
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: '220px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}>
                      {n.notice_type === 'purchased' || n.notice_type === 'received' ? (
                        <CheckCircle2 size={18} color="#10B981" />
                      ) : n.notice_type === 'updated' ? (
                        <RefreshCw size={18} color="#FBBF24" />
                      ) : (
                        <AlertTriangle size={18} color={pm.color} />
                      )}
                      <span style={{ fontWeight: 700, fontSize: '1rem', color: '#F8FAFC' }}>{n.title}</span>
                      {n.is_resolved ? (
                        <span className="badge badge-success">Concluído</span>
                      ) : (
                        <span className="badge" style={{ backgroundColor: pm.bg, color: pm.color, border: `1px solid ${pm.border}` }}>
                          Prioridade: {pm.shortLabel}
                        </span>
                      )}
                    </div>
                    <p style={{ fontSize: '0.88rem', color: '#E2E8F0', lineHeight: 1.5 }}>{n.message}</p>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '6px' }}>
                      Por <strong style={{ color: 'var(--text-secondary)' }}>{n.author_name}</strong> • {formatDateTimeSP(n.created_at)}
                    </div>
                  </div>

                  {n.shopping_item_id && onOpenShoppingItem && !n.is_resolved && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onOpenShoppingItem(n.shopping_item_id!)}
                    >
                      Ver na Lista
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
