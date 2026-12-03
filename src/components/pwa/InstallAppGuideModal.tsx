import React, { useState, useEffect } from 'react';
import {
  Smartphone,
  Share,
  PlusSquare,
  MoreVertical,
  Download,
  CheckCircle2,
  X,
  AlertTriangle
} from 'lucide-react';
import { detectMobileInstallEnvironment, MobileInstallEnvironment } from '../../lib/pwaInstall';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface InstallAppGuideModalProps {
  isOpen: boolean;
  deferredPrompt: BeforeInstallPromptEvent | null;
  onClearDeferredPrompt: () => void;
  onMarkInstalled: () => void;
  onDismissForSession: () => void;
}

/**
 * Modal interativo que detecta iPhone/iOS ou Android e ensina passo a passo como baixar o aplicativo.
 */
export const InstallAppGuideModal: React.FC<InstallAppGuideModalProps> = ({
  isOpen,
  deferredPrompt,
  onClearDeferredPrompt,
  onMarkInstalled,
  onDismissForSession
}) => {
  const [env, setEnv] = useState<MobileInstallEnvironment>(() => detectMobileInstallEnvironment());
  const [selectedPlatform, setSelectedPlatform] = useState<'ios' | 'android'>(() =>
    env.isIOS ? 'ios' : 'android'
  );
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const currentEnv = detectMobileInstallEnvironment();
    setEnv(currentEnv);
    setSelectedPlatform(currentEnv.isIOS ? 'ios' : 'android');
  }, [isOpen]);

  if (!isOpen) return null;

  const handleAndroidPromptInstall = async () => {
    if (!deferredPrompt) return;
    setInstalling(true);
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        onClearDeferredPrompt();
        onMarkInstalled();
      }
    } catch {
      // Fallback to manual steps already visible below
    } finally {
      setInstalling(false);
    }
  };

  const detectedText = env.isIOS
    ? `Detectamos que você está no ${env.deviceLabel} (iOS)`
    : env.isAndroid
      ? 'Detectamos que você está no Celular Android'
      : 'Guia de Instalação no Celular';

  const iosSteps = [
    {
      number: 1,
      icon: <Share size={18} color="#38BDF8" />,
      title: 'Toque no botão Compartilhar',
      desc: env.isSafariIOS
        ? 'Na barra inferior (ou superior) do Safari, toque no ícone de quadrado com seta para cima.'
        : 'Toque no ícone de Compartilhar (quadrado com seta para cima) ou abra este link no Safari.'
    },
    {
      number: 2,
      icon: <PlusSquare size={18} color="#F59E0B" />,
      title: 'Escolha "Adicionar à Tela de Início"',
      desc: 'Role o menu para baixo até encontrar a opção com o símbolo "+" e toque nela.'
    },
    {
      number: 3,
      icon: <CheckCircle2 size={18} color="#34D399" />,
      title: 'Toque em "Adicionar" no canto superior',
      desc: 'Pronto! O ícone da Umami Zen vai aparecer na tela inicial e você poderá abrir como aplicativo.'
    }
  ];

  const androidSteps = [
    {
      number: 1,
      icon: <MoreVertical size={18} color="#38BDF8" />,
      title: deferredPrompt
        ? 'Toque no botão "Instalar Aplicativo Agora" acima'
        : 'Abra o menu do navegador (três pontinhos ⋮)',
      desc: deferredPrompt
        ? 'Ou, se preferir fazer manualmente, toque nos três pontinhos (⋮) no canto superior direito do Chrome.'
        : 'Toque nos três pontinhos (⋮) no canto superior direito do Chrome ou Samsung Internet.'
    },
    {
      number: 2,
      icon: <Download size={18} color="#F59E0B" />,
      title: 'Toque em "Instalar aplicativo"',
      desc: 'Em alguns celulares aparece como "Adicionar à tela inicial". Toque nessa opção.'
    },
    {
      number: 3,
      icon: <CheckCircle2 size={18} color="#34D399" />,
      title: 'Confirme tocando em "Instalar"',
      desc: 'Em poucos segundos o app Umami Zen será criado na sua tela inicial.'
    }
  ];

  const activeSteps = selectedPlatform === 'ios' ? iosSteps : androidSteps;

  return (
    <div
      className="modal-overlay"
      style={{ zIndex: 1200, padding: '16px' }}
      onClick={onDismissForSession}
    >
      <div
        className="modal-content"
        style={{
          maxWidth: '460px',
          width: '100%',
          padding: '22px',
          borderRadius: '20px',
          border: '1px solid rgba(245, 158, 11, 0.4)',
          backgroundColor: '#111827',
          boxShadow: '0 25px 60px rgba(0, 0, 0, 0.8)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', marginBottom: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <img
              src="/logo-umami-zen.png"
              alt="Umami Zen"
              style={{
                width: '46px',
                height: '46px',
                borderRadius: '12px',
                objectFit: 'cover',
                border: '1px solid rgba(245, 158, 11, 0.45)',
                flexShrink: 0
              }}
            />
            <div>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  color: '#FBBF24',
                  backgroundColor: 'rgba(245, 158, 11, 0.14)',
                  border: '1px solid rgba(245, 158, 11, 0.3)',
                  padding: '2px 8px',
                  borderRadius: '999px',
                  marginBottom: '4px'
                }}
              >
                <Smartphone size={12} />
                <span>{detectedText}</span>
              </span>
              <h3 style={{ fontSize: '1.08rem', color: '#F8FAFC', margin: 0, fontWeight: 800 }}>
                Baixe o App no seu Celular
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onDismissForSession}
            style={{
              background: 'rgba(255,255,255,0.06)',
              border: 'none',
              borderRadius: '8px',
              padding: '6px',
              color: '#94A3B8',
              cursor: 'pointer'
            }}
            title="Fechar por enquanto"
          >
            <X size={18} />
          </button>
        </div>

        <p style={{ fontSize: '0.82rem', color: '#CBD5E1', marginBottom: '14px', lineHeight: 1.45 }}>
          Instale o ícone da <strong>Umami Zen</strong> na tela inicial para abrir mais rápido e receber avisos corretamente.
        </p>

        {/* Seletor rápido de aparelho (pré-selecionado automaticamente) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px',
            padding: '4px',
            borderRadius: '10px',
            backgroundColor: '#0B1120',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            marginBottom: '14px'
          }}
        >
          <button
            type="button"
            onClick={() => setSelectedPlatform('ios')}
            style={{
              padding: '8px',
              borderRadius: '7px',
              border: 'none',
              cursor: 'pointer',
              fontSize: '0.78rem',
              fontWeight: 700,
              backgroundColor: selectedPlatform === 'ios' ? 'rgba(56, 189, 248, 0.18)' : 'transparent',
              color: selectedPlatform === 'ios' ? '#38BDF8' : '#94A3B8'
            }}
          >
            iPhone / iPad (iOS)
          </button>
          <button
            type="button"
            onClick={() => setSelectedPlatform('android')}
            style={{
              padding: '8px',
              borderRadius: '7px',
              border: 'none',
              cursor: 'pointer',
              fontSize: '0.78rem',
              fontWeight: 700,
              backgroundColor: selectedPlatform === 'android' ? 'rgba(16, 185, 129, 0.18)' : 'transparent',
              color: selectedPlatform === 'android' ? '#34D399' : '#94A3B8'
            }}
          >
            Celular Android
          </button>
        </div>

        {/* Aviso se estiver dentro do navegador interno do WhatsApp / Instagram */}
        {env.isInAppBrowser && (
          <div
            style={{
              marginBottom: '12px',
              padding: '10px 12px',
              borderRadius: '10px',
              backgroundColor: 'rgba(245, 158, 11, 0.12)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              color: '#FDE68A',
              fontSize: '0.78rem',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '8px',
              lineHeight: 1.4
            }}
          >
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>
              Você abriu pelo link dentro de outro app (WhatsApp/Instagram). Toque no menu e escolha{' '}
              <strong>{selectedPlatform === 'ios' ? 'Abrir no Safari' : 'Abrir no Chrome'}</strong> para conseguir instalar.
            </span>
          </div>
        )}

        {/* Botão direto de instalação no Android quando suportado pelo navegador */}
        {selectedPlatform === 'android' && deferredPrompt && (
          <button
            type="button"
            onClick={handleAndroidPromptInstall}
            disabled={installing}
            className="btn btn-gold"
            style={{
              width: '100%',
              padding: '12px',
              fontSize: '0.9rem',
              fontWeight: 800,
              marginBottom: '14px',
              justifyContent: 'center'
            }}
          >
            <Download size={18} />
            <span>{installing ? 'Instalando...' : 'Instalar Aplicativo Agora'}</span>
          </button>
        )}

        {/* Passo a passo visual */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '16px' }}>
          {activeSteps.map((step) => (
            <div
              key={step.number}
              style={{
                display: 'flex',
                gap: '12px',
                padding: '10px 12px',
                borderRadius: '12px',
                backgroundColor: 'rgba(15, 23, 42, 0.75)',
                border: '1px solid rgba(255, 255, 255, 0.08)'
              }}
            >
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(255, 255, 255, 0.06)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}
              >
                {step.icon}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#F8FAFC' }}>
                  {step.number}. {step.title}
                </div>
                <div style={{ fontSize: '0.76rem', color: '#94A3B8', marginTop: '2px', lineHeight: 1.4 }}>
                  {step.desc}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <button
            type="button"
            className="btn btn-success"
            style={{ width: '100%', padding: '11px', fontSize: '0.86rem', justifyContent: 'center' }}
            onClick={onMarkInstalled}
          >
            <CheckCircle2 size={16} />
            <span>Já baixei o aplicativo (não mostrar mais)</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            style={{ width: '100%', padding: '9px', fontSize: '0.8rem', justifyContent: 'center' }}
            onClick={onDismissForSession}
          >
            Lembrar depois
          </button>
        </div>

        <p style={{ fontSize: '0.7rem', color: '#64748B', textAlign: 'center', marginTop: '10px', marginBottom: 0 }}>
          Quando você baixar e abrir pelo ícone na tela inicial, este aviso para de aparecer automaticamente.
        </p>
      </div>
    </div>
  );
};
