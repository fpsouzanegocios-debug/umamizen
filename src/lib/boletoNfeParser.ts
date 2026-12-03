import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ParsedBoletoInfo {
  linhaDigitavel: string;
  rawDigits: string;
  kind: 'bancario' | 'convenio';
  amount: number | null;
  dueDate: string | null;
  bankCode?: string;
  supplierHint?: string;
  docNumberHint?: string;
}

export interface ParsedNfeInfo {
  nfeKey: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  supplier: string | null;
  totalAmount: number | null;
  description: string | null;
  duplicatas: Array<{
    number: string;
    dueDate: string;
    amount: number;
  }>;
  embeddedBarcodes: ParsedBoletoInfo[];
}

export interface ParsedPayableDraft {
  id: string;
  supplier: string;
  description: string;
  category: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  amount: number;
  barcode: string;
  nfeKey: string;
  paymentMethod: string;
  sourceLabel: string;
  barcodeVerified: boolean;
}

export interface DocumentAnalysisResult {
  summaryMessages: string[];
  warnings: string[];
  nfe: ParsedNfeInfo | null;
  drafts: ParsedPayableDraft[];
}

/**
 * Calcula dígito verificador Módulo 10 (padrão Febraban).
 */
export function febrabanMod10(digits: string): number {
  let sum = 0;
  let weight = 2;
  for (let i = digits.length - 1; i >= 0; i--) {
    const prod = Number(digits[i]) * weight;
    sum += prod > 9 ? Math.floor(prod / 10) + (prod % 10) : prod;
    weight = weight === 2 ? 1 : 2;
  }
  const rem = sum % 10;
  return rem === 0 ? 0 : 10 - rem;
}

/**
 * Calcula dígito verificador Módulo 11 (padrão código de barras Febraban, pesos 2..9).
 */
