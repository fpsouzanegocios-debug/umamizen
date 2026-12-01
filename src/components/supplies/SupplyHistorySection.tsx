import React, { useMemo, useState } from 'react';
import { History, Search, Bell } from 'lucide-react';
import {
  SupplyHistoryEntry,
  SupplyNotificationLog,
  SupplyCategory,
  SupplyProduct
} from '../../types';
import { formatDateTimeSP, HISTORY_ACTION_LABELS, getPriorityMeta } from './supplyConstants';

interface Props {
  history: SupplyHistoryEntry[];
  notificationLogs: SupplyNotificationLog[];
  categories: SupplyCategory[];
  products: SupplyProduct[];
  initialActorFilter?: string;
}

export const SupplyHistorySection: React.FC<Props> = ({
  history,
  notificationLogs,
  categories,
  products,
  initialActorFilter = 'all'
}) => {
  const [viewMode, setViewMode] = useState<'audit' | 'push'>('audit');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [actorFilter, setActorFilter] = useState(initialActorFilter);
  const [prioFilter, setPrioFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [recipientFilter, setRecipientFilter] = useState('all');
  const [deviceFilter, setDeviceFilter] = useState('all');

  const actorsList = useMemo(() => {
    const s = new Set<string>();
    history.forEach((h) => { if (h.actor_name) s.add(h.actor_name); });
    return Array.from(s).sort();
  }, [history]);

  const recipientsList = useMemo(() => {
    const s = new Set<string>();
    notificationLogs.forEach((l) => { if (l.recipient_name) s.add(l.recipient_name); });
    return Array.from(s).sort();
  }, [notificationLogs]);

  const devicesList = useMemo(() => {
    const s = new Set<string>();
    notificationLogs.forEach((l) => { if (l.device_name) s.add(l.device_name); });
    return Array.from(s).sort();
  }, [notificationLogs]);

  const filteredAudit = useMemo(() => {
    const q = search.toLowerCase().trim();
    return history.filter((h) => {
      if (q) {
        const hay = `${h.product_name || ''} ${h.actor_name || ''} ${h.target_user_name || ''} ${h.notes || ''} ${h.category_name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (catFilter !== 'all' && h.category_name !== catFilter && h.category_id !== catFilter) return false;
      if (actorFilter !== 'all' && h.actor_name !== actorFilter) return false;
      if (prioFilter !== 'all' && h.priority !== prioFilter) return false;
      if (actionFilter !== 'all' && h.action_type !== actionFilter) return false;
      const dSP = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(h.created_at));
      if (dateFrom && dSP < dateFrom) return false;
      if (dateTo && dSP > dateTo) return false;
      return true;
    });
  }, [history, search, catFilter, actorFilter, prioFilter, actionFilter, dateFrom, dateTo]);

  const filteredPush = useMemo(() => {
    const q = search.toLowerCase().trim();
    return notificationLogs.filter((l) => {
      if (q) {
        const hay = `${l.title} ${l.body} ${l.product_name || ''} ${l.recipient_name || ''} ${l.device_name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (recipientFilter !== 'all' && l.recipient_name !== recipientFilter) return false;
      if (deviceFilter !== 'all' && l.device_name !== deviceFilter) return false;
      const dSP = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(l.created_at));
      if (dateFrom && dSP < dateFrom) return false;
      if (dateTo && dSP > dateTo) return false;
      return true;
    });
  }, [notificationLogs, search, recipientFilter, deviceFilter, dateFrom, dateTo]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h3 style={{ fontSize: '1.1rem', color: '#F8FAFC', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <History size={20} color="#38BDF8" />
            Histórico e Auditoria Completa
          </h3>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
            Registro imutável de todas as ações do módulo. Funcionários não podem alterar nem excluir este histórico.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            className={`btn btn-sm ${viewMode === 'audit' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setViewMode('audit')}
          >
            <History size={15} /> Ações do Sistema ({history.length})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${viewMode === 'push' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setViewMode('push')}
          >
            <Bell size={15} /> Envios Push ({notificationLogs.length})
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="card" style={{ padding: '14px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '10px' }}>
          <div style={{ position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              className="input"
              style={{ paddingLeft: '32px' }}
              placeholder="Buscar produto, nota..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {viewMode === 'audit' ? (
            <>
              <select className="select" value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
                <option value="all">Todas Categorias</option>
                {categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
              </select>

              <select className="select" value={actorFilter} onChange={(e) => setActorFilter(e.target.value)}>
                <option value="all">Todos Funcionários</option>
                {actorsList.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>

              <select className="select" value={prioFilter} onChange={(e) => setPrioFilter(e.target.value)}>
                <option value="all">Todas Prioridades</option>
                <option value="urgent">Urgente</option>
                <option value="today">Comprar hoje</option>
                <option value="later">Pode aguardar</option>
              </select>

              <select className="select" value={actionFilter} onChange={(e) => setActionFilter(e.target.value)}>
                <option value="all">Todos Status / Ações</option>
                {Object.entries(HISTORY_ACTION_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
            </>
          ) : (
            <>
              <select className="select" value={recipientFilter} onChange={(e) => setRecipientFilter(e.target.value)}>
                <option value="all">Todos Destinatários</option>
                {recipientsList.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <select className="select" value={deviceFilter} onChange={(e) => setDeviceFilter(e.target.value)}>
                <option value="all">Todos Aparelhos</option>
                {devicesList.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </>
          )}

          <input type="date" className="input" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} title="Data inicial" />
          <input type="date" className="input" value={dateTo} onChange={(e) => setDateTo(e.target.value)} title="Data final" />
        </div>

        <div style={{ marginTop: '8px', display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
          <span>
            {viewMode === 'audit'
              ? `${filteredAudit.length} registro(s) encontrado(s) (de ${products.length} produtos cadastrados)`
              : `${filteredPush.length} envio(s) encontrado(s)`}
          </span>
          {(search || catFilter !== 'all' || actorFilter !== 'all' || prioFilter !== 'all' || actionFilter !== 'all' || dateFrom || dateTo || recipientFilter !== 'all' || deviceFilter !== 'all') && (
            <button
              type="button"
              style={{ background: 'none', border: 'none', color: '#38BDF8', cursor: 'pointer', fontSize: '0.76rem' }}
              onClick={() => {
                setSearch(''); setCatFilter('all'); setActorFilter('all'); setPrioFilter('all');
                setActionFilter('all'); setDateFrom(''); setDateTo(''); setRecipientFilter('all'); setDeviceFilter('all');
              }}
            >
              Limpar filtros
            </button>
          )}
        </div>
      </div>

      {/* Results Table */}
      <div className="table-container" style={{ maxHeight: '560px', overflowY: 'auto' }}>
        {viewMode === 'audit' ? (
          <table className="data-table">
            <thead>
              <tr>
                <th>Data e Horário</th>
                <th>Ação / Status</th>
                <th>Produto / Alvo</th>
                <th>Categoria</th>
                <th>Qtd / Prioridade</th>
                <th>Responsável</th>
                <th>Detalhes / Observação</th>
              </tr>
            </thead>
            <tbody>
              {filteredAudit.length === 0 ? (
                <tr><td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>Nenhum registro encontrado.</td></tr>
              ) : filteredAudit.map((h) => {
                const meta = HISTORY_ACTION_LABELS[h.action_type] || { label: h.action_type, color: '#94A3B8' };
                const pm = h.priority ? getPriorityMeta(h.priority) : null;
                return (
                  <tr key={h.id}>
                    <td style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{formatDateTimeSP(h.created_at)}</td>
                    <td>
                      <span className="badge" style={{ backgroundColor: `${meta.color}22`, color: meta.color, border: `1px solid ${meta.color}44` }}>
                        {meta.label}
                      </span>
                    </td>
                    <td style={{ fontWeight: 700, color: '#F8FAFC' }}>{h.product_name || h.target_user_name || '-'}</td>
                    <td>{h.category_name || '-'}</td>
                    <td>
                      {h.quantity ? `${h.quantity} ${h.unit || ''}` : '-'}
                      {pm && (
                        <span style={{ marginLeft: '6px', fontSize: '0.72rem', color: pm.color }}>({pm.shortLabel})</span>
                      )}
                    </td>
                    <td style={{ fontWeight: 600, color: '#38BDF8' }}>{h.actor_name || '-'}</td>
                    <td style={{ maxWidth: '280px', whiteSpace: 'normal', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{h.notes || '-'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Horário de Envio</th>
                <th>Tipo</th>
                <th>Destinatário</th>
                <th>Aparelho</th>
                <th>Produto</th>
                <th>Status</th>
                <th>Mensagem / Erro</th>
              </tr>
            </thead>
            <tbody>
              {filteredPush.length === 0 ? (
                <tr><td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>Nenhum envio registrado.</td></tr>
              ) : filteredPush.map((l) => (
                <tr key={l.id}>
                  <td style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{formatDateTimeSP(l.created_at)}</td>
                  <td>
                    <span className="badge badge-info">
                      {l.notification_type === 'immediate' ? 'Imediata' : l.notification_type === 'reminder' ? 'Lembrete' : 'Teste'}
                    </span>
                  </td>
                  <td style={{ fontWeight: 600 }}>{l.recipient_name || '-'}</td>
                  <td>{l.device_name || '-'}</td>
                  <td>{l.product_name || '-'}</td>
                  <td>
                    <span className={`badge ${l.status === 'sent' ? 'badge-success' : l.status === 'failed' ? 'badge-danger' : 'badge-neutral'}`}>
                      {l.status === 'sent' ? 'Enviado' : l.status === 'failed' ? 'Falhou' : l.status}
                    </span>
                  </td>
                  <td style={{ maxWidth: '280px', whiteSpace: 'normal', fontSize: '0.78rem', color: l.error_message ? '#FB7185' : 'var(--text-secondary)' }}>
                    {l.error_message || `${l.title}: ${l.body}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
