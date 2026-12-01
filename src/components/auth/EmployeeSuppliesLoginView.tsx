import React, { useEffect, useState } from 'react';
import { Package, User, Lock, Eye, EyeOff, ArrowRight, AlertCircle, Mail } from 'lucide-react';
import { authService, AuthUser } from '../../lib/auth';
import { supabase } from '../../lib/supabase';

interface LoginProfile {
  id: string;
  name: string;
  role_title: string;
  is_owner: boolean;
}

interface Props {
  onLoginSuccess: (user: AuthUser) => void;
  onSwitchToAdminLogin: () => void;
}

export const EmployeeSuppliesLoginView: React.FC<Props> = ({
  onLoginSuccess,
  onSwitchToAdminLogin
}) => {
  const [profiles, setProfiles] = useState<LoginProfile[]>([]);
  const [loadingProfiles, setLoadingProfiles] = useState(true);
  const [selectedProfileId, setSelectedProfileId] = useState<string>('');
  const [useEmailMode, setUseEmailMode] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    supabase.rpc('supply_list_login_profiles').then(({ data }) => {
      if (!active) return;
      const list = Array.isArray(data) ? (data as LoginProfile[]) : [];
      setProfiles(list);
      const nonOwner = list.find((p) => !p.is_owner);
      if (nonOwner) {
        setSelectedProfileId(nonOwner.id);
      } else if (list.length > 0) {
        setSelectedProfileId(list[0].id);
      }
      setLoadingProfiles(false);
    });
    return () => { active = false; };
  }, []);

  const selectedProfile = profiles.find((p) => p.id === selectedProfileId);
  const hasEmployees = profiles.some((p) => !p.is_owner);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!password) {
      setError('Digite sua senha de acesso.');
      return;
    }
    setSubmitting(true);
    try {
      const user = useEmailMode
        ? await authService.login(email, password)
        : await authService.loginByProfileId(selectedProfileId, password);
      onLoginSuccess(user);
    } catch (err: any) {
      setError(err?.message || 'Não foi possível entrar. Verifique usuário e senha.');
      setSubmitting(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#070A11',
      backgroundImage: 'radial-gradient(circle at 50% 0%, rgba(245, 158, 11, 0.14), transparent 50%)',
      padding: '20px'
    }}>
      <div className="card" style={{ maxWidth: '460px', width: '100%', padding: '28px 24px', borderRadius: '20px' }}>
        <div style={{ textAlign: 'center', marginBottom: '22px' }}>
          <img
            src="/logo-umami-zen.png"
            alt="Umami Zen"
            style={{ width: '74px', height: '74px', borderRadius: '18px', objectFit: 'cover', margin: '0 auto 12px', border: '2px solid rgba(245, 158, 11, 0.45)' }}
          />
          <h1 style={{ fontSize: '1.5rem', color: '#F8FAFC', marginBottom: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            <Package size={22} color="#F59E0B" />
            Controle de Insumos
          </h1>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
            Portal da Equipe • Umami Zen — Selecione seu nome para entrar
          </p>
        </div>

        {error && (
          <div style={{
            marginBottom: '16px',
            padding: '12px',
            borderRadius: '10px',
            backgroundColor: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            color: '#FCA5A5',
            fontSize: '0.84rem',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <AlertCircle size={18} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {!useEmailMode ? (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <label className="form-label" style={{ margin: 0 }}>Quem está acessando?</label>
                <button
                  type="button"
                  style={{ background: 'none', border: 'none', color: '#38BDF8', fontSize: '0.76rem', cursor: 'pointer' }}
                  onClick={() => setUseEmailMode(true)}
                >
                  Usar e-mail
                </button>
              </div>

              {loadingProfiles ? (
                <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                  Carregando contas...
                </div>
              ) : (
                <>
                  {!hasEmployees && (
                    <div style={{
                      marginBottom: '10px',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      backgroundColor: 'rgba(245, 158, 11, 0.1)',
                      border: '1px solid rgba(245, 158, 11, 0.3)',
                      fontSize: '0.78rem',
                      color: '#FDE68A'
                    }}>
                      Nenhum funcionário cadastrado ainda. O proprietário pode cadastrar os funcionários em <strong>Controle de Insumos → Funcionários e Permissões</strong>.
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(135px, 1fr))', gap: '8px' }}>
                    {profiles.map((p) => {
                      const active = selectedProfileId === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setSelectedProfileId(p.id)}
                          style={{
                            padding: '10px',
                            borderRadius: '10px',
                            border: active ? '2px solid #F59E0B' : '1px solid var(--border-color)',
                            backgroundColor: active ? 'rgba(245, 158, 11, 0.14)' : 'var(--bg-input)',
                            color: '#F8FAFC',
                            textAlign: 'left',
                            cursor: 'pointer'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '0.86rem' }}>
                            <User size={14} color={active ? '#F59E0B' : '#94A3B8'} />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name.split(' ')[0]}</span>
                          </div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                            {p.role_title}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label className="form-label" style={{ margin: 0 }}>E-mail de Acesso</label>
                <button
                  type="button"
                  style={{ background: 'none', border: 'none', color: '#38BDF8', fontSize: '0.76rem', cursor: 'pointer' }}
                  onClick={() => setUseEmailMode(false)}
                >
                  Escolher pelo nome
                </button>
              </div>
              <div style={{ position: 'relative' }}>
                <Mail size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#64748B' }} />
                <input
                  type="email"
                  className="input"
                  style={{ paddingLeft: '36px' }}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu.email@exemplo.com"
                  required
                />
              </div>
            </div>
          )}

          <div>
            <label className="form-label">
              Senha {selectedProfile && !useEmailMode ? `(${selectedProfile.name})` : ''}
            </label>
            <div style={{ position: 'relative' }}>
              <Lock size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#64748B' }} />
              <input
                type={showPassword ? 'text' : 'password'}
                className="input"
                style={{ paddingLeft: '36px', paddingRight: '40px', height: '44px' }}
                placeholder="Digite sua senha..."
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer' }}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-gold"
            style={{ width: '100%', padding: '14px', fontSize: '0.95rem' }}
            disabled={submitting || (!useEmailMode && !selectedProfileId)}
          >
            <span>{submitting ? 'Entrando...' : 'Entrar no Controle de Insumos'}</span>
            <ArrowRight size={18} />
          </button>
        </form>

        <div style={{ marginTop: '18px', textAlign: 'center', borderTop: '1px solid var(--border-color)', paddingTop: '14px' }}>
          <button
            type="button"
            style={{ background: 'none', border: 'none', color: '#94A3B8', fontSize: '0.78rem', cursor: 'pointer', textDecoration: 'underline' }}
            onClick={onSwitchToAdminLogin}
          >
            Ir para login completo do sistema administrativo
          </button>
        </div>
      </div>
    </div>
  );
};
