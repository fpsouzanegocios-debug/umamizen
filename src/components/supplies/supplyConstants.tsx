import React from 'react';
import {
  Leaf,
  Package,
  Fish,
  Snowflake,
  Droplets,
  GlassWater,
  Box,
  Sparkles,
  Shapes,
  Utensils,
  Flame,
  Coffee
} from 'lucide-react';
import { SupplyPriority } from '../../types';

export const SUPPLY_UNITS = [
  'Unidade',
  'Pacote',
  'Quilo',
  'Caixa',
  'Garrafa',
  'Bandeja',
  'Fardo',
  'Litro',
  'Outro'
] as const;

export const SUPPLY_PRIORITIES: Array<{
  value: SupplyPriority;
  label: string;
  shortLabel: string;
  color: string;
  bg: string;
  border: string;
}> = [
  {
    value: 'urgent',
    label: 'Urgente (Acabou / Crítico)',
    shortLabel: 'Urgente',
    color: '#FB7185',
    bg: 'rgba(244, 63, 94, 0.16)',
    border: 'rgba(244, 63, 94, 0.35)'
  },
  {
    value: 'today',
    label: 'Comprar hoje',
    shortLabel: 'Comprar hoje',
    color: '#FBBF24',
    bg: 'rgba(245, 158, 11, 0.16)',
    border: 'rgba(245, 158, 11, 0.35)'
  },
  {
    value: 'later',
    label: 'Pode aguardar',
    shortLabel: 'Pode aguardar',
    color: '#38BDF8',
    bg: 'rgba(56, 189, 248, 0.14)',
    border: 'rgba(56, 189, 248, 0.3)'
  }
];

export const CATEGORY_ICON_OPTIONS = [
  { id: 'Leaf', label: 'Hortifruti' },
  { id: 'Package', label: 'Mercearia' },
  { id: 'Fish', label: 'Peixes / Proteínas' },
  { id: 'Snowflake', label: 'Refrigerados' },
  { id: 'Droplets', label: 'Molhos / Líquidos' },
  { id: 'GlassWater', label: 'Bebidas' },
  { id: 'Box', label: 'Embalagens' },
  { id: 'Sparkles', label: 'Limpeza' },
  { id: 'Utensils', label: 'Cozinha' },
  { id: 'Flame', label: 'Quentes / Fritos' },
  { id: 'Coffee', label: 'Copa' },
  { id: 'Shapes', label: 'Outros' }
];

export const CATEGORY_COLOR_OPTIONS = [
  '#10B981',
  '#F59E0B',
  '#F43F5E',
  '#38BDF8',
  '#F97316',
  '#06B6D4',
  '#A855F7',
  '#14B8A6',
  '#94A3B8'
];

export function renderCategoryIcon(iconName: string, color = '#38BDF8', size = 16) {
  const props = { size, color };
  switch (iconName) {
    case 'Leaf': return <Leaf {...props} />;
    case 'Fish': return <Fish {...props} />;
    case 'Snowflake': return <Snowflake {...props} />;
    case 'Droplets': return <Droplets {...props} />;
    case 'GlassWater': return <GlassWater {...props} />;
    case 'Box': return <Box {...props} />;
    case 'Sparkles': return <Sparkles {...props} />;
    case 'Utensils': return <Utensils {...props} />;
    case 'Flame': return <Flame {...props} />;
    case 'Coffee': return <Coffee {...props} />;
    case 'Shapes': return <Shapes {...props} />;
    default: return <Package {...props} />;
  }
}

export function getPriorityMeta(prio: string) {
  return SUPPLY_PRIORITIES.find((p) => p.value === prio) || SUPPLY_PRIORITIES[1];
}

export function formatSupplyUnit(qty: number, unit: string): string {
  const u = (unit || 'Unidade').trim();
  if (Math.abs(qty - 1) < 0.001) return u;
  const pluralMap: Record<string, string> = {
    Unidade: 'Unidades',
    Pacote: 'Pacotes',
    Quilo: 'Quilos',
    Caixa: 'Caixas',
    Garrafa: 'Garrafas',
    Bandeja: 'Bandejas',
    Fardo: 'Fardos',
    Litro: 'Litros',
    Outro: 'Outros'
  };
  return pluralMap[u] || u;
}

