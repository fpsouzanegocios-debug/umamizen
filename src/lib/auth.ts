import { supabase } from './supabase';
import { SupplyPermissions } from '../types';

export const DEFAULT_OWNER_PERMISSIONS: SupplyPermissions = {
  can_access_supplies: true,
  can_view_products: true,
  can_create_products: true,
  can_edit_products: true,
  can_manage_categories: true,
  can_report_missing: true,
  can_edit_quantity: true,
  can_edit_priority: true,
  can_add_notes: true,
  can_view_shopping_list: true,
  can_mark_purchased: true,
  can_confirm_received: true,
  can_view_history: true,
  can_receive_notifications: true,
  can_access_settings: true
};

export const DEFAULT_EMPLOYEE_PERMISSIONS: SupplyPermissions = {
  can_access_supplies: true,
  can_view_products: true,
  can_create_products: false,
  can_edit_products: false,
  can_manage_categories: false,
  can_report_missing: true,
  can_edit_quantity: true,
  can_edit_priority: true,
  can_add_notes: true,
  can_view_shopping_list: true,
  can_mark_purchased: false,
  can_confirm_received: false,
  can_view_history: false,
  can_receive_notifications: false,
  can_access_settings: false
};

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  phone?: string | null;
  role_title: string;
  is_owner: boolean;
  can_access_financial: boolean;
  account_status: string;
  avatarLetter: string;
  loggedAt: string;
  session_token: string;
  permissions: SupplyPermissions;
}

const STORAGE_KEY = 'sushi_gestao_session_user';

export function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Navegador Web';
  const ua = navigator.userAgent || '';
  if (/iPhone/i.test(ua)) return 'iPhone (Safari/PWA)';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Android/i.test(ua)) return 'Celular Android';
  if (/Windows/i.test(ua)) return 'Computador Windows';
  if (/Mac/i.test(ua)) return 'Mac';
  return 'Navegador Web';
}

export function buildPersonalSupplyLink(accessToken?: string | null): string {
  if (!accessToken || typeof window === 'undefined') return '';
  return `${window.location.origin}/?insumos=${encodeURIComponent(accessToken)}`;
}

export function buildTeamSuppliesPortalLink(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}/#insumos`;
}

export function isEmployeeSuppliesPortalUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const hash = (window.location.hash || '').toLowerCase();
  const search = (window.location.search || '').toLowerCase();
  return hash === '#insumos' || hash.startsWith('#insumos/') || search.includes('portal=insumos');
}

export function extractPersonalLinkTokenFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const searchParams = new URLSearchParams(window.location.search || '');
  const qToken = searchParams.get('insumos');
  if (qToken && qToken.trim()) return qToken.trim();
  const hash = window.location.hash || '';
  const match = /insumos-link=([a-zA-Z0-9_-]+)/i.exec(hash);
  return match ? match[1] : null;
}

