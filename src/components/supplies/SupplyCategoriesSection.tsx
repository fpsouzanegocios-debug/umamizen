import React, { useMemo, useState } from 'react';
import {
  Layers,
  Plus,
  Edit3,
  Trash2,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  ArrowRightLeft,
  X
} from 'lucide-react';
import { SupplyCategory, SupplyProduct } from '../../types';
import { AuthUser } from '../../lib/auth';
import { supabase } from '../../lib/supabase';
import {
  CATEGORY_COLOR_OPTIONS,
  CATEGORY_ICON_OPTIONS,
  renderCategoryIcon
} from './supplyConstants';

interface Props {
  currentUser: AuthUser;
  categories: SupplyCategory[];
  products: SupplyProduct[];
  onRefresh: () => void;
  externalOpenCreateSignal?: number;
}

export const SupplyCategoriesSection: React.FC<Props> = ({
  currentUser,
  categories,
  products,
  onRefresh,
  externalOpenCreateSignal = 0
}) => {
  const canManage = currentUser.is_owner || currentUser.permissions.can_manage_categories;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<SupplyCategory | null>(null);
  const [catName, setCatName] = useState('');
  const [catIcon, setCatIcon] = useState('Package');
  const [catColor, setCatColor] = useState('#38BDF8');
  const [catHidden, setCatHidden] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Move products modal
  const [moveFromCat, setMoveFromCat] = useState<SupplyCategory | null>(null);
  const [moveToCatId, setMoveToCatId] = useState<string>('');

  React.useEffect(() => {
    if (externalOpenCreateSignal > 0 && canManage) {
      openNew();
    }
  }, [externalOpenCreateSignal]);

  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => a.sort_order - b.sort_order),
    [categories]
  );

  const countByCat = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of products) {
      if (p.category_id) m.set(p.category_id, (m.get(p.category_id) || 0) + 1);
    }
    return m;
  }, [products]);

  const openNew = () => {
    setEditingCat(null);
    setCatName('');
    setCatIcon('Package');
    setCatColor('#38BDF8');
    setCatHidden(false);
    setModalOpen(true);
  };

  const openEdit = (c: SupplyCategory) => {
    setEditingCat(c);
    setCatName(c.name);
    setCatIcon(c.icon);
    setCatColor(c.color);
    setCatHidden(c.is_hidden);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setIsSaving(true);
    try {
      const { error } = await supabase.rpc('supply_upsert_category', {
        p_session_token: currentUser.session_token,
        p_id: editingCat?.id || null,
        p_name: catName.trim(),
        p_icon: catIcon,
        p_color: catColor,
        p_sort_order: editingCat ? editingCat.sort_order : sortedCategories.length + 1,
        p_is_hidden: catHidden
      });
      if (error) throw error;
      setModalOpen(false);
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao salvar categoria.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleReorder = async (index: number, dir: -1 | 1) => {
    if (!canManage) return;
    const targetIdx = index + dir;
    if (targetIdx < 0 || targetIdx >= sortedCategories.length) return;
    const copy = [...sortedCategories];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    try {
      const { error } = await supabase.rpc('supply_reorder_categories', {
        p_session_token: currentUser.session_token,
        p_ordered_ids: copy.map((c) => c.id)
      });
      if (error) throw error;
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao reordenar categorias.');
    }
  };

  const handleToggleHidden = async (c: SupplyCategory) => {
    if (!canManage) return;
    try {
      const { error } = await supabase.rpc('supply_upsert_category', {
        p_session_token: currentUser.session_token,
        p_id: c.id,
        p_name: c.name,
        p_icon: c.icon,
        p_color: c.color,
        p_sort_order: c.sort_order,
        p_is_hidden: !c.is_hidden
      });
      if (error) throw error;
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao alterar visibilidade.');
    }
  };

  const handleDelete = async (c: SupplyCategory) => {
    const count = countByCat.get(c.id) || 0;
    if (count > 0) {
      alert(`A categoria "${c.name}" possui ${count} produto(s). Mova os produtos para outra categoria antes de excluir.`);
      return;
    }
    if (!confirm(`Deseja excluir permanentemente a categoria vazia "${c.name}"?`)) return;
    try {
      const { error } = await supabase.rpc('supply_delete_category', {
        p_session_token: currentUser.session_token,
        p_category_id: c.id
      });
      if (error) throw error;
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao excluir categoria.');
    }
  };

  const handleMoveProducts = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveFromCat || !moveToCatId) return;
    setIsSaving(true);
    try {
      const { data, error } = await supabase.rpc('supply_move_category_products', {
        p_session_token: currentUser.session_token,
        p_from_category_id: moveFromCat.id,
        p_to_category_id: moveToCatId
      });
      if (error) throw error;
      alert(`${data} produto(s) movidos com sucesso.`);
      setMoveFromCat(null);
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao mover produtos.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h3 style={{ fontSize: '1.1rem', color: '#F8FAFC', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Layers size={20} color="#A855F7" />
            Categorias de Insumos ({sortedCategories.length})
          </h3>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
            Crie, edite, reordene, oculte ou mova produtos entre setores da cozinha.
          </p>
        </div>

        {canManage && (
          <button type="button" className="btn btn-primary" onClick={openNew}>
            <Plus size={18} />
            <span>Nova Categoria</span>
          </button>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '12px' }}>
        {sortedCategories.map((cat, idx) => {
          const count = countByCat.get(cat.id) || 0;
          return (
            <div
              key={cat.id}
              className="card"
              style={{
                padding: '16px',
                borderLeft: `4px solid ${cat.color}`,
                opacity: cat.is_hidden ? 0.6 : 1,
                display: 'flex',
                flexDirection: 'column',
                gap: '12px'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '10px',
                    backgroundColor: `${cat.color}20`,
                    border: `1px solid ${cat.color}44`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    {renderCategoryIcon(cat.icon, cat.color, 18)}
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '1rem', color: '#F8FAFC' }}>{cat.name}</div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                      {count} {count === 1 ? 'produto' : 'produtos'}
                      {cat.is_hidden && ' • Oculta'}
                    </div>
                  </div>
                </div>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>#{idx + 1}</span>
              </div>

              {canManage && (
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleReorder(idx, -1)} disabled={idx === 0} title="Subir ordem">
                    <ArrowUp size={14} />
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleReorder(idx, 1)} disabled={idx === sortedCategories.length - 1} title="Descer ordem">
                    <ArrowDown size={14} />
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(cat)} title="Editar nome, cor e ícone">
                    <Edit3 size={14} /> Editar
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleToggleHidden(cat)} title={cat.is_hidden ? 'Exibir categoria' : 'Ocultar categoria'}>
                    {cat.is_hidden ? <Eye size={14} /> : <EyeOff size={14} />}
                  </button>
                  {count > 0 && sortedCategories.length > 1 && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      title="Mover produtos desta categoria"
                      onClick={() => {
                        setMoveFromCat(cat);
                        const firstOther = sortedCategories.find((x) => x.id !== cat.id);
                        setMoveToCatId(firstOther?.id || '');
                      }}
                    >
                      <ArrowRightLeft size={14} /> Mover
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={count > 0}
                    title={count > 0 ? 'Somente categorias vazias podem ser excluídas' : 'Excluir categoria vazia'}
                    onClick={() => handleDelete(cat)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Modal Criar / Editar Categoria */}
      {modalOpen && (
        <div className="modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="modal-content" style={{ maxWidth: '480px' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ fontSize: '1.15rem', color: '#F8FAFC' }}>
                {editingCat ? `Editar Categoria: ${editingCat.name}` : 'Nova Categoria'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label className="form-label">Nome da Categoria *</label>
                <input type="text" className="input" value={catName} onChange={(e) => setCatName(e.target.value)} required />
              </div>

              <div>
                <label className="form-label">Ícone</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                  {CATEGORY_ICON_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCatIcon(opt.id)}
                      style={{
                        padding: '8px',
                        borderRadius: '8px',
                        border: catIcon === opt.id ? `2px solid ${catColor}` : '1px solid var(--border-color)',
                        backgroundColor: catIcon === opt.id ? `${catColor}20` : 'var(--bg-input)',
                        color: '#F8FAFC',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '4px',
                        fontSize: '0.7rem',
                        cursor: 'pointer'
                      }}
                    >
                      {renderCategoryIcon(opt.id, catColor, 18)}
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="form-label">Cor</label>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {CATEGORY_COLOR_OPTIONS.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => setCatColor(col)}
                      style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '50%',
                        backgroundColor: col,
                        border: catColor === col ? '3px solid #FFFFFF' : '2px solid transparent',
                        cursor: 'pointer'
                      }}
                    />
                  ))}
                </div>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', cursor: 'pointer' }}>
                <input type="checkbox" checked={catHidden} onChange={(e) => setCatHidden(e.target.checked)} />
                Ocultar categoria dos filtros rápidos
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancelar</button>
                <button type="submit" className="btn btn-primary" disabled={isSaving}>
                  {isSaving ? 'Salvando...' : 'Salvar Categoria'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Mover Produtos */}
      {moveFromCat && (
        <div className="modal-overlay" onClick={() => setMoveFromCat(null)}>
          <div className="modal-content" style={{ maxWidth: '420px' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h3 style={{ fontSize: '1.1rem', color: '#F8FAFC' }}>Mover Produtos de "{moveFromCat.name}"</h3>
              <button type="button" onClick={() => setMoveFromCat(null)} style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleMoveProducts} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label className="form-label">Categoria de Destino</label>
                <select className="select" value={moveToCatId} onChange={(e) => setMoveToCatId(e.target.value)} required>
                  {sortedCategories.filter((x) => x.id !== moveFromCat.id).map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setMoveFromCat(null)}>Cancelar</button>
                <button type="submit" className="btn btn-primary" disabled={isSaving}>Mover Todos</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