export function normalizeSupplyName(val: string): string {
  return (val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export function formatDateTimeSP(isoString?: string | null): string {
  if (!isoString) return '-';
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(isoString));
  } catch {
    return isoString;
  }
}

export function formatTimeSP(isoString?: string | null): string {
  if (!isoString) return '';
  try {
    const d = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(isoString));
    return d.replace(':', 'h');
  } catch {
    return '';
  }
}

export const HISTORY_ACTION_LABELS: Record<string, { label: string; color: string }> = {
  item_missing: { label: 'Marcado Faltando', color: '#FB7185' },
  item_updated: { label: 'Item Atualizado', color: '#FBBF24' },
  item_purchased: { label: 'Compra Confirmada', color: '#10B981' },
  item_received: { label: 'Produto Chegou', color: '#38BDF8' },
  item_reopened: { label: 'Item Reaberto', color: '#F59E0B' },
  item_removed: { label: 'Registro Removido', color: '#94A3B8' },
  product_created: { label: 'Produto Cadastrado', color: '#A855F7' },
  product_updated: { label: 'Produto Editado', color: '#38BDF8' },
  product_deactivated: { label: 'Produto Desativado', color: '#94A3B8' },
  category_created: { label: 'Categoria Criada', color: '#10B981' },
  category_updated: { label: 'Categoria Editada', color: '#38BDF8' },
  category_deleted: { label: 'Categoria Excluída', color: '#EF4444' },
  user_created: { label: 'Funcionário Criado', color: '#10B981' },
  user_updated: { label: 'Conta Editada', color: '#38BDF8' },
  user_blocked: { label: 'Conta Bloqueada', color: '#F59E0B' },
  user_unblocked: { label: 'Conta Reativada', color: '#10B981' },
  user_deactivated: { label: 'Conta Desativada', color: '#94A3B8' },
  user_deleted: { label: 'Conta Removida', color: '#EF4444' },
  permission_changed: { label: 'Permissões Alteradas', color: '#A855F7' },
  session_revoked: { label: 'Sessões Encerradas', color: '#FB7185' },
  notification_config_changed: { label: 'Config. Notificações', color: '#F59E0B' },
  notification_sent: { label: 'Push Enviado', color: '#38BDF8' }
};

export function buildWhatsAppShoppingMessage(
  missingItems: Array<{
    productName: string;
    categoryName: string;
    quantity: number;
    unit: string;
    priority: string;
    notes?: string | null;
    reportedByName: string;
  }>
): string {
  if (missingItems.length === 0) {
    return '✅ *UMAMI ZEN - Lista de Insumos*\nNenhum item pendente para compra no momento.';
  }

  const lines: string[] = [
    '🍣 *UMAMI ZEN — LISTA DE COMPRAS DE INSUMOS*',
    `📅 Atualizado em: ${formatDateTimeSP(new Date().toISOString())}`,
    ''
  ];

  const groups: Array<{ prio: string; title: string }> = [
    { prio: 'urgent', title: '🔴 *URGENTES*' },
    { prio: 'today', title: '🟡 *COMPRAR HOJE*' },
    { prio: 'later', title: '🔵 *PODE AGUARDAR*' }
  ];

  for (const g of groups) {
    const groupItems = missingItems.filter((i) => i.priority === g.prio);
    if (groupItems.length === 0) continue;
    lines.push(g.title);
    for (const item of groupItems) {
      const unitStr = formatSupplyUnit(Number(item.quantity), item.unit);
      const obs = item.notes ? ` — _${item.notes}_` : '';
      lines.push(`• *${item.productName}*: ${item.quantity} ${unitStr} (${item.categoryName})${obs}`);
    }
    lines.push('');
  }

  lines.push(`Total de itens pendentes: *${missingItems.length}*`);
  return lines.join('\n');
}
