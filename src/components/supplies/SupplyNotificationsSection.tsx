import React, { useState } from 'react';
import {
  Bell,
  Smartphone,
  Laptop,
  Send,
  Trash2,
  Edit3,
  Clock,
  CheckCircle2,
  AlertCircle,
  Save,
  Plus,
  X,
  RefreshCw
} from 'lucide-react';
import {
  SystemUserProfile,
  SupplyPushDevice,
  SupplyNotificationSettings,
  SupplyNotificationLog
} from '../../types';
import { AuthUser } from '../../lib/auth';
import { supabase } from '../../lib/supabase';
import {
  registerOrSyncCurrentDevice,
  detectDeviceMetadata,
  getBrowserNotificationPermission,
  getOrCreateDeviceFingerprint
} from '../../lib/pushNotifications';
import { formatDateTimeSP } from './supplyConstants';

interface Props {
  currentUser: AuthUser;
  users: SystemUserProfile[];
  devices: SupplyPushDevice[];
  settings: SupplyNotificationSettings;
  logs: SupplyNotificationLog[];
  onRefresh: () => void;
}

const WEEK_DAYS = [
  { val: 0, lbl: 'Dom' },
  { val: 1, lbl: 'Seg' },
  { val: 2, lbl: 'Ter' },
  { val: 3, lbl: 'Qua' },
  { val: 4, lbl: 'Qui' },
  { val: 5, lbl: 'Sex' },
  { val: 6, lbl: 'Sáb' }
];

