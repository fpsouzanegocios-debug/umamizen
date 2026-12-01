import React, { useMemo, useState } from 'react';
import {
  ShoppingCart,
  CheckCircle2,
  PackageCheck,
  Edit3,
  Trash2,
  RotateCcw,
  Share2,
  X,
  CheckSquare,
  Square
} from 'lucide-react';
import {
  SupplyCategory,
  SupplyProduct,
  SupplyShoppingItem,
  SupplyPriority
} from '../../types';
import { AuthUser } from '../../lib/auth';
import { supabase } from '../../lib/supabase';
import {
  SUPPLY_PRIORITIES,
  getPriorityMeta,
  formatSupplyUnit,
  formatDateTimeSP,
  buildWhatsAppShoppingMessage
} from './supplyConstants';

interface Props {
  currentUser: AuthUser;
  categories: SupplyCategory[];
  products: SupplyProduct[];
  shoppingItems: SupplyShoppingItem[];
  highlightedItemId?: string | null;
  onRefresh: () => void;
}

export const SupplyShoppingSection: React.FC<Props> = ({
  currentUser,
  categories,
  products,
  shoppingItems,
  highlightedItemId,
  onRefresh
}) => {
  const perms = currentUser.permissions;
  const isOwner = currentUser.is_owner;
  const isAdmin = isOwner || perms.can_access_settings;
  const canMarkPurchased = isOwner || perms.can_mark_purchased;
  const canConfirmReceived = isOwner || perms.can_confirm_received;
  const canEditQty = isOwner || perms.can_edit_quantity;
  const canEditPrio = isOwner || perms.can_edit_priority;
  const canAddNotes = isOwner || perms.can_add_notes;

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editingItem, setEditingItem] = useState<SupplyShoppingItem | null>(null);
  const [editQty, setEditQty] = useState<number>(1);
  const [editPrio, setEditPrio] = useState<SupplyPriority>('today');
  const [editNotes, setEditNotes] = useState<string>('');
  const [isBusy, setIsBusy] = useState(false);

  const prodMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const missingItems = useMemo(() => shoppingItems.filter((i) => i.status === 'missing'), [shoppingItems]);
  const purchasedItems = useMemo(() => shoppingItems.filter((i) => i.status === 'purchased'), [shoppingItems]);

  const groups = useMemo(() => ([
    { key: 'urgent', title: 'Urgentes', color: '#FB7185', items: missingItems.filter((i) => i.priority === 'urgent') },
    { key: 'today', title: 'Comprar hoje', color: '#FBBF24', items: missingItems.filter((i) => i.priority === 'today') },
    { key: 'later', title: 'Pode aguardar', color: '#38BDF8', items: missingItems.filter((i) => i.priority === 'later') }
  ]), [missingItems]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleMarkPurchased = async (ids: string[]) => {
    if (!canMarkPurchased || ids.length === 0) return;
    setIsBusy(true);
    try {
      const { error } = await supabase.rpc('supply_mark_purchased', {
        p_session_token: currentUser.session_token,
        p_item_ids: ids
      });
      if (error) throw error;
      setSelectedIds(new Set());
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao confirmar compra.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirmReceived = async (ids: string[]) => {
    if (!canConfirmReceived || ids.length === 0) return;
    setIsBusy(true);
    try {
      const { error } = await supabase.rpc('supply_confirm_received', {
        p_session_token: currentUser.session_token,
        p_item_ids: ids
      });
      if (error) throw error;
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao confirmar recebimento.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleReopenOrRemove = async (item: SupplyShoppingItem, mode: 'reopen' | 'remove') => {
    const prodName = prodMap.get(item.product_id)?.name || 'este item';
    const msg = mode === 'reopen'
      ? `Deseja reabrir "${prodName}" como faltando?`
      : `Deseja remover o registro incorreto de "${prodName}"? (A ação ficará no histórico)`;
    if (!confirm(msg)) return;
    setIsBusy(true);
    try {
      const { error } = await supabase.rpc('supply_reopen_or_remove_item', {
        p_session_token: currentUser.session_token,
        p_item_id: item.id,
        p_mode: mode
      });
      if (error) throw error;
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao processar solicitação.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setIsBusy(true);
    try {
      const { error } = await supabase.rpc('supply_update_shopping_item', {
        p_session_token: currentUser.session_token,
        p_item_id: editingItem.id,
        p_quantity: editQty,
        p_priority: editPrio,
        p_notes: editNotes.trim() || null
      });
      if (error) throw error;
      setEditingItem(null);
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao salvar alteração.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleShareWhatsApp = () => {
    const payload = missingItems.map((i) => {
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
    const text = buildWhatsAppShoppingMessage(payload);
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* Action Header */}
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h3 style={{ fontSize: '1.1rem', color: '#F8FAFC', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShoppingCart size={20} color="#FBBF24" />
            Lista de Compras Compartilhada ({missingItems.length} pendentes)
          </h3>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
            Atualizada em tempo real. Ao marcar como comprado, os lembretes desse item são cancelados imediatamente.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-success" onClick={handleShareWhatsApp}>
            <Share2 size={16} />
            <span>Compartilhar no grupo do WhatsApp</span>
          </button>

          {canMarkPurchased && missingItems.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                if (selectedIds.size === missingItems.length) setSelectedIds(new Set());
                else setSelectedIds(new Set(missingItems.map((i) => i.id)));
              }}
            >
              {selectedIds.size === missingItems.length ? 'Desmarcar Todos' : 'Selecionar Todos'}
            </button>
          )}
        </div>
      </div>

      {/* Batch Action Bar */}
      {canMarkPurchased && selectedIds.size > 0 && (
        <div style={{
          backgroundColor: 'rgba(16, 185, 129, 0.14)',
          border: '1px solid rgba(16, 185, 129, 0.45)',
          borderRadius: '12px',
          padding: '12px 16px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px'
        }}>
          <strong style={{ color: '#34D399' }}>
            {selectedIds.size} {selectedIds.size === 1 ? 'item selecionado' : 'itens selecionados'}
          </strong>
          <button
            type="button"
            className="btn btn-success"
            disabled={isBusy}
            onClick={() => handleMarkPurchased(Array.from(selectedIds))}
          >
            <CheckCircle2 size={18} />
            <span>Confirmar {selectedIds.size} Compra(s) Selecionada(s)</span>
          </button>
        </div>
      )}

      {/* Priority Groups */}
      {missingItems.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-secondary)' }}>
          ✅ Nenhum produto pendente de compra no momento.
        </div>
      ) : (
        groups.map((grp) => {
          if (grp.items.length === 0) return null;
          return (
            <div key={grp.key} className="card" style={{ borderTop: `3px solid ${grp.color}` }}>
              <div className="card-title">
                <span style={{ color: grp.color, display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>{grp.title}</span>
                  <span className="badge" style={{ backgroundColor: `${grp.color}22`, color: grp.color }}>
                    {grp.items.length}
                  </span>
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {grp.items.map((item) => {
                  const prod = prodMap.get(item.product_id);
                  const cat = prod?.category_id ? catMap.get(prod.category_id) : undefined;
                  const pm = getPriorityMeta(item.priority);
                  const isSelected = selectedIds.has(item.id);
                  const isHighlighted = highlightedItemId === item.id;

                  return (
                    <div
                      key={item.id}
                      id={`shopping-item-${item.id}`}
                      style={{
                        padding: '14px',
                        borderRadius: '10px',
                        backgroundColor: isHighlighted ? 'rgba(56, 189, 248, 0.14)' : isSelected ? 'rgba(16, 185, 129, 0.08)' : 'var(--bg-input)',
                        border: isHighlighted ? '2px solid #38BDF8' : `1px solid ${isSelected ? 'rgba(16, 185, 129, 0.45)' : 'var(--border-color)'}`,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '12px',
                        flexWrap: 'wrap'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', flex: '1 1 260px' }}>
                        {canMarkPurchased && (
                          <button
                            type="button"
                            onClick={() => toggleSelect(item.id)}
                            style={{ background: 'none', border: 'none', color: isSelected ? '#10B981' : '#64748B', cursor: 'pointer', paddingTop: '2px' }}
                            title="Selecionar para compra em lote"
                          >
                            {isSelected ? <CheckSquare size={22} /> : <Square size={22} />}
                          </button>
                        )}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: '1.05rem', color: '#F8FAFC' }}>{prod?.name || 'Produto'}</strong>
                            <span className="badge badge-neutral">{cat?.name || 'Outros'}</span>
                            <span className="badge" style={{ backgroundColor: pm.bg, color: pm.color, border: `1px solid ${pm.border}` }}>
                              {pm.shortLabel}
                            </span>
                          </div>
                          <div style={{ fontSize: '0.88rem', color: '#E2E8F0', marginTop: '4px' }}>
                            Quantidade: <strong style={{ color: '#FBBF24' }}>{item.quantity} {formatSupplyUnit(Number(item.quantity), item.unit)}</strong>
                            {item.reminder_count > 0 && (
                              <span style={{ marginLeft: '10px', fontSize: '0.75rem', color: '#94A3B8' }}>
                                ({item.reminder_count} lembrete{item.reminder_count > 1 ? 's' : ''} enviado{item.reminder_count > 1 ? 's' : ''})
                              </span>
                            )}
                          </div>
                          {item.notes && (
                            <div style={{ fontSize: '0.8rem', color: '#CBD5E1', marginTop: '4px', fontStyle: 'italic' }}>
                              "{item.notes}"
                            </div>
                          )}
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                            Informado por <strong style={{ color: '#94A3B8' }}>{item.reported_by_name}</strong> em {formatDateTimeSP(item.reported_at)}
                            {item.updated_by_name && ` • Atualizado por ${item.updated_by_name}`}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                        {canMarkPurchased && (
                          <button
                            type="button"
                            className="btn btn-success"
                            disabled={isBusy}
                            onClick={() => handleMarkPurchased([item.id])}
                          >
                            <CheckCircle2 size={16} />
                            <span>Marcar Comprado</span>
                          </button>
                        )}

                        {(canEditQty || canEditPrio || canAddNotes || isAdmin) && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            title="Editar quantidade, prioridade ou observação"
                            onClick={() => {
                              setEditingItem(item);
                              setEditQty(Number(item.quantity) || 1);
                              setEditPrio(item.priority);
                              setEditNotes(item.notes || '');
                            }}
                          >
                            <Edit3 size={15} />
                          </button>
                        )}

                        {(isAdmin || canMarkPurchased) && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            title="Remover registro incorreto"
                            onClick={() => handleReopenOrRemove(item, 'remove')}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })
      )}

      {/* Comprados — Aguardando Recebimento ("Produto chegou") */}
      <div className="card" style={{ borderTop: '3px solid #10B981' }}>
        <div className="card-title">
          <span style={{ color: '#34D399', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <PackageCheck size={18} />
            <span>Comprados — Aguardando Chegada ({purchasedItems.length})</span>
          </span>
        </div>

        {purchasedItems.length === 0 ? (
          <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
            Nenhum produto aguardando entrega.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {purchasedItems.map((item) => {
              const prod = prodMap.get(item.product_id);
              const cat = prod?.category_id ? catMap.get(prod.category_id) : undefined;
              return (
                <div
                  key={item.id}
                  style={{
                    padding: '14px',
                    borderRadius: '10px',
                    backgroundColor: 'rgba(16, 185, 129, 0.06)',
                    border: '1px solid rgba(16, 185, 129, 0.25)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    flexWrap: 'wrap'
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '1rem', color: '#F8FAFC' }}>{prod?.name || 'Produto'}</strong>
                      <span className="badge badge-neutral">{cat?.name || 'Outros'}</span>
                      <span className="badge badge-success">Comprado</span>
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                      {item.quantity} {formatSupplyUnit(Number(item.quantity), item.unit)} • Comprado por{' '}
                      <strong style={{ color: '#34D399' }}>{item.purchased_by_name}</strong> em {formatDateTimeSP(item.purchased_at)}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {canConfirmReceived && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={isBusy}
                        onClick={() => handleConfirmReceived([item.id])}
                      >
                        <PackageCheck size={16} />
                        <span>Produto chegou</span>
                      </button>
                    )}

                    {(isAdmin || canMarkPurchased) && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        title="Reabrir como faltando"
                        onClick={() => handleReopenOrRemove(item, 'reopen')}
                      >
                        <RotateCcw size={15} /> Reabrir
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Edit Item Modal */}
      {editingItem && (
        <div className="modal-overlay" onClick={() => setEditingItem(null)}>
          <div className="modal-content" style={{ maxWidth: '440px' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ fontSize: '1.15rem', color: '#F8FAFC' }}>
                Editar Item: {prodMap.get(editingItem.product_id)?.name}
              </h3>
              <button type="button" onClick={() => setEditingItem(null)} style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label className="form-label">Quantidade ({editingItem.unit})</label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  className="input"
                  value={editQty}
                  disabled={!canEditQty && !isAdmin}
                  onChange={(e) => setEditQty(parseFloat(e.target.value) || 1)}
                />
              </div>
              <div>
                <label className="form-label">Prioridade</label>
                <select
                  className="select"
                  value={editPrio}
                  disabled={!canEditPrio && !isAdmin}
                  onChange={(e) => setEditPrio(e.target.value as SupplyPriority)}
                >
                  {SUPPLY_PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </select>
              </div>
              <div>
                <label className="form-label">Observação</label>
                <input
                  type="text"
                  className="input"
                  value={editNotes}
                  disabled={!canAddNotes && !isAdmin}
                  onChange={(e) => setEditNotes(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setEditingItem(null)}>Cancelar</button>
                <button type="submit" className="btn btn-primary" disabled={isBusy}>Salvar</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
