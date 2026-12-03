import React, { useState, useRef } from 'react';
import {
  FileText,
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  X,
  Trash2,
  Plus,
  Bot,
  Barcode
} from 'lucide-react';
import {
  analyzePayablesDocuments,
  diagnoseBarcodeInput,
  DocumentAnalysisResult,
  ParsedPayableDraft,
  parseSingleBarcodeInput
} from '../../lib/boletoNfeParser';
import { formatCurrency } from '../../lib/formatters';
import { supabase } from '../../lib/supabase';

interface PayablesPdfChatModalProps {
  isOpen: boolean;
  categories: string[];
  sessionToken?: string;
  onClose: () => void;
  onSuccess: () => void;
}

/**
 * Modal estilo assistente/chat para enviar PDFs de DANFE, Boletos ou XML e cadastrar parcelas com código de barras.
 */
export const PayablesPdfChatModal: React.FC<PayablesPdfChatModalProps> = ({
  isOpen,
  categories,
  sessionToken,
  onClose,
  onSuccess
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [pastedText, setPastedText] = useState<string>('');
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [analysis, setAnalysis] = useState<DocumentAnalysisResult | null>(null);
  const [drafts, setDrafts] = useState<ParsedPayableDraft[]>([]);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [dragActive, setDragActive] = useState<boolean>(false);

  if (!isOpen) return null;

  const runAnalysis = async (filesToRead: File[], textToRead: string) => {
    if (filesToRead.length === 0 && !textToRead.trim()) {
      setAnalysis(null);
      setDrafts([]);
      return;
    }
    setAnalyzing(true);
    try {
      const res = await analyzePayablesDocuments(filesToRead, textToRead);
      setAnalysis(res);
      setDrafts(res.drafts);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAddFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList).filter((f) => {
      const n = f.name.toLowerCase();
      return n.endsWith('.pdf') || n.endsWith('.xml');
    });
    if (incoming.length === 0) {
      alert('Selecione arquivos .pdf (Nota Fiscal / Boletos) ou .xml da NF-e.');
      return;
    }
    const merged = [...selectedFiles];
    for (const f of incoming) {
      if (!merged.some((x) => x.name === f.name && x.size === f.size)) {
        merged.push(f);
      }
    }
    setSelectedFiles(merged);
    await runAnalysis(merged, pastedText);
  };

  const handleRemoveFile = async (idx: number) => {
    const next = selectedFiles.filter((_, i) => i !== idx);
    setSelectedFiles(next);
    await runAnalysis(next, pastedText);
  };

  const handleUpdateDraft = (idx: number, patch: Partial<ParsedPayableDraft>) => {
    setDrafts((prev) => {
      const copy = [...prev];
      copy[idx] = { ...copy[idx], ...patch };
      return copy;
    });
  };

  const handleBarcodeEdit = (idx: number, raw: string) => {
    const parsed = parseSingleBarcodeInput(raw);
    if (parsed) {
      handleUpdateDraft(idx, {
        barcode: parsed.linhaDigitavel,
        barcodeVerified: true,
        ...(parsed.amount ? { amount: parsed.amount } : {}),
        ...(parsed.dueDate ? { dueDate: parsed.dueDate } : {})
      });
    } else {
      handleUpdateDraft(idx, { barcode: raw, barcodeVerified: false });
    }
  };

  const handleCopyBarcode = async (idx: number, code: string) => {
    if (!code.trim()) return;
    await navigator.clipboard.writeText(code.trim());
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1800);
  };

  const handleAddBlankRow = () => {
    const first = drafts[0];
    setDrafts((prev) => [
      ...prev,
      {
        id: `manual-${Date.now()}`,
        supplier: first?.supplier || '',
        description: first?.invoiceNumber ? `NOTA ${first.invoiceNumber}` : 'Boleto',
        category: first?.category || categories[0] || 'Insumos (Geral)',
        invoiceNumber: first?.invoiceNumber || '',
        invoiceDate: first?.invoiceDate || '',
        dueDate: new Date().toISOString().split('T')[0],
        amount: 0,
        barcode: '',
        nfeKey: first?.nfeKey || '',
        paymentMethod: 'Boleto',
        sourceLabel: 'Adicionado manualmente',
        barcodeVerified: false
      }
    ]);
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (drafts.length === 0) return;

    for (const d of drafts) {
      if (!d.supplier.trim() || !d.dueDate || Number(d.amount) <= 0) {
        alert('Confira se todos os boletos têm Fornecedor, Data de Vencimento e Valor maior que zero.');
        return;
      }
    }

    setSaving(true);
    try {
      const groupId = crypto.randomUUID();
      const totalInstallments = drafts.length;

      const rows = drafts.map((d, idx) => ({
        due_date: d.dueDate,
        supplier: d.supplier.trim(),
        description: d.description.trim() || `Boleto ${idx + 1}/${totalInstallments}`,
        installment_number: idx + 1,
        total_installments: totalInstallments,
        group_id: groupId,
        amount: Number(d.amount),
        original_amount: Number(d.amount),
        interest_amount: 0,
        status: 'pending',
        is_paid: false,
        payment_method: d.paymentMethod || 'Boleto',
        category: d.category || 'Insumos (Geral)',
        invoice_number: d.invoiceNumber.trim() || null,
        invoice_date: d.invoiceDate || null,
        barcode: d.barcode.trim() || null,
        nfe_key: d.nfeKey.trim() || null,
        notes: d.barcode.trim() ? 'Importado via leitor de PDF/Boleto' : null
      }));

      const { error } = await supabase.from('accounts_payable').insert(rows);
      if (error) throw error;

      if (sessionToken) {
        supabase.functions
          .invoke('payables-push-dispatcher', {
            body: { action: 'check_payables', session_token: sessionToken, force: false }
          })
          .catch(() => {});
      }

      setSelectedFiles([]);
      setPastedText('');
      setAnalysis(null);
      setDrafts([]);
      onSuccess();
      onClose();
    } catch (err: any) {
      alert('Erro ao cadastrar boletos: ' + (err?.message || 'Tente novamente.'));
    } finally {
      setSaving(false);
    }
  };

  const liveDiag = pastedText.trim() ? diagnoseBarcodeInput(pastedText) : null;

  const handleUseTypedFallback = () => {
    if (!liveDiag || liveDiag.digitsCount < 10) return;
    const todayIso = new Date().toISOString().split('T')[0];
    setDrafts([
      {
        id: `typed-${Date.now()}`,
        supplier: '',
        description: 'Boleto digitado',
        category: categories[0] || 'Insumos (Geral)',
        invoiceNumber: '',
        invoiceDate: '',
        dueDate: liveDiag.guessedDueDate || todayIso,
        amount: liveDiag.guessedAmount ?? 0,
        barcode: liveDiag.formattedPreview,
        nfeKey: '',
        paymentMethod: 'Boleto',
        sourceLabel: liveDiag.isValid ? 'Código validado Febraban' : 'Digitado manualmente (confira os dígitos)',
        barcodeVerified: liveDiag.isValid
      }
    ]);
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 1100, padding: '14px' }} onClick={onClose}>
      <div
        className="modal-content"
        style={{ maxWidth: '820px', width: '100%', maxHeight: '92vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <h3 style={{ fontSize: '1.22rem', color: '#F8FAFC', display: 'flex', alignItems: 'center', gap: '10px', margin: 0 }}>
            <Bot size={22} color="#38BDF8" />
            <span>Leitor de Nota Fiscal e Boletos (PDF / XML)</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer' }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Mensagem guia estilo chat */}
        <div
          style={{
            backgroundColor: 'rgba(56, 189, 248, 0.08)',
            border: '1px solid rgba(56, 189, 248, 0.28)',
            borderRadius: '12px',
            padding: '12px 14px',
            marginBottom: '14px',
            fontSize: '0.84rem',
            color: '#E2E8F0',
            lineHeight: 1.5
          }}
        >
          Envie o(s) arquivo(s) <strong>PDF da Nota Fiscal (DANFE) e/ou dos Boletos</strong> (ou arquivo XML) — ou cole o código/mensagem abaixo. Eu identifico o fornecedor, nº da nota, datas de vencimento, valores e separo o <strong>código de barras</strong> pronto para você copiar no banco.
        </div>

        {/* Área de envio / arrastar PDFs */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            handleAddFiles(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          style={{
            border: `2px dashed ${dragActive ? '#38BDF8' : 'rgba(148, 163, 184, 0.35)'}`,
            backgroundColor: dragActive ? 'rgba(56, 189, 248, 0.1)' : 'rgba(15, 23, 42, 0.6)',
            borderRadius: '14px',
            padding: '18px',
            textAlign: 'center',
            cursor: 'pointer',
            marginBottom: '12px'
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.xml,application/pdf,text/xml"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => {
              handleAddFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <UploadCloud size={28} color="#38BDF8" style={{ margin: '0 auto 6px' }} />
          <div style={{ fontWeight: 700, color: '#F8FAFC', fontSize: '0.92rem' }}>
            Clique para escolher ou arraste PDFs da Nota e dos Boletos aqui
          </div>
          <div style={{ fontSize: '0.76rem', color: '#94A3B8', marginTop: '3px' }}>
            Pode enviar vários PDFs juntos (ex.: 1 PDF da Nota Fiscal + 3 PDFs dos Boletos, ou 1 PDF único com tudo)
          </div>
        </div>

        {/* Arquivos anexados */}
        {selectedFiles.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
            {selectedFiles.map((f, idx) => (
              <span
                key={`${f.name}-${idx}`}
                className="badge badge-info"
                style={{ padding: '6px 10px', gap: '8px', fontSize: '0.78rem' }}
              >
                <FileText size={13} />
                <span>{f.name}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveFile(idx)}
                  style={{ background: 'none', border: 'none', color: '#FCA5A5', cursor: 'pointer', padding: 0 }}
                >
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
        )}

        {/* Campo para digitar ou colar código / mensagem do WhatsApp */}
        <div style={{ marginBottom: '14px' }}>
          <label className="form-label" style={{ fontSize: '0.78rem' }}>
            Ou digite / cole o código de barras ou mensagem do WhatsApp:
          </label>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
            <textarea
              className="input"
              rows={2}
              placeholder="Digite ou cole os 47 ou 48 dígitos do boleto (ou a mensagem do fornecedor)..."
              value={pastedText}
              onChange={(e) => {
                const val = e.target.value;
                setPastedText(val);
                if (parseSingleBarcodeInput(val)) {
                  runAnalysis(selectedFiles, val);
                }
              }}
              style={{ flex: 1, fontSize: '0.84rem', fontFamily: 'monospace', resize: 'vertical' }}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={analyzing}
              onClick={() => runAnalysis(selectedFiles, pastedText)}
              style={{ height: '42px', whiteSpace: 'nowrap' }}
            >
              {analyzing ? 'Lendo...' : 'Analisar Texto'}
            </button>
          </div>
          {liveDiag && liveDiag.digitsCount > 0 && (
            <div style={{
              marginTop: '6px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '8px',
              fontSize: '0.75rem',
              color: liveDiag.isValid ? '#34D399' : '#FBBF24'
            }}>
              <span>{liveDiag.message}</span>
              {!liveDiag.isValid && liveDiag.digitsCount >= 14 && drafts.length === 0 && (
                <button
                  type="button"
                  className="btn btn-gold btn-sm"
                  style={{ padding: '3px 10px', fontSize: '0.74rem' }}
                  onClick={handleUseTypedFallback}
                >
                  Usar código digitado assim mesmo
                </button>
              )}
            </div>
          )}
        </div>

        {/* Resposta do Assistente */}
        {analyzing && (
          <div style={{ padding: '14px', textAlign: 'center', color: '#38BDF8', fontSize: '0.88rem', fontWeight: 600 }}>
            Lendo documento(s) e decodificando boletos...
          </div>
        )}

        {analysis && !analyzing && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '14px' }}>
            {analysis.summaryMessages.map((msg, i) => (
              <div
                key={i}
                style={{
                  padding: '9px 12px',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(16, 185, 129, 0.1)',
                  border: '1px solid rgba(16, 185, 129, 0.3)',
                  color: '#A7F3D0',
                  fontSize: '0.8rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}
              >
                <CheckCircle2 size={15} color="#34D399" style={{ flexShrink: 0 }} />
                <span>{msg}</span>
              </div>
            ))}
            {analysis.warnings.map((w, i) => (
              <div
                key={i}
                style={{
                  padding: '9px 12px',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(245, 158, 11, 0.1)',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                  color: '#FDE68A',
                  fontSize: '0.8rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}
              >
                <AlertTriangle size={15} color="#FBBF24" style={{ flexShrink: 0 }} />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}

        {/* Pré-visualização editável dos boletos identificados */}
        {drafts.length > 0 && (
          <form onSubmit={handleSaveAll}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <strong style={{ fontSize: '0.94rem', color: '#F8FAFC' }}>
                Boletos Separados para Cadastro ({drafts.length} • Total {formatCurrency(drafts.reduce((a, b) => a + Number(b.amount || 0), 0))})
              </strong>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleAddBlankRow}>
                <Plus size={14} /> Adicionar Parcela
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '16px' }}>
              {drafts.map((d, idx) => (
                <div
                  key={d.id}
                  style={{
                    padding: '12px',
                    borderRadius: '12px',
                    backgroundColor: 'var(--bg-input)',
                    border: `1px solid ${d.barcodeVerified ? 'rgba(16, 185, 129, 0.38)' : 'var(--border-color)'}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span className="badge badge-info">Parcela {idx + 1}/{drafts.length}</span>
                      <span style={{ fontSize: '0.74rem', color: '#94A3B8' }}>{d.sourceLabel}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDrafts((prev) => prev.filter((_, i) => i !== idx))}
                      style={{ background: 'none', border: 'none', color: '#FB7185', cursor: 'pointer', fontSize: '0.76rem', display: 'flex', alignItems: 'center', gap: '4px' }}
                    >
                      <Trash2 size={14} /> Remover
                    </button>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '8px' }}>
                    <div>
                      <label className="form-label" style={{ fontSize: '0.72rem' }}>Fornecedor *</label>
                      <input
                        type="text"
                        className="input"
                        value={d.supplier}
                        onChange={(e) => handleUpdateDraft(idx, { supplier: e.target.value })}
                        required
                      />
                    </div>
                    <div>
                      <label className="form-label" style={{ fontSize: '0.72rem' }}>Descrição</label>
                      <input
                        type="text"
                        className="input"
                        value={d.description}
                        onChange={(e) => handleUpdateDraft(idx, { description: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="form-label" style={{ fontSize: '0.72rem' }}>Categoria</label>
                      <select
                        className="select"
                        value={d.category}
                        onChange={(e) => handleUpdateDraft(idx, { category: e.target.value })}
                      >
                        {categories.map((cat) => (
                          <option key={cat} value={cat}>{cat}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px' }}>
                    <div>
                      <label className="form-label" style={{ fontSize: '0.72rem' }}>Nº Nota Fiscal</label>
                      <input
                        type="text"
                        className="input"
                        value={d.invoiceNumber}
                        onChange={(e) => handleUpdateDraft(idx, { invoiceNumber: e.target.value })}
                        placeholder="Ex: 12345"
                      />
                    </div>
                    <div>
                      <label className="form-label" style={{ fontSize: '0.72rem' }}>Data da NF</label>
                      <input
                        type="date"
                        className="input"
                        value={d.invoiceDate}
                        onChange={(e) => handleUpdateDraft(idx, { invoiceDate: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="form-label" style={{ fontSize: '0.72rem' }}>Vencimento *</label>
                      <input
                        type="date"
                        className="input"
                        value={d.dueDate}
                        onChange={(e) => handleUpdateDraft(idx, { dueDate: e.target.value })}
                        required
                      />
                    </div>
                    <div>
                      <label className="form-label" style={{ fontSize: '0.72rem' }}>Valor (R$) *</label>
                      <input
                        type="number"
                        step="0.01"
                        className="input"
                        value={d.amount || ''}
                        onChange={(e) => handleUpdateDraft(idx, { amount: parseFloat(e.target.value) || 0 })}
                        required
                      />
                    </div>
                  </div>

                  {/* Código de Barras */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                      <label className="form-label" style={{ fontSize: '0.72rem', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Barcode size={14} color="#38BDF8" />
                        <span>Código de Barras / Linha Digitável</span>
                        {d.barcodeVerified && (
                          <span style={{ color: '#34D399', fontWeight: 700 }}>✓ Validado Febraban</span>
                        )}
                      </label>
                      {d.barcode.trim() && (
                        <button
                          type="button"
                          className={`btn btn-sm ${copiedIdx === idx ? 'btn-success' : 'btn-secondary'}`}
                          style={{ padding: '2px 8px', fontSize: '0.7rem' }}
                          onClick={() => handleCopyBarcode(idx, d.barcode)}
                        >
                          {copiedIdx === idx ? <Check size={12} /> : <Copy size={12} />}
                          <span>{copiedIdx === idx ? 'Copiado!' : 'Copiar'}</span>
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      className="input"
                      style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}
                      placeholder="Cole ou confira a linha digitável (47 ou 48 dígitos)..."
                      value={d.barcode}
                      onChange={(e) => handleBarcodeEdit(idx, e.target.value)}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                <CheckCircle2 size={16} />
                <span>{saving ? 'Cadastrando...' : `Cadastrar ${drafts.length} Boleto(s) em Insumos/Pagar`}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
