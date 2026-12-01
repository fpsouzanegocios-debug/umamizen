import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  AlertTriangle,
  Edit3,
  Check,
  X,
  RefreshCw,
  Power,
  PackageCheck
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
  SUPPLY_UNITS,
  SUPPLY_PRIORITIES,
  renderCategoryIcon,
  getPriorityMeta,
  formatSupplyUnit,
  normalizeSupplyName,
  formatTimeSP
} from './supplyConstants';

interface Props {
  currentUser: AuthUser;
  categories: SupplyCategory[];
  products: SupplyProduct[];
  shoppingItems: SupplyShoppingItem[];
  onRefresh: () => void;
  externalOpenCreateSignal?: number;
  onNavigateShopping?: (itemId?: string) => void;
}

export const SupplyProductsSection: React.FC<Props> = ({
  currentUser,
  categories,
  products,
  shoppingItems,
  onRefresh,
  externalOpenCreateSignal = 0,
  onNavigateShopping
}) => {
  const perms = currentUser.permissions;
  const isOwner = currentUser.is_owner;
  const canCreate = isOwner || perms.can_create_products;
  const canEdit = isOwner || perms.can_edit_products;
  const canReport = isOwner || perms.can_report_missing;
  const canEditQty = isOwner || perms.can_edit_quantity;
  const canEditPrio = isOwner || perms.can_edit_priority;
  const canAddNotes = isOwner || perms.can_add_notes;
  const canConfirmReceived = isOwner || perms.can_confirm_received;

  const [search, setSearch] = useState('');
  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [showInactive, setShowInactive] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{ text: string; itemId?: string } | null>(null);

  // Modal: Registrar produto faltante
  const [reportingProduct, setReportingProduct] = useState<SupplyProduct | null>(null);
  const [reportQty, setReportQty] = useState<number>(1);
  const [reportPrio, setReportPrio] = useState<SupplyPriority>('today');
  const [reportNotes, setReportNotes] = useState<string>('');
  const [reportAddMode, setReportAddMode] = useState<boolean>(true);
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);

  // Modal: Cadastrar / Editar Produto
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<SupplyProduct | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodCatId, setProdCatId] = useState<string>('');
  const [prodUnit, setProdUnit] = useState<string>('Pacote');
  const [prodSuggestedQty, setProdSuggestedQty] = useState<number>(1);
  const [prodDefaultPrio, setProdDefaultPrio] = useState<SupplyPriority>('today');
  const [prodBrand, setProdBrand] = useState('');
  const [prodNotes, setProdNotes] = useState('');
  const [prodIcon, setProdIcon] = useState('');
  const [addImmediatelyOnCreate, setAddImmediatelyOnCreate] = useState(false);
  const [duplicateCandidate, setDuplicateCandidate] = useState<SupplyProduct | null>(null);
  const [isSavingProduct, setIsSavingProduct] = useState(false);

  React.useEffect(() => {
    if (externalOpenCreateSignal > 0 && canCreate) {
      openCreateModal();
    }
  }, [externalOpenCreateSignal]);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const activeMissingByProduct = useMemo(() => {
    const m = new Map<string, SupplyShoppingItem>();
    for (const i of shoppingItems) {
      if (i.status === 'missing' || i.status === 'purchased') {
        m.set(i.product_id, i);
      }
    }
    return m;
  }, [shoppingItems]);

  const visibleCategories = useMemo(
    () => categories.filter((c) => !c.is_hidden).sort((a, b) => a.sort_order - b.sort_order),
    [categories]
  );

  const missingProductsList = useMemo(
    () => products.filter((p) => p.is_active && p.current_status === 'missing'),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const normQ = normalizeSupplyName(search);
    return products
      .filter((p) => {
        if (!showInactive && !p.is_active) return false;
        if (selectedCat === 'missing_only') {
          if (p.current_status !== 'missing') return false;
        } else if (selectedCat !== 'all') {
          if (p.category_id !== selectedCat) return false;
        }
        if (normQ) {
          const matchName = normalizeSupplyName(p.name).includes(normQ);
          const matchBrand = normalizeSupplyName(p.supplier_or_brand || '').includes(normQ);
          const catName = normalizeSupplyName(catMap.get(p.category_id || '')?.name || '');
          if (!matchName && !matchBrand && !catName.includes(normQ)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Itens disponíveis e ativos em ordem alfabética, faltantes no topo ou destacados
        return a.name.localeCompare(b.name, 'pt-BR');
      });
  }, [products, showInactive, selectedCat, search, catMap]);

  const openReportModal = (p: SupplyProduct) => {
    if (!canReport) {
      alert('Você não possui permissão para registrar itens faltantes.');
      return;
    }
    const existing = activeMissingByProduct.get(p.id);
    setReportingProduct(p);
    setReportQty(Math.max(1, Number(p.suggested_quantity) || 1));
    setReportPrio(existing?.status === 'missing' ? existing.priority : (p.default_priority || 'today'));
    setReportNotes('');
    setReportAddMode(existing?.status === 'missing');
  };

  const handleConfirmReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportingProduct) return;
    setIsSubmittingReport(true);
    try {
      const existing = activeMissingByProduct.get(reportingProduct.id);
      const isAlreadyMissing = existing?.status === 'missing';

      const { data, error } = await supabase.rpc('supply_report_missing', {
        p_session_token: currentUser.session_token,
        p_product_id: reportingProduct.id,
        p_quantity: reportQty,
        p_priority: reportPrio,
        p_notes: reportNotes.trim() || null,
        p_add_to_existing: isAlreadyMissing ? reportAddMode : false
      });
      if (error) throw error;

      const prodName = reportingProduct.name;
      const itemId = data?.shopping_item_id;
      setReportingProduct(null);
      setFeedbackBanner({
        text: isAlreadyMissing
          ? `${prodName} já estava faltando — registro atualizado sem duplicidade.`
          : `${prodName} adicionado à lista de compras.`,
        itemId
      });

      // Dispara notificação push imediata seletiva no servidor
      if (itemId) {
        supabase.functions.invoke('supply-push-dispatcher', {
          body: {
            action: 'notify_missing',
            session_token: currentUser.session_token,
            shopping_item_id: itemId
          }
        }).catch((err) => console.warn('Push dispatch error:', err));
      }

      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao registrar produto faltante.');
    } finally {
      setIsSubmittingReport(false);
    }
  };

  const openCreateModal = (prefillName = '', autoAdd = false) => {
    setEditingProduct(null);
    setProdName(prefillName);
    setProdCatId(visibleCategories[0]?.id || categories[0]?.id || '');
    setProdUnit('Pacote');
    setProdSuggestedQty(1);
    setProdDefaultPrio('today');
    setProdBrand('');
    setProdNotes('');
    setProdIcon('');
    setAddImmediatelyOnCreate(autoAdd);
    setDuplicateCandidate(null);
    setProductModalOpen(true);
  };

  const openEditModal = (p: SupplyProduct) => {
    setEditingProduct(p);
    setProdName(p.name);
    setProdCatId(p.category_id || visibleCategories[0]?.id || '');
    setProdUnit(p.unit || 'Unidade');
    setProdSuggestedQty(Number(p.suggested_quantity) || 1);
    setProdDefaultPrio(p.default_priority || 'today');
    setProdBrand(p.supplier_or_brand || '');
    setProdNotes(p.notes || '');
    setProdIcon(p.icon_or_photo || '');
    setAddImmediatelyOnCreate(false);
    setDuplicateCandidate(null);
    setProductModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = prodName.trim();
    if (!clean) return;
    const norm = normalizeSupplyName(clean);

    // Prevenção inteligente contra duplicidade antes de salvar
    if (!editingProduct) {
      const sim = products.find((p) => {
        const pn = normalizeSupplyName(p.name);
        return pn === norm || (norm.length >= 4 && (pn.includes(norm) || norm.includes(pn)));
      });
      if (sim && !duplicateCandidate) {
        setDuplicateCandidate(sim);
        return;
      }
    }

    setIsSavingProduct(true);
    try {
      const { data: prodId, error } = await supabase.rpc('supply_upsert_product', {
        p_session_token: currentUser.session_token,
        p_id: editingProduct?.id || null,
        p_name: clean,
        p_category_id: prodCatId || null,
        p_unit: prodUnit,
        p_suggested_quantity: Math.max(0.1, prodSuggestedQty || 1),
        p_default_priority: prodDefaultPrio,
        p_supplier_or_brand: prodBrand.trim() || null,
        p_notes: prodNotes.trim() || null,
        p_icon_or_photo: prodIcon.trim() || null,
        p_is_active: editingProduct ? editingProduct.is_active : true
      });
      if (error) throw error;

      // Se cadastro rápido com envio direto para lista de compras:
      if (!editingProduct && addImmediatelyOnCreate && prodId && canReport) {
        const { data: repData } = await supabase.rpc('supply_report_missing', {
          p_session_token: currentUser.session_token,
          p_product_id: prodId,
          p_quantity: Math.max(0.1, prodSuggestedQty || 1),
          p_priority: prodDefaultPrio,
          p_notes: prodNotes.trim() || null
        });
        if (repData?.shopping_item_id) {
          supabase.functions.invoke('supply-push-dispatcher', {
            body: {
              action: 'notify_missing',
              session_token: currentUser.session_token,
              shopping_item_id: repData.shopping_item_id
            }
          }).catch(() => {});
        }
        setFeedbackBanner({
          text: `${clean} cadastrado e adicionado imediatamente à lista de compras!`,
          itemId: repData?.shopping_item_id
        });
        setSearch('');
      } else {
        setFeedbackBanner({ text: editingProduct ? `Produto "${clean}" atualizado.` : `Produto "${clean}" cadastrado com sucesso.` });
      }

      setProductModalOpen(false);
      setDuplicateCandidate(null);
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao salvar produto.');
    } finally {
      setIsSavingProduct(false);
    }
  };

  const handleToggleProductActive = async (p: SupplyProduct) => {
    const actionWord = p.is_active ? 'desativar' : 'reativar';
    if (!confirm(`Deseja ${actionWord} o produto "${p.name}"?`)) return;
    try {
      const { error } = await supabase.rpc('supply_upsert_product', {
        p_session_token: currentUser.session_token,
        p_id: p.id,
        p_name: p.name,
        p_category_id: p.category_id,
        p_unit: p.unit,
        p_suggested_quantity: p.suggested_quantity,
        p_default_priority: p.default_priority,
        p_supplier_or_brand: p.supplier_or_brand || null,
        p_notes: p.notes || null,
        p_icon_or_photo: p.icon_or_photo || null,
        p_is_active: !p.is_active
      });
      if (error) throw error;
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao atualizar status do produto.');
    }
  };

  const handleConfirmArrivalDirect = async (item: SupplyShoppingItem, productName: string) => {
    if (!canConfirmReceived) return;
    try {
      const { error } = await supabase.rpc('supply_confirm_received', {
        p_session_token: currentUser.session_token,
        p_item_ids: [item.id]
      });
      if (error) throw error;
      setFeedbackBanner({ text: `${productName} marcado como disponível novamente!` });
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao confirmar chegada.');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Confirmation Banner */}
      {feedbackBanner && (
        <div style={{
          backgroundColor: 'rgba(16, 185, 129, 0.14)',
          border: '1px solid rgba(16, 185, 129, 0.4)',
          borderRadius: '12px',
          padding: '12px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          flexWrap: 'wrap'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: '#34D399', fontWeight: 700, fontSize: '0.92rem' }}>
            <Check size={18} />
            <span>{feedbackBanner.text}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {feedbackBanner.itemId && onNavigateShopping && (
              <button type="button" className="btn btn-success btn-sm" onClick={() => onNavigateShopping(feedbackBanner.itemId)}>
                Ver na Lista de Compras
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedbackBanner(null)}
              style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer' }}
            >
              <X size={18} />
            </button>
          </div>
        </div>
      )}

      {/* Search + Quick Add Header (Mobile-first) */}
      <div className="card" style={{ padding: '16px' }}>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1 1 260px' }}>
            <Search size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#38BDF8' }} />
            <input
              type="text"
              className="input"
              style={{ paddingLeft: '40px', paddingRight: search ? '36px' : '14px', fontSize: '0.95rem', height: '46px' }}
              placeholder="Pesquisar produto... (ex: Trigo, Salmão, Cream Cheese)"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer' }}
              >
                <X size={16} />
              </button>
            )}
          </div>

          {canCreate && (
            <button
              type="button"
              className="btn btn-gold"
              style={{ height: '46px', fontSize: '0.88rem' }}
              onClick={() => openCreateModal('', false)}
            >
              <Plus size={18} />
              <span>CADASTRAR NOVO PRODUTO</span>
            </button>
          )}
        </div>

        {/* Category Pills */}
        <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingTop: '12px', paddingBottom: '4px' }}>
          <button
            type="button"
            className={`btn btn-sm ${selectedCat === 'all' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setSelectedCat('all')}
          >
            Todos ({products.filter((p) => p.is_active).length})
          </button>

          <button
            type="button"
            className={`btn btn-sm ${selectedCat === 'missing_only' ? 'btn-primary' : 'btn-secondary'}`}
            style={{
              borderColor: missingProductsList.length > 0 ? 'rgba(244, 63, 94, 0.4)' : undefined,
              color: selectedCat === 'missing_only' ? '#FFFFFF' : '#FB7185'
            }}
            onClick={() => setSelectedCat('missing_only')}
          >
            ⚠️ Já Faltando ({missingProductsList.length})
          </button>

          {visibleCategories.map((cat) => {
            const count = products.filter((p) => p.is_active && p.category_id === cat.id).length;
            const active = selectedCat === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                className={`btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setSelectedCat(cat.id)}
              >
                {renderCategoryIcon(cat.icon, active ? '#FFFFFF' : cat.color, 14)}
                <span>{cat.name} ({count})</span>
              </button>
            );
          })}

          {canEdit && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginLeft: 'auto', fontSize: '0.78rem', color: 'var(--text-secondary)', cursor: 'pointer', whiteSpace: 'nowrap' }}>
              <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
              Mostrar inativos
            </label>
          )}
        </div>
      </div>

      {/* Resumo rápido de produtos que já estão faltando */}
      {missingProductsList.length > 0 && selectedCat !== 'missing_only' && !search && (
        <div style={{
          backgroundColor: 'rgba(244, 63, 94, 0.08)',
          border: '1px solid rgba(244, 63, 94, 0.25)',
          borderRadius: '12px',
          padding: '12px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          flexWrap: 'wrap'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '0.84rem' }}>
            <AlertTriangle size={16} color="#FB7185" />
            <strong style={{ color: '#FB7185' }}>Já estão faltando agora:</strong>
            <span style={{ color: '#F8FAFC' }}>
              {missingProductsList.slice(0, 5).map((p) => p.name).join(', ')}
              {missingProductsList.length > 5 ? ` e mais ${missingProductsList.length - 5}` : ''}
            </span>
          </div>
          {onNavigateShopping && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigateShopping()}>
              Abrir Lista de Compras
            </button>
          )}
        </div>
      )}

      {/* Not Found -> Cadastro Rápido */}
      {filteredProducts.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '36px 20px' }}>
          <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#F8FAFC', marginBottom: '6px' }}>
            {search.trim()
              ? `Produto "${search.trim()}" não encontrado.`
              : 'Nenhum produto encontrado nesta categoria.'}
          </div>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginBottom: '18px' }}>
            {search.trim() && canCreate
              ? 'Deseja cadastrá-lo agora e enviar diretamente para a lista de compras?'
              : 'Tente outro termo de pesquisa ou limpe os filtros.'}
          </p>
          {search.trim() && canCreate && (
            <button
              type="button"
              className="btn btn-gold"
              style={{ padding: '12px 20px', fontSize: '0.92rem' }}
              onClick={() => openCreateModal(search.trim(), true)}
            >
              <Plus size={18} />
              <span>Cadastrar "{search.trim()}" e Adicionar à Lista</span>
            </button>
          )}
        </div>
      ) : (
        /* Cards Mobile-First */
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '12px' }}>
          {filteredProducts.map((p) => {
            const cat = p.category_id ? catMap.get(p.category_id) : undefined;
            const shopItem = activeMissingByProduct.get(p.id);
            const isMissing = p.current_status === 'missing';
            const isPurchased = p.current_status === 'purchased';
            const pm = shopItem ? getPriorityMeta(shopItem.priority) : getPriorityMeta(p.default_priority);

            return (
              <div
                key={p.id}
                className="card"
                style={{
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '12px',
                  opacity: p.is_active ? 1 : 0.55,
                  borderColor: isMissing
                    ? 'rgba(244, 63, 94, 0.45)'
                    : isPurchased
                    ? 'rgba(56, 189, 248, 0.35)'
                    : undefined,
                  backgroundColor: isMissing ? 'rgba(244, 63, 94, 0.04)' : undefined
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                      <div style={{
                        width: '38px',
                        height: '38px',
                        borderRadius: '10px',
                        backgroundColor: `${cat?.color || '#38BDF8'}20`,
                        border: `1px solid ${cat?.color || '#38BDF8'}40`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        fontSize: '1.1rem'
                      }}>
                        {p.icon_or_photo ? p.icon_or_photo : renderCategoryIcon(cat?.icon || 'Package', cat?.color || '#38BDF8', 18)}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <h4 style={{ fontSize: '1.05rem', color: '#F8FAFC', fontWeight: 700, wordBreak: 'break-word' }}>
                          {p.name}
                        </h4>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                          Categoria: <strong style={{ color: cat?.color || '#CBD5E1' }}>{cat?.name || 'Outros'}</strong>
                        </div>
                      </div>
                    </div>

                    {isMissing ? (
                      <span className="badge badge-danger">Faltando</span>
                    ) : isPurchased ? (
                      <span className="badge badge-info">Comprado</span>
                    ) : (
                      <span className="badge badge-success">Disponível</span>
                    )}
                  </div>

                  <div style={{ marginTop: '10px', fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                    <div>Unidade: <strong style={{ color: '#E2E8F0' }}>{p.unit}</strong> • Sugerido: {p.suggested_quantity}</div>
                    {p.supplier_or_brand && (
                      <div>Marca/Forn.: <span style={{ color: '#CBD5E1' }}>{p.supplier_or_brand}</span></div>
                    )}
                    {isMissing && shopItem && (
                      <div style={{
                        marginTop: '6px',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        backgroundColor: pm.bg,
                        border: `1px solid ${pm.border}`,
                        color: '#F8FAFC',
                        fontSize: '0.78rem'
                      }}>
                        <strong>{shopItem.quantity} {formatSupplyUnit(Number(shopItem.quantity), shopItem.unit)}</strong> ({pm.shortLabel}) • por {shopItem.reported_by_name} às {formatTimeSP(shopItem.reported_at)}
                        {shopItem.notes && <div style={{ color: '#CBD5E1', marginTop: '2px' }}>"{shopItem.notes}"</div>}
                      </div>
                    )}
                  </div>
                </div>

                {/* Big Touch-Friendly Buttons */}
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  {p.is_active && isPurchased && shopItem && canConfirmReceived ? (
                    <button
                      type="button"
                      className="btn btn-success"
                      style={{ flex: 1, padding: '12px' }}
                      onClick={() => handleConfirmArrivalDirect(shopItem, p.name)}
                    >
                      <PackageCheck size={18} />
                      <span>PRODUTO CHEGOU</span>
                    </button>
                  ) : p.is_active && canReport ? (
                    <button
                      type="button"
                      className={`btn ${isMissing ? 'btn-gold' : 'btn-primary'}`}
                      style={{ flex: 1, padding: '12px', fontSize: '0.9rem' }}
                      onClick={() => openReportModal(p)}
                    >
                      {isMissing ? <RefreshCw size={17} /> : <AlertTriangle size={17} />}
                      <span>{isMissing ? 'ATUALIZAR / SOMAR' : 'ESTÁ FALTANDO'}</span>
                    </button>
                  ) : (
                    <div style={{ flex: 1, fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      {!p.is_active ? 'Produto desativado' : 'Sem permissão para reportar'}
                    </div>
                  )}

                  {canEdit && (
                    <>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '11px' }}
                        title="Editar produto"
                        onClick={() => openEditModal(p)}
                      >
                        <Edit3 size={16} />
                      </button>
                      <button
                        type="button"
                        className={`btn ${p.is_active ? 'btn-secondary' : 'btn-success'}`}
                        style={{ padding: '11px' }}
                        title={p.is_active ? 'Desativar produto' : 'Reativar produto'}
                        onClick={() => handleToggleProductActive(p)}
                      >
                        <Power size={16} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL 1: REGISTRAR PRODUTO FALTANTE */}
      {reportingProduct && (
        <div className="modal-overlay" onClick={() => setReportingProduct(null)}>
          <div className="modal-content" style={{ maxWidth: '480px' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ fontSize: '1.2rem', color: '#F8FAFC', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertTriangle size={20} color="#F43F5E" />
                {activeMissingByProduct.get(reportingProduct.id)?.status === 'missing'
                  ? 'Atualizar Produto Faltante'
                  : 'Registrar Produto Faltante'}
              </h3>
              <button type="button" onClick={() => setReportingProduct(null)} style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleConfirmReport} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ backgroundColor: 'var(--bg-input)', padding: '12px 14px', borderRadius: '10px', border: '1px solid var(--border-color)' }}>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Produto</div>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#F8FAFC' }}>{reportingProduct.name}</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Unidade: {reportingProduct.unit}
                </div>
              </div>

              {activeMissingByProduct.get(reportingProduct.id)?.status === 'missing' && (
                <div style={{
                  backgroundColor: 'rgba(245, 158, 11, 0.12)',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                  borderRadius: '10px',
                  padding: '10px 12px',
                  fontSize: '0.82rem',
                  color: '#FDE68A'
                }}>
                  <strong>Aviso:</strong> Este item já está na lista com{' '}
                  {activeMissingByProduct.get(reportingProduct.id)?.quantity}{' '}
                  {formatSupplyUnit(Number(activeMissingByProduct.get(reportingProduct.id)?.quantity || 1), reportingProduct.unit)}.
                  Não será criado registro duplicado.
                  <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${reportAddMode ? 'btn-gold' : 'btn-secondary'}`}
                      onClick={() => setReportAddMode(true)}
                    >
                      Somar à quantidade existente
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${!reportAddMode ? 'btn-gold' : 'btn-secondary'}`}
                      onClick={() => setReportAddMode(false)}
                    >
                      Substituir quantidade
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="form-label">
                  Quantidade ({formatSupplyUnit(reportQty, reportingProduct.unit)})
                  {!canEditQty && <span style={{ color: '#FBBF24', marginLeft: '6px' }}>(Fixado por permissão)</span>}
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ width: '48px', height: '46px', fontSize: '1.2rem' }}
                    disabled={!canEditQty}
                    onClick={() => setReportQty((q) => Math.max(1, q - 1))}
                  >
                    -
                  </button>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    className="input"
                    style={{ textAlign: 'center', fontSize: '1.15rem', fontWeight: 700, height: '46px' }}
                    value={reportQty}
                    disabled={!canEditQty}
                    onChange={(e) => setReportQty(Math.max(0.1, parseFloat(e.target.value) || 1))}
                    required
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ width: '48px', height: '46px', fontSize: '1.2rem' }}
                    disabled={!canEditQty}
                    onClick={() => setReportQty((q) => q + 1)}
                  >
                    +
                  </button>
                </div>
              </div>

              <div>
                <label className="form-label">
                  Prioridade
                  {!canEditPrio && <span style={{ color: '#FBBF24', marginLeft: '6px' }}>(Padrão do produto)</span>}
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                  {SUPPLY_PRIORITIES.map((prio) => {
                    const active = reportPrio === prio.value;
                    return (
                      <button
                        key={prio.value}
                        type="button"
                        disabled={!canEditPrio}
                        onClick={() => setReportPrio(prio.value)}
                        style={{
                          padding: '12px 8px',
                          borderRadius: '10px',
                          border: active ? `2px solid ${prio.color}` : '1px solid var(--border-color)',
                          backgroundColor: active ? prio.bg : 'var(--bg-input)',
                          color: active ? prio.color : 'var(--text-secondary)',
                          fontWeight: 700,
                          fontSize: '0.82rem',
                          cursor: canEditPrio ? 'pointer' : 'not-allowed'
                        }}
                      >
                        {prio.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {canAddNotes && (
                <div>
                  <label className="form-label">Observação (Opcional)</label>
                  <input
                    type="text"
                    className="input"
                    placeholder="Ex: Restou menos da metade do último pacote"
                    value={reportNotes}
                    onChange={(e) => setReportNotes(e.target.value)}
                  />
                </div>
              )}

              <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
                <button type="button" className="btn btn-secondary" style={{ flex: 1, padding: '13px' }} onClick={() => setReportingProduct(null)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" style={{ flex: 2, padding: '13px', fontSize: '0.95rem' }} disabled={isSubmittingReport}>
                  {isSubmittingReport ? 'Registrando...' : 'CONFIRMAR'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: CADASTRAR / EDITAR PRODUTO + DETECÇÃO DE DUPLICIDADE */}
      {productModalOpen && (
        <div className="modal-overlay" onClick={() => setProductModalOpen(false)}>
          <div className="modal-content" style={{ maxWidth: '560px' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ fontSize: '1.2rem', color: '#F8FAFC', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Plus size={20} color="#FBBF24" />
                {editingProduct ? `Editar Produto: ${editingProduct.name}` : 'Cadastrar Novo Produto'}
              </h3>
              <button type="button" onClick={() => setProductModalOpen(false)} style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            {duplicateCandidate && (
              <div style={{
                backgroundColor: 'rgba(245, 158, 11, 0.14)',
                border: '1px solid rgba(245, 158, 11, 0.45)',
                borderRadius: '10px',
                padding: '12px 14px',
                marginBottom: '16px'
              }}>
                <div style={{ fontWeight: 700, color: '#FBBF24', marginBottom: '4px' }}>
                  ⚠️ Já existe um produto chamado "{duplicateCandidate.name}".
                </div>
                <p style={{ fontSize: '0.82rem', color: '#E2E8F0', marginBottom: '10px' }}>
                  Deseja utilizar o produto existente para evitar cadastro duplicado?
                </p>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-gold btn-sm"
                    onClick={() => {
                      const cand = duplicateCandidate;
                      setProductModalOpen(false);
                      setDuplicateCandidate(null);
                      openReportModal(cand);
                    }}
                  >
                    Usar "{duplicateCandidate.name}" agora
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setDuplicateCandidate(null)}
                  >
                    Alterar nome do novo
                  </button>
                </div>
              </div>
            )}

            <form onSubmit={handleSaveProduct} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label className="form-label">Nome do Produto *</label>
                <input
                  type="text"
                  className="input"
                  value={prodName}
                  onChange={(e) => { setProdName(e.target.value); setDuplicateCandidate(null); }}
                  placeholder="Ex: Trigo, Gengibre, Salmão..."
                  required
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label className="form-label">Categoria *</label>
                  <select className="select" value={prodCatId} onChange={(e) => setProdCatId(e.target.value)} required>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>

                <div>
                  <label className="form-label">Unidade de Compra *</label>
                  <select className="select" value={prodUnit} onChange={(e) => setProdUnit(e.target.value)}>
                    {SUPPLY_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label className="form-label">Quantidade Sugerida</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    className="input"
                    value={prodSuggestedQty}
                    onChange={(e) => setProdSuggestedQty(parseFloat(e.target.value) || 1)}
                  />
                </div>

                <div>
                  <label className="form-label">Prioridade Padrão</label>
                  <select className="select" value={prodDefaultPrio} onChange={(e) => setProdDefaultPrio(e.target.value as SupplyPriority)}>
                    {SUPPLY_PRIORITIES.map((pr) => <option key={pr.value} value={pr.value}>{pr.shortLabel}</option>)}
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '10px' }}>
                <div>
                  <label className="form-label">Marca ou Fornecedor (Opcional)</label>
                  <input
                    type="text"
                    className="input"
                    value={prodBrand}
                    onChange={(e) => setProdBrand(e.target.value)}
                    placeholder="Ex: Sakurá, Pescados..."
                  />
                </div>

                <div>
                  <label className="form-label">Emoji / Ícone (Opcional)</label>
                  <input
                    type="text"
                    className="input"
                    value={prodIcon}
                    onChange={(e) => setProdIcon(e.target.value)}
                    placeholder="Ex: 🐟, 🍚"
                  />
                </div>
              </div>

              <div>
                <label className="form-label">Observação Padrão (Opcional)</label>
                <input
                  type="text"
                  className="input"
                  value={prodNotes}
                  onChange={(e) => setProdNotes(e.target.value)}
                  placeholder="Detalhes de tamanho, peso, embalagem..."
                />
              </div>

              {!editingProduct && canReport && (
                <label style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  backgroundColor: 'rgba(244, 63, 94, 0.08)',
                  border: '1px solid rgba(244, 63, 94, 0.25)',
                  cursor: 'pointer',
                  fontSize: '0.85rem',
                  color: '#F8FAFC'
                }}>
                  <input
                    type="checkbox"
                    checked={addImmediatelyOnCreate}
                    onChange={(e) => setAddImmediatelyOnCreate(e.target.checked)}
                    style={{ width: '16px', height: '16px', accentColor: '#F43F5E' }}
                  />
                  <span>Adicionar imediatamente à Lista de Compras como "Faltando"</span>
                </label>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setProductModalOpen(false)}>Cancelar</button>
                <button type="submit" className="btn btn-primary" disabled={isSavingProduct}>
                  {isSavingProduct ? 'Salvando...' : editingProduct ? 'Salvar Produto' : 'Cadastrar Produto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
