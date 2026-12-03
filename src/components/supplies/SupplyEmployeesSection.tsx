import React, { useState } from 'react';
import {
  Users,
  Plus,
  Edit3,
  KeyRound,
  Lock,
  Unlock,
  Power,
  Trash2,
  LogOut,
  History,
  X,
  Copy,
  Check,
  Shield,
  Link2,
  RefreshCw,
  Send
} from 'lucide-react';
import {
  SystemUserProfile,
  SupplyPermissions,
  Freelancer
} from '../../types';
import {
  AuthUser,
  DEFAULT_EMPLOYEE_PERMISSIONS,
  DEFAULT_OWNER_PERMISSIONS,
  buildPersonalSupplyLink,
  buildTeamSuppliesPortalLink
} from '../../lib/auth';
import { supabase } from '../../lib/supabase';
import { formatDateTimeSP } from './supplyConstants';

interface Props {
  currentUser: AuthUser;
  users: SystemUserProfile[];
  freelancers: Freelancer[];
  onRefresh: () => void;
  onViewUserHistory: (userName: string) => void;
}

const PERMISSION_LABELS: Array<{ key: keyof SupplyPermissions; label: string; group: string }> = [
  { key: 'can_access_supplies', label: 'Acessar o Controle de Insumos', group: 'Acesso e Produtos' },
  { key: 'can_view_products', label: 'Visualizar produtos', group: 'Acesso e Produtos' },
  { key: 'can_create_products', label: 'Cadastrar produtos', group: 'Acesso e Produtos' },
  { key: 'can_edit_products', label: 'Editar produtos', group: 'Acesso e Produtos' },
  { key: 'can_manage_categories', label: 'Cadastrar / gerenciar categorias', group: 'Acesso e Produtos' },
  { key: 'can_report_missing', label: 'Registrar item faltante ("Está faltando")', group: 'Lista e Registro' },
  { key: 'can_edit_quantity', label: 'Alterar quantidade', group: 'Lista e Registro' },
  { key: 'can_edit_priority', label: 'Alterar prioridade', group: 'Lista e Registro' },
  { key: 'can_add_notes', label: 'Adicionar observações', group: 'Lista e Registro' },
  { key: 'can_view_shopping_list', label: 'Visualizar a lista de compras', group: 'Lista e Registro' },
  { key: 'can_mark_purchased', label: 'Marcar produto como comprado', group: 'Compras e Gestão' },
  { key: 'can_confirm_received', label: 'Confirmar recebimento ("Produto chegou")', group: 'Compras e Gestão' },
  { key: 'can_view_history', label: 'Visualizar histórico', group: 'Compras e Gestão' },
  { key: 'can_receive_notifications', label: 'Receber notificações', group: 'Administração' },
  { key: 'can_access_settings', label: 'Acessar configurações / contas / permissões', group: 'Administração' }
];

function generateProvisionalPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let res = 'Umami@';
  for (let i = 0; i < 4; i++) res += chars[Math.floor(Math.random() * chars.length)];
  return res;
}