export const SupplyNotificationsSection: React.FC<Props> = ({
  currentUser,
  users,
  devices,
  settings,
  logs,
  onRefresh
}) => {
  const isAdmin = currentUser.is_owner || currentUser.permissions.can_access_settings;
  const deviceMeta = detectDeviceMetadata();
  const currentFp = getOrCreateDeviceFingerprint();
  const currentBrowserPerm = getBrowserNotificationPermission();

  const [cfg, setCfg] = useState<SupplyNotificationSettings>(settings);
  const [recipientMap, setRecipientMap] = useState<Record<string, boolean>>(() => {
    const m: Record<string, boolean> = {};
    users.forEach((u) => { m[u.id] = Boolean(u.notification_enabled); });
    return m;
  });
  const [newHourInput, setNewHourInput] = useState('14:00');
  const [customDeviceName, setCustomDeviceName] = useState('');
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  React.useEffect(() => {
    setCfg(settings);
  }, [settings]);

  React.useEffect(() => {
    const m: Record<string, boolean> = {};
    users.forEach((u) => { m[u.id] = Boolean(u.notification_enabled); });
    setRecipientMap(m);
  }, [users]);

  const currentDeviceRecord = devices.find((d) => d.user_id === currentUser.id && d.device_fingerprint === currentFp);

  const handleAuthorizeCurrentDevice = async () => {
    setIsBusy(true);
    setStatusFeedback(null);
    try {
      const res = await registerOrSyncCurrentDevice(currentUser.session_token, {
        requestPermission: true,
        customName: customDeviceName.trim() || undefined,
        userName: currentUser.name
      });
      if (res.error) {
        setStatusFeedback(`⚠️ ${res.error}`);
      } else if (res.permissionStatus === 'granted' && res.hasSubscription) {
        setStatusFeedback('✅ Este aparelho foi autorizado e inscrito para receber notificações push reais!');
      } else if (res.permissionStatus === 'denied') {
        setStatusFeedback('❌ Permissão de notificação bloqueada no navegador/aparelho. Habilite nos ajustes.');
      } else {
        setStatusFeedback('Aparelho registrado. Verifique a permissão de notificação do navegador.');
      }
      onRefresh();
    } catch (err: any) {
      setStatusFeedback(`Erro: ${err?.message || 'Falha ao registrar aparelho.'}`);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveGlobalConfig = async () => {
    if (!isAdmin) return;
    setIsBusy(true);
    try {
      const recipientsPayload = Object.entries(recipientMap).map(([user_id, is_enabled]) => ({ user_id, is_enabled }));
      const { error } = await supabase.rpc('supply_update_notification_config', {
        p_session_token: currentUser.session_token,
        p_settings: cfg,
        p_recipients: recipientsPayload
      });
      if (error) throw error;
      setStatusFeedback('✅ Configurações e destinatários salvos no servidor!');
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao salvar configurações.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleToggleDevice = async (dev: SupplyPushDevice, patch: { is_active?: boolean; is_selected_recipient?: boolean }) => {
    try {
      const { error } = await supabase.rpc('supply_manage_push_device', {
        p_session_token: currentUser.session_token,
        p_device_id: dev.id,
        p_is_active: patch.is_active ?? null,
        p_is_selected_recipient: patch.is_selected_recipient ?? null
      });
      if (error) throw error;
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao atualizar aparelho.');
    }
  };

  const handleRenameDevice = async (dev: SupplyPushDevice) => {
    const newName = prompt('Novo nome amigável para este aparelho:', dev.device_name);
    if (!newName || !newName.trim()) return;
    try {
      const { error } = await supabase.rpc('supply_manage_push_device', {
        p_session_token: currentUser.session_token,
        p_device_id: dev.id,
        p_device_name: newName.trim()
      });
      if (error) throw error;
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao renomear aparelho.');
    }
  };

  const handleDeleteDevice = async (dev: SupplyPushDevice) => {
    if (!confirm(`Remover o aparelho "${dev.device_name}" da conta ${dev.user_name}?`)) return;
    try {
      const { error } = await supabase.rpc('supply_manage_push_device', {
        p_session_token: currentUser.session_token,
        p_device_id: dev.id,
        p_delete: true
      });
      if (error) throw error;
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao remover aparelho.');
    }
  };

  const handleSendTest = async (targetUserId?: string, targetDeviceId?: string) => {
    setIsBusy(true);
    setStatusFeedback(null);
    try {
      const { data, error } = await supabase.functions.invoke('supply-push-dispatcher', {
        body: {
          action: 'send_test',
          session_token: currentUser.session_token,
          target_user_id: targetUserId || null,
          target_device_id: targetDeviceId || null
        }
      });
      if (error) throw error;
      if (data?.eligibleCount === 0) {
        setStatusFeedback('⚠️ Nenhum aparelho autorizado/selecionado encontrado para o envio de teste.');
      } else {
        setStatusFeedback(`🔔 Teste disparado: ${data.sentCount} enviado(s) com sucesso, ${data.failedCount} falha(s). Consulte o histórico abaixo.`);
      }
      onRefresh();
    } catch (err: any) {
      setStatusFeedback(`❌ Erro ao disparar teste: ${err?.message || 'Falha na requisição'}`);
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunCronNow = async () => {
    setIsBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('supply-push-dispatcher', {
        body: { action: 'cron_reminders', session_token: currentUser.session_token, ignoreScheduleForTest: false }
      });
      if (error) throw error;
      if (data?.skipped) {
        setStatusFeedback(`⏰ Verificação do servidor: aguardando janela/regra (${data.reason}).`);
      } else {
        setStatusFeedback(`⏰ Lembretes processados: ${data.itemsReminded} item(ns), ${data.sentCount} push enviado(s).`);
      }
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Erro ao executar verificação.');
    } finally {
      setIsBusy(false);
    }
  };

  const activeUsers = users.filter((u) => u.account_status === 'active');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* Current Device Registration & iOS Guide */}
      <div className="card" style={{ borderLeft: '4px solid #38BDF8' }}>
        <div className="card-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {deviceMeta.deviceType === 'desktop' ? <Laptop size={20} color="#38BDF8" /> : <Smartphone size={20} color="#38BDF8" />}
            Este Aparelho ({currentDeviceRecord?.device_name || deviceMeta.suggestedName})
          </span>
          <span className={`badge ${currentBrowserPerm === 'granted' && currentDeviceRecord?.has_push_subscription ? 'badge-success' : currentBrowserPerm === 'denied' ? 'badge-danger' : 'badge-warning'}`}>
            {currentBrowserPerm === 'granted' && currentDeviceRecord?.has_push_subscription
              ? 'Push Ativo'
              : currentBrowserPerm === 'denied'
              ? 'Bloqueado'
              : currentBrowserPerm === 'unsupported'
              ? 'Não suportado'
              : 'Aguardando Autorização'}
          </span>
        </div>

        {/* Alerta específico para iPhone (iOS PWA) */}
        {deviceMeta.isIOS && !deviceMeta.isStandalonePWA && (
          <div style={{
            backgroundColor: 'rgba(245, 158, 11, 0.14)',
            border: '1px solid rgba(245, 158, 11, 0.45)',
            borderRadius: '10px',
            padding: '12px 14px',
            marginBottom: '12px',
            fontSize: '0.84rem',
            color: '#FDE68A'
          }}>
            <strong>📱 Instruções obrigatórias para iPhone (iOS):</strong>
            <ol style={{ paddingLeft: '18px', marginTop: '6px', lineHeight: 1.6 }}>
              <li>Toque no botão <strong>Compartilhar</strong> do Safari e escolha <strong>"Adicionar à Tela de Início"</strong> (utilizando esta mesma PWA Umami Zen).</li>
              <li>Feche o Safari e abra o aplicativo diretamente pelo ícone da Tela de Início.</li>
              <li>Entre na conta correta e toque em <strong>"Autorizar Notificações neste Aparelho"</strong>.</li>
              <li>Mantenha as notificações ativadas em <strong>Ajustes do iPhone → Notificações → Umami Zen</strong>.</li>
            </ol>
          </div>
        )}

        {/* Alerta caso permissão negada */}
        {currentBrowserPerm === 'denied' && (
          <div style={{
            backgroundColor: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            borderRadius: '10px',
            padding: '12px 14px',
            marginBottom: '12px',
            fontSize: '0.84rem',
            color: '#FCA5A5'
          }}>
            <strong>⚠️ Permissão de notificações bloqueada neste aparelho:</strong>
            <div style={{ marginTop: '4px' }}>
              Para reativar, clique no ícone de cadeado/ajustes ao lado da URL do navegador (ou em Ajustes do celular → Notificações) e altere para <strong>"Permitir"</strong>. Em seguida, clique novamente no botão abaixo.
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            className="input"
            style={{ maxWidth: '280px' }}
            placeholder={`Nome do aparelho (ex: iPhone do ${currentUser.name.split(' ')[0]})`}
            value={customDeviceName}
            onChange={(e) => setCustomDeviceName(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={isBusy}
            onClick={handleAuthorizeCurrentDevice}
          >
            <Bell size={16} />
            <span>{currentDeviceRecord?.has_push_subscription ? 'Atualizar / Reautorizar Aparelho' : 'Autorizar Notificações neste Aparelho'}</span>
          </button>
        </div>

        {statusFeedback && (
          <div style={{ marginTop: '12px', padding: '10px 12px', borderRadius: '8px', backgroundColor: 'rgba(255,255,255,0.05)', fontSize: '0.85rem', color: '#F8FAFC' }}>
            {statusFeedback}
          </div>
        )}
      </div>

      {/* Admin Controls */}
      {isAdmin && (
        <>
          {/* 1. Contas Destinatárias e Seleção de Aparelhos */}
          <div className="card">
            <div className="card-title">
              <span>Destinatários Seletivos (Contas e Aparelhos)</span>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-gold btn-sm" disabled={isBusy} onClick={() => handleSendTest()}>
                  <Send size={14} /> Enviar Teste aos Selecionados
                </button>
                <button type="button" className="btn btn-primary btn-sm" disabled={isBusy} onClick={handleSaveGlobalConfig}>
                  <Save size={14} /> Salvar Seleção
                </button>
              </div>
            </div>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '14px' }}>
              As notificações são enviadas <strong>somente</strong> para as contas marcadas abaixo e <strong>somente</strong> nos aparelhos autorizados selecionados de cada conta.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {activeUsers.map((u) => {
                const userEnabled = Boolean(recipientMap[u.id]);
                const userDevices = devices.filter((d) => d.user_id === u.id);
                const canReceivePerm = u.is_owner || u.permissions?.can_receive_notifications;

                return (
                  <div
                    key={u.id}
                    style={{
                      padding: '14px',
                      borderRadius: '10px',
                      backgroundColor: 'var(--bg-input)',
                      border: `1px solid ${userEnabled ? 'rgba(16, 185, 129, 0.4)' : 'var(--border-color)'}`
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontSize: '0.96rem', fontWeight: 700, color: '#F8FAFC' }}>
                        <input
                          type="checkbox"
                          checked={userEnabled}
                          disabled={!canReceivePerm}
                          onChange={(e) => setRecipientMap((prev) => ({ ...prev, [u.id]: e.target.checked }))}
                          style={{ width: '18px', height: '18px', accentColor: '#10B981' }}
                        />
                        <span>{u.name}</span>
                        <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', fontWeight: 400 }}>({u.role_title})</span>
                      </label>

                      {!canReceivePerm && (
                        <span className="badge badge-neutral">Sem permissão de notificações</span>
                      )}
                    </div>

                    {/* Aparelhos desta conta */}
                    <div style={{ marginTop: '10px', paddingLeft: '28px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {userDevices.length === 0 ? (
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          Nenhum aparelho registrado nesta conta ainda. Acesse o sistema no celular/PC desejado e autorize.
                        </div>
                      ) : (
                        userDevices.map((dev) => (
                          <div
                            key={dev.id}
                            style={{
                              padding: '8px 10px',
                              borderRadius: '8px',
                              backgroundColor: 'rgba(15, 23, 42, 0.7)',
                              border: '1px solid var(--border-color)',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              flexWrap: 'wrap',
                              gap: '8px'
                            }}
                          >
                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.84rem', color: '#E2E8F0' }}>
                              <input
                                type="checkbox"
                                checked={dev.is_selected_recipient}
                                onChange={(e) => handleToggleDevice(dev, { is_selected_recipient: e.target.checked })}
                                style={{ width: '16px', height: '16px', accentColor: '#38BDF8' }}
                              />
                              <span>{dev.device_name}</span>
                              {dev.has_push_subscription && dev.permission_status === 'granted' ? (
                                <CheckCircle2 size={14} color="#10B981" />
                              ) : (
                                <AlertCircle size={14} color="#F59E0B" />
                              )}
                              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                ({dev.has_push_subscription && dev.permission_status === 'granted'
                                  ? 'Push Ativo'
                                  : dev.permission_status === 'granted'
                                  ? 'Sem inscrição push ativa'
                                  : dev.permission_status === 'denied'
                                  ? 'Bloqueado'
                                  : dev.permission_status}) • Reg: {formatDateTimeSP(dev.authorized_at)}
                              </span>
                            </label>

                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                title="Enviar teste para este aparelho"
                                onClick={() => handleSendTest(u.id, dev.id)}
                              >
                                <Send size={13} /> Testar
                              </button>
                              <button
                                type="button"
                                className={`btn btn-sm ${dev.is_active ? 'btn-success' : 'btn-secondary'}`}
                                onClick={() => handleToggleDevice(dev, { is_active: !dev.is_active })}
                              >
                                {dev.is_active ? 'Ativo' : 'Pausado'}
                              </button>
                              <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleRenameDevice(dev)} title="Renomear aparelho">
                                <Edit3 size={13} />
                              </button>
                              <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteDevice(dev)} title="Remover aparelho">
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. Agendamento de Lembretes Recorrentes no Servidor (America/Sao_Paulo) */}
          <div className="card">
            <div className="card-title">
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Clock size={20} color="#F59E0B" />
                Lembretes Recorrentes no Servidor (Fuso: America/Sao_Paulo)
              </span>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary btn-sm" disabled={isBusy} onClick={handleSaveGlobalConfig}>
                  <Save size={14} /> Salvar
                </button>
                <button type="button" className="btn btn-secondary btn-sm" disabled={isBusy} onClick={handleRunCronNow}>
                  <RefreshCw size={14} /> Verificar Lembretes Agora
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontSize: '0.92rem', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={cfg.notifications_enabled}
                  onChange={(e) => setCfg((p) => ({ ...p, notifications_enabled: e.target.checked }))}
                  style={{ width: '18px', height: '18px', accentColor: '#10B981' }}
                />
                <span>Ativar notificações push e lembretes automáticos pelo servidor (mesmo com aplicativo fechado)</span>
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                <div>
                  <label className="form-label">Modo de Lembretes</label>
                  <select
                    className="select"
                    value={cfg.use_specific_hours ? 'specific' : 'interval'}
                    onChange={(e) => setCfg((p) => ({ ...p, use_specific_hours: e.target.value === 'specific' }))}
                  >
                    <option value="interval">A cada intervalo de horas (1h, 2h, 3h ou 4h)</option>
                    <option value="specific">Em horários específicos do dia</option>
                  </select>
                </div>

                {!cfg.use_specific_hours ? (
                  <div>
                    <label className="form-label">Repetir a cada</label>
                    <select
                      className="select"
                      value={cfg.reminder_interval_hours}
                      onChange={(e) => setCfg((p) => ({ ...p, reminder_interval_hours: Number(e.target.value) as 1 | 2 | 3 | 4 }))}
                    >
                      <option value={1}>A cada 1 hora</option>
                      <option value={2}>A cada 2 horas</option>
                      <option value={3}>A cada 3 horas</option>
                      <option value={4}>A cada 4 horas</option>
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="form-label">Horários Específicos (America/Sao_Paulo)</label>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '6px' }}>
                      {(cfg.specific_hours || []).map((hr) => (
                        <span key={hr} className="badge badge-info" style={{ gap: '6px' }}>
                          {hr}
                          <button
                            type="button"
                            style={{ background: 'none', border: 'none', color: '#FB7185', cursor: 'pointer' }}
                            onClick={() => setCfg((p) => ({ ...p, specific_hours: p.specific_hours.filter((x) => x !== hr) }))}
                          >
                            <X size={12} />
                          </button>
                        </span>
                      ))}
                    </div>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <input type="time" className="input" value={newHourInput} onChange={(e) => setNewHourInput(e.target.value)} />
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          if (newHourInput && !cfg.specific_hours.includes(newHourInput)) {
                            setCfg((p) => ({ ...p, specific_hours: [...p.specific_hours, newHourInput].sort() }));
                          }
                        }}
                      >
                        <Plus size={14} /> Add
                      </button>
                    </div>
                  </div>
                )}

                <div>
                  <label className="form-label">Aguardar antes do 1º lembrete (minutos)</label>
                  <input
                    type="number"
                    min="0"
                    className="input"
                    value={cfg.min_pending_minutes}
                    onChange={(e) => setCfg((p) => ({ ...p, min_pending_minutes: parseInt(e.target.value) || 0 }))}
                  />
                </div>
              </div>

              {/* Quiet Hours & Filters */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', backgroundColor: 'var(--bg-input)', padding: '12px', borderRadius: '10px' }}>
                <div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.84rem', fontWeight: 600, marginBottom: '8px' }}>
                    <input
                      type="checkbox"
                      checked={cfg.quiet_hours_enabled}
                      onChange={(e) => setCfg((p) => ({ ...p, quiet_hours_enabled: e.target.checked }))}
                    />
                    Período de Silêncio (Não incomodar)
                  </label>
                  {cfg.quiet_hours_enabled && (
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <input type="time" className="input" value={cfg.quiet_start} onChange={(e) => setCfg((p) => ({ ...p, quiet_start: e.target.value }))} />
                      <span>até</span>
                      <input type="time" className="input" value={cfg.quiet_end} onChange={(e) => setCfg((p) => ({ ...p, quiet_end: e.target.value }))} />
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.84rem' }}>
                    <input
                      type="checkbox"
                      checked={cfg.only_urgent}
                      onChange={(e) => setCfg((p) => ({ ...p, only_urgent: e.target.checked }))}
                    />
                    Notificar apenas itens marcados como Urgentes
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.84rem' }}>
                    <input
                      type="checkbox"
                      checked={cfg.apply_quiet_to_immediate}
                      onChange={(e) => setCfg((p) => ({ ...p, apply_quiet_to_immediate: e.target.checked }))}
                    />
                    Bloquear também notificações imediatas no silêncio
                  </label>
                </div>
              </div>

              {/* Active Days */}
              <div>
                <label className="form-label">Dias da semana ativos:</label>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {WEEK_DAYS.map((wd) => {
                    const active = (cfg.active_days || []).includes(wd.val);
                    return (
                      <button
                        key={wd.val}
                        type="button"
                        className={`btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => {
                          setCfg((p) => {
                            const has = p.active_days.includes(wd.val);
                            return { ...p, active_days: has ? p.active_days.filter((x) => x !== wd.val) : [...p.active_days, wd.val].sort() };
                          });
                        }}
                      >
                        {wd.lbl}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-primary" disabled={isBusy} onClick={handleSaveGlobalConfig}>
                  <Save size={16} /> Salvar Todas as Configurações de Notificações
                </button>
              </div>
            </div>
          </div>

          {/* 3. Histórico de Envios Recentes */}
          <div className="card">
            <div className="card-title">
              <span>Histórico de Envios Push ({logs.length})</span>
            </div>
            <div className="table-container" style={{ maxHeight: '360px', overflowY: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Horário</th>
                    <th>Tipo</th>
                    <th>Destinatário</th>
                    <th>Aparelho</th>
                    <th>Produto</th>
                    <th>Status</th>
                    <th>Retorno / Erro</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.length === 0 ? (
                    <tr><td colSpan={7} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>Nenhum envio push registrado ainda.</td></tr>
                  ) : logs.slice(0, 60).map((l) => (
                    <tr key={l.id}>
                      <td style={{ fontSize: '0.78rem' }}>{formatDateTimeSP(l.created_at)}</td>
                      <td><span className="badge badge-info">{l.notification_type}</span></td>
                      <td>{l.recipient_name || '-'}</td>
                      <td>{l.device_name || '-'}</td>
                      <td>{l.product_name || '-'}</td>
                      <td>
                        <span className={`badge ${l.status === 'sent' ? 'badge-success' : 'badge-danger'}`}>
                          {l.status === 'sent' ? 'Enviado' : 'Falhou'}
                        </span>
                      </td>
                      <td style={{ maxWidth: '260px', whiteSpace: 'normal', fontSize: '0.76rem', color: l.error_message ? '#FB7185' : 'var(--text-secondary)' }}>
                        {l.error_message || l.body}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