export function febrabanMod11Barcode(digits43: string): number {
  let sum = 0;
  let weight = 2;
  for (let i = digits43.length - 1; i >= 0; i--) {
    sum += Number(digits43[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const rem = 11 - (sum % 11);
  return rem === 0 || rem === 1 || rem > 9 ? 1 : rem;
}

/**
 * Calcula dígito verificador Módulo 11 para NF-e (pesos 2..9, resto 0/1 -> 0).
 */
function nfeMod11(digits43: string): number {
  let sum = 0;
  let weight = 2;
  for (let i = digits43.length - 1; i >= 0; i--) {
    sum += Number(digits43[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const rem = sum % 11;
  return rem === 0 || rem === 1 ? 0 : 11 - rem;
}

/**
 * Decodifica o fator de vencimento Febraban (incluindo o reset de 22/02/2025 para 1000).
 */
export function decodeFebrabanDueDate(fatorStr: string): string | null {
  const fator = Number(fatorStr);
  if (!Number.isFinite(fator) || fator <= 0) return null;

  const oldMs = Date.UTC(1997, 9, 7) + fator * 86400000;
  const resetCutoffMin = Date.UTC(2024, 0, 1);
  const resetCutoffMax = Date.UTC(2025, 1, 21);

  let targetMs: number;
  if (fator >= 1000) {
    if (oldMs >= resetCutoffMin && oldMs <= resetCutoffMax) {
      targetMs = oldMs;
    } else {
      targetMs = Date.UTC(2025, 1, 22) + (fator - 1000) * 86400000;
    }
  } else {
    targetMs = oldMs;
  }

  const d = new Date(targetMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Formata 47 dígitos como linha digitável padrão Febraban.
 */
export function formatLinha47(d: string): string {
  return `${d.slice(0, 5)}.${d.slice(5, 10)} ${d.slice(10, 15)}.${d.slice(15, 21)} ${d.slice(21, 26)}.${d.slice(26, 32)} ${d[32]} ${d.slice(33, 47)}`;
}

/**
 * Valida e decodifica linha digitável bancária de 47 dígitos.
 */
export function parseBoleto47(digits47: string): ParsedBoletoInfo | null {
  if (!/^\d{47}$/.test(digits47)) return null;

  const c1 = digits47.slice(0, 9);
  const dv1 = Number(digits47[9]);
  const c2 = digits47.slice(10, 20);
  const dv2 = Number(digits47[20]);
  const c3 = digits47.slice(21, 31);
  const dv3 = Number(digits47[31]);

  if (febrabanMod10(c1) !== dv1 || febrabanMod10(c2) !== dv2 || febrabanMod10(c3) !== dv3) {
    return null;
  }

  const dvGeral = Number(digits47[32]);
  const fator = digits47.slice(33, 37);
  const valorStr = digits47.slice(37, 47);
  const barcode43WithoutDv =
    digits47.slice(0, 4) +
    fator +
    valorStr +
    digits47.slice(4, 9) +
    digits47.slice(10, 20) +
    digits47.slice(21, 31);

  if (febrabanMod11Barcode(barcode43WithoutDv) !== dvGeral) {
    return null;
  }

  const amountVal = Number(valorStr) / 100;
  return {
    linhaDigitavel: formatLinha47(digits47),
    rawDigits: digits47,
    kind: 'bancario',
    amount: amountVal > 0 ? Math.round(amountVal * 100) / 100 : null,
    dueDate: decodeFebrabanDueDate(fator),
    bankCode: digits47.slice(0, 3)
  };
}

/**
 * Converte código de barras bruto de 44 dígitos (não-NFe) para linha digitável de 47 dígitos.
 */
export function parseBarcode44To47(digits44: string): ParsedBoletoInfo | null {
  if (!/^\d{44}$/.test(digits44)) return null;
  if (digits44.startsWith('8')) return null;

  const withoutDv = digits44.slice(0, 4) + digits44.slice(5);
  if (febrabanMod11Barcode(withoutDv) !== Number(digits44[4])) return null;

  const f1Base = digits44.slice(0, 4) + digits44.slice(19, 24);
  const f1 = f1Base + String(febrabanMod10(f1Base));
  const f2Base = digits44.slice(24, 34);
  const f2 = f2Base + String(febrabanMod10(f2Base));
  const f3Base = digits44.slice(34, 44);
  const f3 = f3Base + String(febrabanMod10(f3Base));

  const d47 = f1 + f2 + f3 + digits44[4] + digits44.slice(5, 19);
  return parseBoleto47(d47);
}

/**
 * Valida e decodifica código de arrecadação/convênio de 48 dígitos (iniciado por 8).
 */
export function parseConvenio48(digits48: string): ParsedBoletoInfo | null {
  if (!/^8\d{47}$/.test(digits48)) return null;

  const idValor = Number(digits48[2]);
  const useMod10 = idValor === 6 || idValor === 7;
  const blocks = [
    digits48.slice(0, 12),
    digits48.slice(12, 24),
    digits48.slice(24, 36),
    digits48.slice(36, 48)
  ];

  for (const blk of blocks) {
    const body = blk.slice(0, 11);
    const dv = Number(blk[11]);
    const calc = useMod10 ? febrabanMod10(body) : (() => {
      let s = 0;
      let w = 2;
      for (let i = body.length - 1; i >= 0; i--) {
        s += Number(body[i]) * w;
        w = w === 9 ? 2 : w + 1;
      }
      const r = s % 11;
      return r <= 1 ? 0 : 11 - r;
    })();
    if (calc !== dv) return null;
  }

  const barcode44 = blocks.map((b) => b.slice(0, 11)).join('');
  const valRaw = Number(barcode44.slice(4, 15)) / 100;
  return {
    linhaDigitavel: blocks.join(' '),
    rawDigits: digits48,
    kind: 'convenio',
    amount: valRaw > 0 ? Math.round(valRaw * 100) / 100 : null,
    dueDate: null
  };
}

/**
 * Verifica se uma sequência de 44 dígitos é uma Chave de Acesso válida de NF-e/NFC-e.
 */
export function parseNfeAccessKey44(digits44: string): { nfeKey: string; invoiceNumber: string; cnpj: string } | null {
  if (!/^\d{44}$/.test(digits44)) return null;
  const uf = Number(digits44.slice(0, 2));
  const model = digits44.slice(20, 22);
  if (uf < 11 || uf > 53) return null;
  if (model !== '55' && model !== '65') return null;
  if (nfeMod11(digits44.slice(0, 43)) !== Number(digits44[43])) return null;

  return {
    nfeKey: digits44,
    invoiceNumber: String(Number(digits44.slice(25, 34))),
    cnpj: digits44.slice(6, 20)
  };
}

export interface BarcodeDiagnostic {
  digits: string;
  digitsCount: number;
  expectedDigits: 47 | 48;
  isValid: boolean;
  c1Ok: boolean | null;
  c2Ok: boolean | null;
  c3Ok: boolean | null;
  guessedAmount: number | null;
  guessedDueDate: string | null;
  formattedPreview: string;
  message: string;
}

/**
 * Diagnostica um código digitado ou colado manualmente, indicando contagem e blocos válidos.
 */
export function diagnoseBarcodeInput(input: string): BarcodeDiagnostic {
  const digits = (input || '').replace(/\D/g, '');
  const expectedDigits: 47 | 48 = digits.startsWith('8') ? 48 : 47;
  const parsed = parseSingleBarcodeInput(digits);

  const c1Ok = digits.length >= 10 && expectedDigits === 47
    ? febrabanMod10(digits.slice(0, 9)) === Number(digits[9])
    : null;
  const c2Ok = digits.length >= 21 && expectedDigits === 47
    ? febrabanMod10(digits.slice(10, 20)) === Number(digits[20])
    : null;
  const c3Ok = digits.length >= 32 && expectedDigits === 47
    ? febrabanMod10(digits.slice(21, 31)) === Number(digits[31])
    : null;

  let guessedAmount: number | null = parsed?.amount ?? null;
  let guessedDueDate: string | null = parsed?.dueDate ?? null;

  if (!parsed && digits.length >= 14 && expectedDigits === 47) {
    const val = Number(digits.slice(-10)) / 100;
    if (Number.isFinite(val) && val > 0 && val < 500000) {
      guessedAmount = Math.round(val * 100) / 100;
    }
    const candidateDate = decodeFebrabanDueDate(digits.slice(-14, -10));
    if (candidateDate && candidateDate >= '2025-01-01' && candidateDate <= '2032-12-31') {
      guessedDueDate = candidateDate;
    }
  }

  let message = '';
  if (parsed) {
    message = `Código validado (${digits.length} dígitos).`;
  } else if (digits.length > 0) {
    const diff = digits.length - expectedDigits;
    const diffMsg = diff > 0
      ? `(${diff} dígito(s) a mais — esperado ${expectedDigits})`
      : diff < 0
        ? `(faltam ${Math.abs(diff)} dígito(s) — esperado ${expectedDigits})`
        : `(47/48 dígitos, mas dígito verificador não conferiu)`;
    const blocks: string[] = [];
    if (c1Ok !== null) blocks.push(`Bloco 1 ${c1Ok ? '✓' : '✗'}`);
    if (c2Ok !== null) blocks.push(`Bloco 2 ${c2Ok ? '✓' : '✗'}`);
    if (c3Ok !== null) blocks.push(`Bloco 3 ${c3Ok ? '✓' : '✗'}`);
    message = `Digitados ${digits.length} dígitos ${diffMsg}${blocks.length ? ` • ${blocks.join(' • ')}` : ''}.`;
  }

  return {
    digits,
    digitsCount: digits.length,
    expectedDigits,
    isValid: Boolean(parsed),
    c1Ok,
    c2Ok,
    c3Ok,
    guessedAmount,
    guessedDueDate,
    formattedPreview: digits.length === 47 && expectedDigits === 47 ? formatLinha47(digits) : digits,
    message
  };
}

/**
 * Decodifica qualquer código de barras ou linha digitável digitado ou colado pelo usuário.
 */
export function parseSingleBarcodeInput(input: string): ParsedBoletoInfo | null {
  const digits = (input || '').replace(/\D/g, '');
  if (digits.length === 47) return parseBoleto47(digits);
  if (digits.length === 48) return parseConvenio48(digits);
  if (digits.length === 44) return parseBarcode44To47(digits);
  return null;
}

/**
 * Extrai todos os boletos válidos presentes em um texto livre (PDF ou WhatsApp).
 */
export function extractBoletosFromText(text: string): ParsedBoletoInfo[] {
  const found = new Map<string, ParsedBoletoInfo>();

  // 1) Procura padrões com separadores típicos de linha digitável (47 ou 48 dígitos)
  const candidateRegex = /(?:\d[\d.\-\s]{44,68}\d)/g;
  const matches = text.match(candidateRegex) || [];

  for (const m of matches) {
    const d = m.replace(/\D/g, '');
    if (d.length === 47) {
      const parsed = parseBoleto47(d);
      if (parsed && !found.has(parsed.rawDigits)) found.set(parsed.rawDigits, parsed);
    } else if (d.length === 48) {
      const parsed = parseConvenio48(d);
      if (parsed && !found.has(parsed.rawDigits)) found.set(parsed.rawDigits, parsed);
    } else if (d.length === 44 && !parseNfeAccessKey44(d)) {
      const parsed = parseBarcode44To47(d);
      if (parsed && !found.has(parsed.rawDigits)) found.set(parsed.rawDigits, parsed);
    }
  }

  // 2) Fallback: caso algum PDF junte ou separe blocos em linhas contínuas de dígitos
  const digitRuns = text.replace(/[.\-\/\s]+/g, ' ').split(' ');
  for (let i = 0; i < digitRuns.length; i++) {
    let acc = '';
    for (let j = i; j < Math.min(digitRuns.length, i + 10); j++) {
      if (!/^\d+$/.test(digitRuns[j])) break;
      acc += digitRuns[j];
      if (acc.length === 47) {
        const p = parseBoleto47(acc);
        if (p && !found.has(p.rawDigits)) found.set(p.rawDigits, p);
        break;
      }
      if (acc.length === 48) {
        const p = parseConvenio48(acc);
        if (p && !found.has(p.rawDigits)) found.set(p.rawDigits, p);
        break;
      }
      if (acc.length > 48) break;
    }
  }

  return Array.from(found.values());
}

/**
 * Converte data DD/MM/AAAA para YYYY-MM-DD.
 */
function brDateToIso(br: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((br || '').trim());
  if (!m) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/**
 * Converte valor monetário brasileiro "1.234,56" para número.
 */
function parseBrNumber(raw: string): number {
  const cleaned = (raw || '').replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.');
  const val = Number(cleaned);
  return Number.isFinite(val) ? Math.round(val * 100) / 100 : 0;
}

/**
 * Extrai texto ordenado visualmente (linha a linha) de cada página de um PDF via pdfjs-dist.
 */
export async function extractPdfPagesText(file: File): Promise<string[]> {
  const buf = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buf) });
  const pdf = await loadingTask.promise;
  const pages: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const items = (content.items as Array<{ str?: string; transform?: number[] }>)
      .filter((it) => it.str && it.str.trim().length > 0 && Array.isArray(it.transform));

    items.sort((a, b) => {
      const yA = Math.round((a.transform?.[5] || 0) / 3) * 3;
      const yB = Math.round((b.transform?.[5] || 0) / 3) * 3;
      if (yB !== yA) return yB - yA;
      return (a.transform?.[4] || 0) - (b.transform?.[4] || 0);
    });

    const lines: string[] = [];
    let currentY: number | null = null;
    let currentLine: string[] = [];

    for (const it of items) {
      const y = Math.round((it.transform?.[5] || 0) / 3) * 3;
      if (currentY === null || Math.abs(y - currentY) <= 4) {
        currentY = y;
        currentLine.push(it.str!.trim());
      } else {
        lines.push(currentLine.join(' '));
        currentY = y;
        currentLine = [it.str!.trim()];
      }
    }
    if (currentLine.length > 0) lines.push(currentLine.join(' '));
    pages.push(lines.join('\n'));
  }

  return pages;
}

function guessSupplierFromText(text: string): string | null {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);

  const recebemosMatch = /RECEBEMOS\s+DE\s+([A-Z0-9\s.&,\-\/]{3,65}?)\s+(?:OS\s+PRODUTOS|NF-?E|CNPJ)/i.exec(text);
  if (recebemosMatch && recebemosMatch[1]) {
    return recebemosMatch[1].trim();
  }

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^(?:Benefici[áa]rio|Cedente)\b/i.test(l)) {
      const after = l.replace(/^(?:Benefici[áa]rio|Cedente)[:\s-]*/i, '').trim();
      const candidate = after.length >= 3 ? after : (lines[i + 1] || '');
      const clean = candidate.split(/CNPJ|CPF|Ag[êe]ncia/i)[0].trim();
      if (clean.length >= 3 && !/UMAMI\s*ZEN/i.test(clean)) return clean;
    }
  }

  for (const l of lines.slice(0, 18)) {
    if (/UMAMI\s*ZEN|DANFE|DOCUMENTO\s+AUXILIAR|CHAVE\s+DE\s+ACESSO|PROTOCOLO/i.test(l)) continue;
    if (/(?:LTDA|EIRELI|ME|EPP|S\.?A\.?|DISTRIBUIDOR|PESCADO|ALIMENTO|PEIXE|COM[ÉE]RCIO)/i.test(l)) {
      const clean = l.split(/CNPJ|IE|ENDERE/i)[0].trim();
      if (clean.length >= 3 && clean.length <= 70) return clean;
    }
  }

  return null;
}

function guessCategoryFromSupplierOrDesc(text: string): string {
  const t = text.toLowerCase();
  if (/peixe|salm[aã]o|til[aá]pia|atum|camar[aã]o|tomodachi|bom\s*peixe|pescado/.test(t)) return 'Salmão / Peixes';
  if (/embalag|sacola|pardo|combinado|temaki|caixa/.test(t)) return 'Embalagens';
  if (/coca|pepsi|guaran[aá]|sprite|bebida|refrigerante|cerveja|ambev/.test(t)) return 'Bebidas';
  if (/horti|sacol[aã]o|manga|pepino|lim[aã]o|cebolinha|shimeji/.test(t)) return 'Hortifrúti';
  if (/energia|cemig|copasa|[áa]gua|g[áa]s/.test(t)) return 'Energia / Água / Gás';
  return 'Insumos (Geral)';
}

/**
 * Analisa texto de PDF de DANFE para extrair chave, NF, data, fornecedor e duplicatas.
 */
export function parseDanfeText(text: string): ParsedNfeInfo | null {
  const compactDigitsMatches = text.match(/(?:\d[\d\s.\-]{42,60}\d)/g) || [];
  let keyInfo: { nfeKey: string; invoiceNumber: string; cnpj: string } | null = null;
  for (const m of compactDigitsMatches) {
    const d = m.replace(/\D/g, '');
    if (d.length === 44) {
      const parsed = parseNfeAccessKey44(d);
      if (parsed) {
        keyInfo = parsed;
        break;
      }
    }
  }

  const hasDanfeHints = /DANFE|NF-?E|CHAVE\s+DE\s+ACESSO|FATURA\s*\/?\s*DUPLICATA|NATUREZA\s+DA\s+OPERA/i.test(text);
  if (!keyInfo && !hasDanfeHints) return null;

  let invoiceNumber = keyInfo?.invoiceNumber || null;
  if (!invoiceNumber) {
    const nfMatch = /N[º°o.]\s*:?\s*0*([1-9]\d{1,8})/i.exec(text);
    if (nfMatch) invoiceNumber = nfMatch[1];
  }

  let invoiceDate: string | null = null;
  const emissaoMatch = /DATA\s+(?:DA\s+)?EMISS[ÃA]O[\s:]*(\d{2}\/\d{2}\/\d{4})/i.exec(text)
    || /EMISS[ÃA]O[\s:]*(\d{2}\/\d{2}\/\d{4})/i.exec(text);
  if (emissaoMatch) {
    invoiceDate = brDateToIso(emissaoMatch[1]);
  }

  let totalAmount: number | null = null;
  const totalMatch = /VALOR\s+TOTAL\s+DA\s+NOTA[\s:R$]*([\d.]+,\d{2})/i.exec(text);
  if (totalMatch) totalAmount = parseBrNumber(totalMatch[1]);

  const duplicatas: Array<{ number: string; dueDate: string; amount: number }> = [];
  const dupSectionMatch = /(?:FATURA|DUPLICATA|COBRAN[ÇC]A)([\s\S]{0,1200}?)(?:C[ÁA]LCULO\s+DO\s+IMPOSTO|TRANSPORTADOR|DADOS\s+DOS\s+PRODUTOS)/i.exec(text);
  const searchScope = dupSectionMatch ? dupSectionMatch[1] : text;
  const dupRowRegex = /\b(\d{1,4}(?:[-/]\d{1,3})?)\s+(\d{2}\/\d{2}\/\d{4})\s+(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})\b/g;
  let dupMatch: RegExpExecArray | null;
  while ((dupMatch = dupRowRegex.exec(searchScope)) !== null) {
    const dueIso = brDateToIso(dupMatch[2]);
    const val = parseBrNumber(dupMatch[3]);
    if (dueIso && val > 0 && dueIso !== invoiceDate) {
      duplicatas.push({ number: dupMatch[1], dueDate: dueIso, amount: val });
    }
  }

  return {
    nfeKey: keyInfo?.nfeKey || null,
    invoiceNumber,
    invoiceDate,
    supplier: guessSupplierFromText(text),
    totalAmount,
    description: invoiceNumber ? `NOTA ${invoiceNumber}` : 'NF-e Importada',
    duplicatas,
    embeddedBarcodes: extractBoletosFromText(text)
  };
}

/**
 * Lê arquivo XML oficial de NF-e e extrai fornecedor, nota, data, duplicatas e eventuais códigos em infCpl.
 */
export function parseNfeXmlString(xmlText: string): ParsedNfeInfo | null {
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  const nfeProc = doc.querySelector('infNFe');
  if (!nfeProc) return null;

  const idAttr = nfeProc.getAttribute('Id') || '';
  const nfeKey = idAttr.replace(/\D/g, '').length === 44 ? idAttr.replace(/\D/g, '') : null;
  const getTxt = (selector: string) => nfeProc.querySelector(selector)?.textContent?.trim() || null;

  const invoiceNumber = getTxt('ide > nNF');
  const rawEmi = getTxt('ide > dhEmi') || getTxt('ide > dEmi');
  const invoiceDate = rawEmi ? rawEmi.slice(0, 10) : null;
  const supplier = getTxt('emit > xNome') || getTxt('emit > xFant');
  const totalRaw = getTxt('total > ICMSTot > vNF');
  const totalAmount = totalRaw ? Math.round(Number(totalRaw) * 100) / 100 : null;

  const prods = Array.from(nfeProc.querySelectorAll('det > prod > xProd'))
    .slice(0, 3)
    .map((n) => n.textContent?.trim())
    .filter(Boolean);
  const description = prods.length > 0
    ? `${invoiceNumber ? `NF ${invoiceNumber} — ` : ''}${prods.join(', ')}`
    : (invoiceNumber ? `NOTA ${invoiceNumber}` : 'NF-e XML');

  const duplicatas = Array.from(nfeProc.querySelectorAll('cobr > dup')).map((d, idx) => ({
    number: d.querySelector('nDup')?.textContent?.trim() || String(idx + 1),
    dueDate: (d.querySelector('dVenc')?.textContent?.trim() || '').slice(0, 10),
    amount: Math.round(Number(d.querySelector('vDup')?.textContent?.trim() || 0) * 100) / 100
  })).filter((x) => x.dueDate && x.amount > 0);

  const infCpl = getTxt('infAdic > infCpl') || '';
  const embeddedBarcodes = extractBoletosFromText(infCpl);

  return {
    nfeKey,
    invoiceNumber,
    invoiceDate,
    supplier,
    totalAmount,
    description,
    duplicatas,
    embeddedBarcodes
  };
}

/**
 * Processa PDFs, XMLs e/ou texto colado em conjunto, unindo dados da NF aos boletos com código de barras.
 */
export async function analyzePayablesDocuments(
  files: File[],
  pastedText: string
): Promise<DocumentAnalysisResult> {
  const summaryMessages: string[] = [];
  const warnings: string[] = [];
  let mergedNfe: ParsedNfeInfo | null = null;
  const collectedBoletos: Array<ParsedBoletoInfo & { source: string }> = [];
  const seenBarcodes = new Set<string>();

  const registerBoleto = (b: ParsedBoletoInfo, pageText: string, source: string) => {
    if (seenBarcodes.has(b.rawDigits)) return;
    seenBarcodes.add(b.rawDigits);
    const docMatch = /(?:N[º°o.]\s*(?:do\s+)?Documento|Documento)\s*[:\s]*([A-Z0-9\-\/]{2,20})/i.exec(pageText);
    collectedBoletos.push({
      ...b,
      supplierHint: b.supplierHint || guessSupplierFromText(pageText) || undefined,
      docNumberHint: docMatch ? docMatch[1].trim() : undefined,
      source
    });
  };

  for (const file of files) {
    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.xml')) {
      const xmlText = await file.text();
      const parsed = parseNfeXmlString(xmlText);
      if (parsed) {
        mergedNfe = parsed;
        for (const b of parsed.embeddedBarcodes) registerBoleto(b, xmlText, file.name);
        summaryMessages.push(
          `XML lido (${file.name}): NF ${parsed.invoiceNumber || '-'} de ${parsed.supplier || 'Fornecedor'} com ${parsed.duplicatas.length} parcela(s).`
        );
      } else {
        warnings.push(`Não foi possível identificar uma NF-e válida no arquivo ${file.name}.`);
      }
      continue;
    }

    if (lowerName.endsWith('.pdf')) {
      try {
        const pages = await extractPdfPagesText(file);
        const fullText = pages.join('\n');
        if (fullText.trim().length < 20) {
          warnings.push(`O PDF "${file.name}" parece ser uma imagem escaneada sem texto selecionável. Cole a linha digitável manualmente no campo abaixo.`);
          continue;
        }

        const danfe = parseDanfeText(fullText);
        if (danfe) {
          if (!mergedNfe) {
            mergedNfe = danfe;
          } else {
            mergedNfe = {
              ...mergedNfe,
              nfeKey: mergedNfe.nfeKey || danfe.nfeKey,
              invoiceNumber: mergedNfe.invoiceNumber || danfe.invoiceNumber,
              invoiceDate: mergedNfe.invoiceDate || danfe.invoiceDate,
              supplier: mergedNfe.supplier || danfe.supplier,
              totalAmount: mergedNfe.totalAmount || danfe.totalAmount,
              duplicatas: mergedNfe.duplicatas.length > 0 ? mergedNfe.duplicatas : danfe.duplicatas
            };
          }
          summaryMessages.push(
            `Nota Fiscal identificada em "${file.name}": NF ${danfe.invoiceNumber || '?'} • ${danfe.supplier || 'Fornecedor não identificado'}${danfe.duplicatas.length > 0 ? ` (${danfe.duplicatas.length} duplicata(s))` : ''}.`
          );
        }

        let pdfBoletoCount = 0;
        for (let idx = 0; idx < pages.length; idx++) {
          const pageBoletos = extractBoletosFromText(pages[idx]);
          for (const b of pageBoletos) {
            registerBoleto(b, pages[idx], `${file.name} (pág. ${idx + 1})`);
            pdfBoletoCount++;
          }
        }
        if (pdfBoletoCount > 0) {
          summaryMessages.push(`Encontrado(s) ${pdfBoletoCount} boleto(s) com código de barras válido em "${file.name}".`);
        } else if (!danfe) {
          warnings.push(`Nenhum boleto válido ou DANFE reconhecida em "${file.name}".`);
        }
      } catch (err: any) {
        warnings.push(`Erro ao ler "${file.name}": ${err?.message || 'PDF inválido ou protegido por senha.'}`);
      }
    }
  }

  if (pastedText.trim()) {
    const pastedBoletos = extractBoletosFromText(pastedText);
    for (const b of pastedBoletos) {
      registerBoleto(b, pastedText, 'Texto colado');
    }
    if (pastedBoletos.length > 0) {
      summaryMessages.push(`Identificado(s) ${pastedBoletos.length} código(s) de barras no texto colado.`);
    } else if (files.length === 0) {
      const diag = diagnoseBarcodeInput(pastedText);
      warnings.push(
        diag.digitsCount > 0
          ? `${diag.message} Confira os números digitados ou clique em "Usar código digitado assim mesmo".`
          : 'Nenhum código de barras encontrado no texto colado.'
      );
    }
  }

  const todayIso = new Date().toISOString().split('T')[0];
  const baseSupplier = mergedNfe?.supplier || collectedBoletos.find((b) => b.supplierHint)?.supplierHint || '';
  const baseInvoice = mergedNfe?.invoiceNumber || '';
  const baseInvoiceDate = mergedNfe?.invoiceDate || '';
  const baseNfeKey = mergedNfe?.nfeKey || '';
  const baseCategory = guessCategoryFromSupplierOrDesc(
    `${baseSupplier} ${mergedNfe?.description || ''}`
  );

  const drafts: ParsedPayableDraft[] = [];

  if (collectedBoletos.length > 0) {
    const total = collectedBoletos.length;
    collectedBoletos.sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
    collectedBoletos.forEach((b, idx) => {
      const invFromDoc = !baseInvoice && b.docNumberHint ? b.docNumberHint.split(/[-/]/)[0] : baseInvoice;
      const baseDesc = mergedNfe?.description || (invFromDoc ? `NOTA ${invFromDoc}` : `Boleto ${b.supplierHint || ''}`.trim());
      const descWithInstallment = total > 1 ? `${baseDesc} (${idx + 1}/${total})` : baseDesc;

      drafts.push({
        id: `draft-${idx}-${Date.now()}`,
        supplier: baseSupplier || b.supplierHint || '',
        description: descWithInstallment,
        category: baseCategory,
        invoiceNumber: invFromDoc,
        invoiceDate: baseInvoiceDate,
        dueDate: b.dueDate || todayIso,
        amount: b.amount ?? 0,
        barcode: b.linhaDigitavel,
        nfeKey: baseNfeKey,
        paymentMethod: 'Boleto',
        sourceLabel: b.source,
        barcodeVerified: true
      });
    });
  } else if (mergedNfe) {
    if (mergedNfe.duplicatas.length > 0) {
      const total = mergedNfe.duplicatas.length;
      mergedNfe.duplicatas.forEach((dup, idx) => {
        const desc = total > 1
          ? `${mergedNfe!.description || `NOTA ${baseInvoice}`} (${idx + 1}/${total})`
          : (mergedNfe!.description || `NOTA ${baseInvoice}`);
        drafts.push({
          id: `draft-dup-${idx}-${Date.now()}`,
          supplier: baseSupplier,
          description: desc,
          category: baseCategory,
          invoiceNumber: baseInvoice,
          invoiceDate: baseInvoiceDate,
          dueDate: dup.dueDate,
          amount: dup.amount,
          barcode: '',
          nfeKey: baseNfeKey,
          paymentMethod: 'Boleto',
          sourceLabel: 'Duplicata da NF-e (sem código de barras no PDF)',
          barcodeVerified: false
        });
      });
    } else {
      drafts.push({
        id: `draft-nfe-${Date.now()}`,
        supplier: baseSupplier,
        description: mergedNfe.description || `NOTA ${baseInvoice}`,
        category: baseCategory,
        invoiceNumber: baseInvoice,
        invoiceDate: baseInvoiceDate,
        dueDate: baseInvoiceDate || todayIso,
        amount: mergedNfe.totalAmount ?? 0,
        barcode: '',
        nfeKey: baseNfeKey,
        paymentMethod: 'Boleto',
        sourceLabel: 'Nota Fiscal (adicione o PDF do boleto para preencher código de barras)',
        barcodeVerified: false
      });
    }
  }

  return {
    summaryMessages,
    warnings,
    nfe: mergedNfe,
    drafts
  };
}