export const authService = {
  login: async (emailInput: string, passwordInput: string): Promise<AuthUser> => {
    const cleanEmail = (emailInput || '').trim().toLowerCase();
    const cleanPassword = (passwordInput || '').trim();

    const { data, error } = await supabase.rpc('system_login', {
      p_email: cleanEmail,
      p_password: cleanPassword,
      p_device_label: detectDeviceLabel()
    });

    if (error) {
      throw new Error(error.message || 'E-mail ou senha incorretos.');
    }

    if (!data || !data.user || !data.session_token) {
      throw new Error('Resposta inválida do servidor de autenticação.');
    }

    const u = data.user;
    const perms: SupplyPermissions = u.is_owner
      ? DEFAULT_OWNER_PERMISSIONS
      : { ...DEFAULT_EMPLOYEE_PERMISSIONS, ...(data.permissions || {}) };

    const authUser: AuthUser = {
      id: u.id,
      email: u.email,
      name: u.name,
      phone: u.phone,
      role_title: u.role_title || (u.is_owner ? 'Proprietário' : 'Funcionário'),
      is_owner: Boolean(u.is_owner),
      can_access_financial: Boolean(u.is_owner || u.can_access_financial),
      account_status: u.account_status || 'active',
      avatarLetter: (u.name || 'U').charAt(0).toUpperCase(),
      loggedAt: new Date().toISOString(),
      session_token: data.session_token,
      permissions: perms
    };

    localStorage.setItem(STORAGE_KEY, JSON.stringify(authUser));
    return authUser;
  },

  loginByProfileId: async (userId: string, passwordInput: string): Promise<AuthUser> => {
    const cleanPassword = (passwordInput || '').trim();
    const { data, error } = await supabase.rpc('system_login', {
      p_email: null,
      p_password: cleanPassword,
      p_device_label: `${detectDeviceLabel()} • Portal Insumos`,
      p_user_id: userId
    });

    if (error) {
      throw new Error(error.message || 'Senha incorreta.');
    }

    if (!data || !data.user || !data.session_token) {
      throw new Error('Resposta inválida do servidor de autenticação.');
    }

    const u = data.user;
    const perms: SupplyPermissions = u.is_owner
      ? DEFAULT_OWNER_PERMISSIONS
      : { ...DEFAULT_EMPLOYEE_PERMISSIONS, ...(data.permissions || {}) };

    const authUser: AuthUser = {
      id: u.id,
      email: u.email,
      name: u.name,
      phone: u.phone,
      role_title: u.role_title || (u.is_owner ? 'Proprietário' : 'Funcionário'),
      is_owner: Boolean(u.is_owner),
      can_access_financial: Boolean(u.is_owner || u.can_access_financial),
      account_status: u.account_status || 'active',
      avatarLetter: (u.name || 'U').charAt(0).toUpperCase(),
      loggedAt: new Date().toISOString(),
      session_token: data.session_token,
      permissions: perms
    };

    localStorage.setItem(STORAGE_KEY, JSON.stringify(authUser));
    return authUser;
  },

  loginByPersonalLink: async (accessToken: string): Promise<AuthUser> => {
    const { data, error } = await supabase.rpc('system_login_by_link', {
      p_access_token: accessToken.trim(),
      p_device_label: `${detectDeviceLabel()} • Link Individual`
    });

    if (error) {
      throw new Error(error.message || 'Link individual inválido ou expirado.');
    }

    if (!data || !data.user || !data.session_token) {
      throw new Error('Falha ao autenticar pelo link individual.');
    }

    const u = data.user;
    const perms: SupplyPermissions = u.is_owner
      ? DEFAULT_OWNER_PERMISSIONS
      : { ...DEFAULT_EMPLOYEE_PERMISSIONS, ...(data.permissions || {}) };

    const authUser: AuthUser = {
      id: u.id,
      email: u.email,
      name: u.name,
      phone: u.phone,
      role_title: u.role_title || (u.is_owner ? 'Proprietário' : 'Funcionário'),
      is_owner: Boolean(u.is_owner),
      can_access_financial: Boolean(u.is_owner || u.can_access_financial),
      account_status: u.account_status || 'active',
      avatarLetter: (u.name || 'U').charAt(0).toUpperCase(),
      loggedAt: new Date().toISOString(),
      session_token: data.session_token,
      permissions: perms
    };

    localStorage.setItem(STORAGE_KEY, JSON.stringify(authUser));
    return authUser;
  },

  verifySession: async (current: AuthUser | null): Promise<{ valid: boolean; user?: AuthUser; error?: string }> => {
    if (!current || !current.session_token) {
      return { valid: false, error: 'Sem sessão ativa.' };
    }

    const { data, error } = await supabase.rpc('system_verify_session', {
      p_session_token: current.session_token
    });

    if (error) {
      // Falha temporária de rede não derruba a sessão imediatamente; erros explícitos de sessão inválida derrubam
      return { valid: true, user: current };
    }

    if (!data || !data.valid) {
      localStorage.removeItem(STORAGE_KEY);
      return { valid: false, error: data?.error || 'Sessão encerrada.' };
    }

    const u = data.user;
    const perms: SupplyPermissions = u.is_owner
      ? DEFAULT_OWNER_PERMISSIONS
      : { ...DEFAULT_EMPLOYEE_PERMISSIONS, ...(data.permissions || {}) };

    const refreshed: AuthUser = {
      ...current,
      id: u.id,
      email: u.email,
      name: u.name,
      phone: u.phone,
      role_title: u.role_title,
      is_owner: Boolean(u.is_owner),
      can_access_financial: Boolean(u.is_owner || u.can_access_financial),
      account_status: u.account_status,
      avatarLetter: (u.name || 'U').charAt(0).toUpperCase(),
      permissions: perms
    };

    localStorage.setItem(STORAGE_KEY, JSON.stringify(refreshed));
    return { valid: true, user: refreshed };
  },

  getCurrentUser: (): AuthUser | null => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (!stored) return null;
      const parsed = JSON.parse(stored) as AuthUser;
      // Sessões antigas sem session_token (pré-unificação) precisam reautenticar uma vez para obter token seguro
      if (!parsed.session_token || !parsed.id) {
        localStorage.removeItem(STORAGE_KEY);
        return null;
      }
      return parsed;
    } catch {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
  },

  logout: async (): Promise<void> => {
    const cur = authService.getCurrentUser();
    localStorage.removeItem(STORAGE_KEY);
    if (cur?.session_token) {
      try {
        await supabase.rpc('system_logout', { p_session_token: cur.session_token });
      } catch {
        // Ignora erro de rede ao sair
      }
    }
  },

  isAuthenticated: (): boolean => {
    return authService.getCurrentUser() !== null;
  }
};