export const SupplyEmployeesSection: React.FC<Props> = ({
  currentUser,
  users,
  freelancers,
  onRefresh,
  onViewUserHistory
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<SystemUserProfile | null>(null);
  const [resetPwdUser, setResetPwdUser] = useState<SystemUserProfile | null>(null);
  const [newResetPwd, setNewResetPwd] = useState('');
  const [createdCredentials, setCreatedCredentials] = useState<{ name: string; email: string; password: string; inviteCode?: string; accessLink?: string } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);
  const [copiedUserLinkId, setCopiedUserLinkId] = useState<string | null>(null);
  const [copiedTeamLink, setCopiedTeamLink] = useState(false);

  // Form states
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [roleTitle, setRoleTitle] = useState('Cozinha / Sushiman');
  const [password, setPassword] = useState('');
  const [freelancerId, setFreelancerId] = useState('');
  const [canAccessFinancial, setCanAccessFinancial] = useState(false);
  const [perms, setPerms] = useState<SupplyPermissions>({ ...DEFAULT_EMPLOYEE_PERMISSIONS });
  const [isSaving, setIsSaving] = useState(false);
  const [showDeleted, setShowDeleted] = useState(false);

  const visibleUsers = users.filter((u) => showDeleted || u.account_status !== 'deleted');

  const openCreate = (prefill?: { name?: string; phone?: string; freelancerId?: string }) => {
    setEditingUser(null);
    setName(prefill?.name || '');
    setEmail('');
    setPhone(prefill?.phone || '');
    setRoleTitle('Cozinha / Sushiman');
    setPassword(generateProvisionalPassword());
    setFreelancerId(prefill?.freelancerId || '');
    setCanAccessFinancial(false);
    setPerms({ ...DEFAULT_EMPLOYEE_PERMISSIONS });
    setModalOpen(true);
  };

  const teamPortalLink = buildTeamSuppliesPortalLink();
  const linkedFreelancerIds = new Set(users.filter((u) => u.freelancer_id).map((u) => u.freelancer_id));
  const linkedNamesLower = new Set(users.map((u) => u.name.trim().toLowerCase()));
  const unlinkedFreelancers = freelancers.filter(
    (f) => f.is_active && !linkedFreelancerIds.has(f.id) && !linkedNamesLower.has(f.name.trim().toLowerCase())
  );

  const openEdit = (u: SystemUserProfile) => {
    setEditingUser(u);
    setName(u.name);
    setEmail(u.email);
    setPhone(u.phone || '');
    setRoleTitle(u.role_title || 'Funcionário');
    setPassword('');
    setFreelancerId(u.freelancer_id || '');
    setCanAccessFinancial(Boolean(u.can_access_financial));
    setPerms(u.is_owner ? { ...DEFAULT_OWNER_PERMISSIONS } : { ...DEFAULT_EMPLOYEE_PERMISSIONS, ...(u.permissions || {}) });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      if (editingUser) {
        const { error } = await supabase.rpc('supply_update_employee', {
          p_session_token: currentUser.session_token,
          p_target_user_id: editingUser.id,
          p_name: name.trim(),
          p_email: email.trim().toLowerCase(),
          p_phone: phone.trim() || null,
          p_role_title: roleTitle.trim() || 'Funcionário',
          p_can_access_financial: canAccessFinancial,
          p_new_password: password.trim() || null,
          p_permissions: editingUser.is_owner ? null : perms,
          p_freelancer_id: freelancerId || null
        });
        if (error) throw error;
      } else {
        const cleanPwd = password.trim();
        const { data, error } = await supabase.rpc('supply_create_employee', {
          p_session_token: currentUser.session_token,
          p_name: name.trim(),
          p_email: email.trim() ? email.trim().toLowerCase() : null,
          p_phone: phone.trim() || null,
          p_role_title: roleTitle.trim() || 'Funcionário',
          p_password: cleanPwd,
          p_can_access_financial: canAccessFinancial,
          p_permissions: perms,
          p_freelancer_id: freelancerId || null
        });
        if (error) throw error;
        setCreatedCredentials({
          name: name.trim(),
          email: data?.email || email.trim().toLowerCase(),
          password: cleanPwd,
          inviteCode: data?.invite_code,
          accessLink: buildPersonalSupplyLink(data?.access_link_token)
        });
      }
      setModalOpen(false);
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao salvar usuário.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPwdUser || newResetPwd.trim().length < 4) return;
    setIsSaving(true);
    try {
      const { error } = await supabase.rpc('supply_update_employee', {
        p_session_token: currentUser.session_token,
        p_target_user_id: resetPwdUser.id,
        p_name: resetPwdUser.name,
        p_email: resetPwdUser.email,
        p_phone: resetPwdUser.phone || null,
        p_role_title: resetPwdUser.role_title,
        p_can_access_financial: resetPwdUser.can_access_financial,
        p_new_password: newResetPwd.trim(),
        p_permissions: null,
        p_freelancer_id: resetPwdUser.freelancer_id || null
      });
      if (error) throw error;
      setCreatedCredentials({
        name: resetPwdUser.name,
        email: resetPwdUser.email,
        password: newResetPwd.trim()
      });
      setResetPwdUser(null);
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao redefinir senha.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleChangeStatus = async (u: SystemUserProfile, status: 'active' | 'blocked' | 'inactive' | 'deleted') => {
    const msgs: Record<string, string> = {
      blocked: `Deseja bloquear temporariamente a conta de "${u.name}"? Sessões abertas serão encerradas.`,
      active: `Deseja reativar a conta de "${u.name}"?`,
      inactive: `Deseja desativar a conta de "${u.name}"?`,
      deleted: `Deseja excluir a conta de "${u.name}"? O histórico de ações será preservado e identificado como funcionário removido.`
    };
    if (!confirm(msgs[status])) return;
    try {
      const { error } = await supabase.rpc('supply_set_account_status', {
        p_session_token: currentUser.session_token,
        p_target_user_id: u.id,
        p_status: status
      });
      if (error) throw error;
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao alterar status da conta.');
    }
  };

  const handleRevokeSessions = async (u: SystemUserProfile) => {
    if (!confirm(`Encerrar todas as sessões abertas de "${u.name}"?`)) return;
    try {
      const { data, error } = await supabase.rpc('supply_revoke_user_sessions', {
        p_session_token: currentUser.session_token,
        p_target_user_id: u.id
      });
      if (error) throw error;
      alert(`${data} sessão(ões) encerrada(s).`);
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao encerrar sessões.');
    }
  };

  const handleRegenerateLink = async (u: SystemUserProfile) => {
    if (!confirm(`Deseja gerar um NOVO link individual para "${u.name}"? O link antigo deixará de funcionar imediatamente.`)) return;
    try {
      const { error } = await supabase.rpc('supply_regenerate_access_link', {
        p_session_token: currentUser.session_token,
        p_target_user_id: u.id
      });
      if (error) throw error;
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao gerar novo link.');
    }
  };

  const handleCopyPersonalLink = async (u: SystemUserProfile) => {
    const link = buildPersonalSupplyLink(u.access_link_token);
    if (!link) return;
    await navigator.clipboard.writeText(link);
    setCopiedUserLinkId(u.id);
    setTimeout(() => setCopiedUserLinkId(null), 2200);
  };

  const handleSendWhatsAppLink = (u: SystemUserProfile) => {
    const link = buildPersonalSupplyLink(u.access_link_token);
    if (!link) return;
    const msg = `Olá, *${u.name}*! 🍣\n\nEste é o seu *link individual* para entrar direto no *Controle de Insumos da Umami Zen* e avisar quando algum produto estiver faltando:\n\n🔗 ${link}\n\nSalve na tela inicial do seu celular!`;
    const cleanPhone = (u.phone || '').replace(/\D/g, '');
    const phoneParam = cleanPhone.length >= 10
      ? (cleanPhone.startsWith('55') ? cleanPhone : `55${cleanPhone}`)
      : '';
    const waUrl = phoneParam
      ? `https://wa.me/${phoneParam}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h3 style={{ fontSize: '1.1rem', color: '#F8FAFC', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Users size={20} color="#34D399" />
            Funcionários e Permissões
          </h3>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
            Contas integradas ao login único da UMAMI ZEN. Gerencie acessos, senhas provisórias, sessões e permissões granulares.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
            <input type="checkbox" checked={showDeleted} onChange={(e) => setShowDeleted(e.target.checked)} />
            Mostrar removidos
          </label>
          <button type="button" className="btn btn-primary" onClick={() => openCreate()}>
            <Plus size={18} />
            <span>Nova Conta / Funcionário</span>
          </button>
        </div>
      </div>

      {/* Link Geral de Acesso dos Funcionários */}
      <div className="card" style={{ borderLeft: '4px solid #F59E0B', backgroundColor: 'rgba(245, 158, 11, 0.05)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ flex: '1 1 300px' }}>
            <div style={{ fontWeight: 700, fontSize: '1rem', color: '#FBBF24', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Link2 size={18} />
              <span>Link de Acesso dos Funcionários (Portal da Equipe)</span>
            </div>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
              Envie este link para seus funcionários entrarem diretamente no <strong>Controle de Insumos</strong> pelo celular (ou use o link individual exclusivo dentro do cartão de cada pessoa abaixo).
            </p>
            <div style={{
              marginTop: '8px',
              padding: '8px 10px',
              borderRadius: '8px',
              backgroundColor: 'rgba(15, 23, 42, 0.75)',
              border: '1px solid var(--border-color)',
              color: '#38BDF8',
              fontSize: '0.82rem',
              fontFamily: 'monospace',
              wordBreak: 'break-all'
            }}>
              {teamPortalLink}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`btn ${copiedTeamLink ? 'btn-success' : 'btn-gold'}`}
              onClick={async () => {
                await navigator.clipboard.writeText(teamPortalLink);
                setCopiedTeamLink(true);
                setTimeout(() => setCopiedTeamLink(false), 2500);
              }}
            >
              {copiedTeamLink ? <Check size={16} /> : <Copy size={16} />}
              <span>{copiedTeamLink ? 'Link Copiado!' : 'Copiar Link'}</span>
            </button>
            <button
              type="button"
              className="btn btn-success"
              onClick={() => {
                const msg = `🍣 *UMAMI ZEN — CONTROLE DE INSUMOS*\n\nAcesse por este link para selecionar seu nome e avisar quando algum produto estiver faltando:\n\n🔗 ${teamPortalLink}`;
                window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
              }}
            >
              <Send size={16} />
              <span>Enviar no WhatsApp</span>
            </button>
          </div>
        </div>
      </div>

      {/* Atalho para importar Freelancers já cadastrados no sistema */}
      {unlinkedFreelancers.length > 0 && (
        <div className="card" style={{ padding: '14px 16px' }}>
          <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#F8FAFC', marginBottom: '8px' }}>
            ⚡ Liberar acesso rápido para funcionários/freelancers já cadastrados no sistema:
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {unlinkedFreelancers.map((f) => (
              <button
                key={f.id}
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => openCreate({ name: f.name, phone: f.phone || '', freelancerId: f.id })}
              >
                <Plus size={14} color="#34D399" />
                <span>Criar Acesso & Link para {f.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Created / Reset Credentials Helper Card */}
      {createdCredentials && (
        <div style={{
          backgroundColor: 'rgba(16, 185, 129, 0.12)',
          border: '1px solid rgba(16, 185, 129, 0.4)',
          borderRadius: '12px',
          padding: '14px 16px'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
            <strong style={{ color: '#34D399' }}>✅ Dados de Acesso Prontos ({createdCredentials.name})</strong>
            <button type="button" onClick={() => setCreatedCredentials(null)} style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer' }}>
              <X size={16} />
            </button>
          </div>
          <div style={{ fontSize: '0.84rem', color: '#F8FAFC', marginBottom: '10px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div>Link Geral: <code>{window.location.origin}</code> • E-mail: <strong>{createdCredentials.email}</strong> • Senha provisória: <strong>{createdCredentials.password}</strong></div>
            {createdCredentials.accessLink && (
              <div>
                Link Individual (acesso direto): <code style={{ color: '#38BDF8', wordBreak: 'break-all' }}>{createdCredentials.accessLink}</code>
              </div>
            )}
          </div>
          <button
            type="button"
            className="btn btn-success btn-sm"
            onClick={async () => {
              const txt = createdCredentials.accessLink
                ? `Olá ${createdCredentials.name}! Seu link direto do Controle de Insumos Umami Zen:\n${createdCredentials.accessLink}\n\n(Ou entre com E-mail: ${createdCredentials.email} / Senha: ${createdCredentials.password})`
                : `Acesso Umami Zen:\nSite: ${window.location.origin}\nE-mail: ${createdCredentials.email}\nSenha provisória: ${createdCredentials.password}`;
              await navigator.clipboard.writeText(txt);
              setCopiedCreds(true);
              setTimeout(() => setCopiedCreds(false), 2000);
            }}
          >
            {copiedCreds ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedCreds ? 'Copiado!' : 'Copiar Convite de Acesso'}</span>
          </button>
        </div>
      )}

      {/* Users Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '12px' }}>
        {visibleUsers.map((u) => {
          const permCount = Object.values(u.permissions || {}).filter(Boolean).length;
          const statusBadge =
            u.account_status === 'active' ? { cls: 'badge-success', lbl: 'Ativo' } :
            u.account_status === 'blocked' ? { cls: 'badge-warning', lbl: 'Bloqueado' } :
            u.account_status === 'inactive' ? { cls: 'badge-neutral', lbl: 'Desativado' } :
            { cls: 'badge-danger', lbl: 'Removido (Histórico Pres.)' };

          return (
            <div key={u.id} className="card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px', opacity: u.account_status === 'active' ? 1 : 0.72 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '1.05rem', color: '#F8FAFC' }}>{u.name}</strong>
                    {u.is_owner && <span className="badge badge-warning">Proprietário</span>}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#38BDF8', fontWeight: 600 }}>{u.role_title}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px' }}>{u.email}</div>
                  {u.phone && <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Tel: {u.phone}</div>}
                </div>
                <span className={`badge ${statusBadge.cls}`}>{statusBadge.lbl}</span>
              </div>

              <div style={{ backgroundColor: 'var(--bg-input)', padding: '10px', borderRadius: '8px', fontSize: '0.76rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                <div>Último acesso: <strong style={{ color: '#E2E8F0' }}>{formatDateTimeSP(u.last_seen_at || u.last_login_at)}</strong></div>
                <div>Sessões abertas: <strong style={{ color: '#E2E8F0' }}>{u.open_sessions_count || 0}</strong> • Permissões: <strong>{u.is_owner ? '15/15 (Total)' : `${permCount}/15`}</strong></div>
                <div>Painel Financeiro: <strong>{u.is_owner || u.can_access_financial ? 'Autorizado' : 'Restrito (Somente Insumos)'}</strong></div>
              </div>

              {/* Link Individual por Pessoa */}
              {u.access_link_token && u.account_status === 'active' && (
                <div style={{
                  backgroundColor: 'rgba(56, 189, 248, 0.07)',
                  border: '1px solid rgba(56, 189, 248, 0.25)',
                  borderRadius: '8px',
                  padding: '10px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#38BDF8', display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <Link2 size={14} /> Link Individual de {u.name.split(' ')[0]}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ padding: '3px 8px', fontSize: '0.7rem' }}
                      onClick={() => handleRegenerateLink(u)}
                      title="Gerar novo link (revoga o link atual)"
                    >
                      <RefreshCw size={12} /> Renovar
                    </button>
                  </div>
                  <div style={{
                    fontSize: '0.7rem',
                    color: '#94A3B8',
                    backgroundColor: 'rgba(15, 23, 42, 0.7)',
                    padding: '6px 8px',
                    borderRadius: '6px',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }} title={buildPersonalSupplyLink(u.access_link_token)}>
                    {buildPersonalSupplyLink(u.access_link_token)}
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${copiedUserLinkId === u.id ? 'btn-success' : 'btn-secondary'}`}
                      style={{ flex: 1 }}
                      onClick={() => handleCopyPersonalLink(u)}
                    >
                      {copiedUserLinkId === u.id ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedUserLinkId === u.id ? 'Link Copiado!' : 'Copiar Link'}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-success btn-sm"
                      style={{ flex: 1 }}
                      onClick={() => handleSendWhatsAppLink(u)}
                    >
                      <Send size={13} />
                      <span>WhatsApp</span>
                    </button>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(u)}>
                  <Edit3 size={14} /> Editar / Permissões
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setResetPwdUser(u); setNewResetPwd(generateProvisionalPassword()); }}>
                  <KeyRound size={14} /> Senha
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => onViewUserHistory(u.name)} title="Consultar ações realizadas">
                  <History size={14} /> Ações
                </button>
                {(u.open_sessions_count || 0) > 0 && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleRevokeSessions(u)} title="Encerrar sessões abertas">
                    <LogOut size={14} /> Encerrar Sessões
                  </button>
                )}

                {!u.is_owner && u.id !== currentUser.id && (
                  <>
                    {u.account_status === 'active' ? (
                      <>
                        <button type="button" className="btn btn-secondary btn-sm" style={{ color: '#FBBF24' }} onClick={() => handleChangeStatus(u, 'blocked')}>
                          <Lock size={14} /> Bloquear
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleChangeStatus(u, 'inactive')}>
                          <Power size={14} /> Desativar
                        </button>
                      </>
                    ) : (
                      <button type="button" className="btn btn-success btn-sm" onClick={() => handleChangeStatus(u, 'active')}>
                        <Unlock size={14} /> Reativar
                      </button>
                    )}

                    {u.account_status !== 'deleted' && (
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => handleChangeStatus(u, 'deleted')} title="Excluir logicamente mantendo histórico">
                        <Trash2 size={14} />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal Criar / Editar Funcionário & Permissões */}
      {modalOpen && (
        <div className="modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="modal-content" style={{ maxWidth: '680px', maxHeight: '90vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ fontSize: '1.2rem', color: '#F8FAFC', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Shield size={20} color="#38BDF8" />
                {editingUser ? `Editar Conta: ${editingUser.name}` : 'Criar Nova Conta de Funcionário'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label className="form-label">Nome Completo *</label>
                  <input type="text" className="input" value={name} onChange={(e) => setName(e.target.value)} required />
                </div>
                <div>
                  <label className="form-label">Cargo / Função *</label>
                  <input type="text" className="input" value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} placeholder="Ex: Sushiman, Auxiliar..." required />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label className="form-label">E-mail (Opcional — pode entrar só com Nome + Senha)</label>
                  <input
                    type="email"
                    className="input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Opcional"
                    required={Boolean(editingUser)}
                  />
                </div>
                <div>
                  <label className="form-label">Telefone / WhatsApp</label>
                  <input type="text" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(35) 99999-9999" />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label className="form-label">{editingUser ? 'Nova Senha (deixe em branco para manter)' : 'Senha Provisória *'}</label>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <input
                      type="text"
                      className="input"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required={!editingUser}
                      minLength={editingUser && !password ? undefined : 4}
                      placeholder={editingUser ? 'Opcional' : 'Mín. 4 caracteres'}
                    />
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPassword(generateProvisionalPassword())}>
                      Gerar
                    </button>
                  </div>
                </div>

                <div>
                  <label className="form-label">Vincular Freelancer Existente (Opcional)</label>
                  <select className="select" value={freelancerId} onChange={(e) => setFreelancerId(e.target.value)}>
                    <option value="">Sem vínculo</option>
                    {freelancers.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                </div>
              </div>

              {!editingUser?.is_owner && (
                <>
                  <label style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    backgroundColor: 'rgba(245, 158, 11, 0.08)',
                    border: '1px solid rgba(245, 158, 11, 0.25)',
                    fontSize: '0.84rem',
                    cursor: 'pointer'
                  }}>
                    <input
                      type="checkbox"
                      checked={canAccessFinancial}
                      onChange={(e) => setCanAccessFinancial(e.target.checked)}
                    />
                    <span>Permitir acesso também ao Painel Financeiro e Administrativo completo</span>
                  </label>

                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '6px' }}>
                      <label className="form-label" style={{ margin: 0 }}>Permissões no Controle de Insumos (15 controles):</label>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPerms({ ...DEFAULT_EMPLOYEE_PERMISSIONS })}>
                          Padrão Cozinha
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPerms({ ...DEFAULT_OWNER_PERMISSIONS, can_access_settings: false })}>
                          Comprador / Gerente
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPerms({ ...DEFAULT_OWNER_PERMISSIONS })}>
                          Marcar Todas
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '8px', backgroundColor: 'var(--bg-input)', padding: '12px', borderRadius: '10px' }}>
                      {PERMISSION_LABELS.map((p) => (
                        <label key={p.key} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', cursor: 'pointer', color: '#E2E8F0' }}>
                          <input
                            type="checkbox"
                            checked={Boolean(perms[p.key])}
                            onChange={(e) => setPerms((prev) => ({ ...prev, [p.key]: e.target.checked }))}
                            style={{ width: '15px', height: '15px', accentColor: '#38BDF8' }}
                          />
                          <span>{p.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancelar</button>
                <button type="submit" className="btn btn-primary" disabled={isSaving}>
                  {isSaving ? 'Salvando...' : editingUser ? 'Salvar Alterações' : 'Criar Conta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Redefinir Senha */}
      {resetPwdUser && (
        <div className="modal-overlay" onClick={() => setResetPwdUser(null)}>
          <div className="modal-content" style={{ maxWidth: '400px' }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ fontSize: '1.1rem', color: '#F8FAFC', marginBottom: '12px' }}>
              Redefinir Senha: {resetPwdUser.name}
            </h3>
            <form onSubmit={handleResetPasswordSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <input
                type="text"
                className="input"
                value={newResetPwd}
                onChange={(e) => setNewResetPwd(e.target.value)}
                minLength={4}
                required
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setResetPwdUser(null)}>Cancelar</button>
                <button type="submit" className="btn btn-primary" disabled={isSaving}>Salvar Nova Senha</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
