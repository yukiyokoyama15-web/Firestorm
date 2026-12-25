import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bot,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { gameAudio } from '../game/audio';
import {
  handleFirebaseRedirectLogin,
  loginWithFirebaseAccount,
  loginWithFirebaseGoogle,
  registerWithFirebaseAccount,
  validateFirebaseNicknameLocal,
} from '../game/firebaseBackend';
import { getCustomServerUrl, getServerBaseUrl, onlineClient } from '../game/network';
import { OnboardingStep, ServerHealthInfo, ServerUser } from '../game/types';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (resp: { credential?: string }) => void;
          }) => void;
          renderButton: (
            el: HTMLElement,
            opts: {
              theme?: string;
              size?: string;
              text?: string;
              shape?: string;
              width?: number;
            }
          ) => void;
        };
      };
    };
  }
}

interface AuthOverlayProps {
  health: ServerHealthInfo | null;
  step: OnboardingStep;
  onStepChange: (step: OnboardingStep) => void;
  onBack?: () => void;
  onAuthenticated: (user: ServerUser, isNewAccount: boolean) => void;
  onEnterLobbyAfterJump: () => void;
  onPlayGuest?: () => void;
  onConfigureServerUrl?: (url: string) => Promise<boolean>;
}

interface NickStatus {
  checking: boolean;
  valid: boolean;
  available: boolean;
  message: string;
  suggestions: string[];
}

function formatFirebaseAuthError(err: unknown, mode: 'google' | 'account' = 'google'): string {
  const raw = err instanceof Error ? err.message : String(err);
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '127.0.0.1';

  if (code === 'auth/unauthorized-domain' || raw.includes('unauthorized-domain')) {
    return `Domínio "${hostname}" ainda não está liberado no Firebase. Adicione exatamente "${hostname}" em Authentication → Settings → Authorized domains e salve.`;
  }
  if (code === 'auth/email-already-in-use' || raw.includes('email-already-in-use')) {
    return 'Este nick já está em uso! Volte e escolha outro.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    raw.includes('invalid-credential') ||
    raw.includes('wrong-password') ||
    raw.includes('user-not-found')
  ) {
    return 'Nick ou senha incorretos.';
  }
  if (code === 'auth/weak-password' || raw.includes('weak-password')) {
    return 'A senha deve ter pelo menos 6 caracteres.';
  }
  if (code === 'auth/too-many-requests' || raw.includes('too-many-requests')) {
    return 'Muitas tentativas seguidas. Aguarde um instante e tente novamente.';
  }
  if (code === 'auth/popup-closed-by-user' || raw.includes('popup-closed-by-user')) {
    return 'A janela de login do Google foi fechada antes de concluir. Tente novamente.';
  }
  if (code === 'auth/popup-blocked' || raw.includes('popup-blocked')) {
    return 'O popup do Google foi bloqueado. Permita popups e tente novamente.';
  }
  if (code === 'auth/cancelled-popup-request') {
    return 'Login cancelado porque outra tentativa foi aberta.';
  }
  if (code === 'auth/operation-not-allowed' || raw.includes('operation-not-allowed')) {
    return mode === 'account'
      ? 'Ative o provedor "E-mail/senha" no Firebase Console (Authentication → Sign-in method → E-mail/senha → Ativar) para usar o modo normal no EXE.'
      : 'Login com Google está desativado no Firebase Console (Authentication → Sign-in method → Google).';
  }
  if (code === 'auth/network-request-failed' || raw.includes('network-request-failed')) {
    return 'Sem conexão com o Firebase. Verifique sua internet e tente novamente.';
  }
  return raw || 'Falha na autenticação.';
}

export const AuthOverlay: React.FC<AuthOverlayProps> = ({
  health,
  step,
  onStepChange,
  onBack,
  onAuthenticated,
  onEnterLobbyAfterJump,
  onPlayGuest,
  onConfigureServerUrl,
}) => {
  const useFirebaseAccountMode = !health?.ok;

  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverUrlDraft, setServerUrlDraft] = useState(() => getCustomServerUrl() || getServerBaseUrl());
  const [serverTestMsg, setServerTestMsg] = useState<string | null>(null);
  const [testingServer, setTestingServer] = useState(false);

  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  // Anti-Bot State (Server challenge + SHA-256 PoW + hidden honeypot)
  const [challengeToken, setChallengeToken] = useState('');
  const [challengeQuestion, setChallengeQuestion] = useState('Carregando desafio...');
  const [powNonce, setPowNonce] = useState('');
  const [powReady, setPowReady] = useState(false);
  const [mathAnswer, setMathAnswer] = useState('');
  const [honeypotWebsite, setHoneypotWebsite] = useState('');

  // Unique Nickname Live Status
  const [nickStatus, setNickStatus] = useState<NickStatus>({
    checking: false,
    valid: false,
    available: false,
    message: '',
    suggestions: [],
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [jumpShoutVisible, setJumpShoutVisible] = useState(false);
  const [jumpSkipVisible, setJumpSkipVisible] = useState(false);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  const clientId = health?.googleClientId || (import.meta.env.VITE_GOOGLE_CLIENT_ID as string) || '';

  // Local Anti-Bot answer used when running standalone desktop (no Express /api server)
  const localMathExpectedRef = useRef<number | null>(null);

  const loadChallenge = useCallback(async () => {
    setPowReady(false);
    setPowNonce('');
    setMathAnswer('');
    if (useFirebaseAccountMode) {
      const a = Math.floor(Math.random() * 9) + 2;
      const b = Math.floor(Math.random() * 9) + 1;
      localMathExpectedRef.current = a + b;
      const salt = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setChallengeToken(`local-${salt}`);
      setChallengeQuestion(`Quanto é ${a} + ${b}?`);
      try {
        const nonce = await onlineClient.solveProofOfWork(salt, '00');
        setPowNonce(nonce);
      } catch {
        setPowNonce('local-ok');
      }
      setPowReady(true);
      return;
    }
    try {
      const ch = await onlineClient.fetchAuthChallenge();
      localMathExpectedRef.current = null;
      setChallengeToken(ch.challengeToken);
      setChallengeQuestion(ch.question);
      const nonce = await onlineClient.solveProofOfWork(ch.powSalt, ch.powPrefix);
      setPowNonce(nonce);
      setPowReady(true);
    } catch {
      const a = Math.floor(Math.random() * 9) + 2;
      const b = Math.floor(Math.random() * 9) + 1;
      localMathExpectedRef.current = a + b;
      const salt = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setChallengeToken(`local-${salt}`);
      setChallengeQuestion(`Quanto é ${a} + ${b}?`);
      setPowNonce('local-ok');
      setPowReady(true);
    }
  }, [useFirebaseAccountMode]);

  useEffect(() => {
    void loadChallenge();
  }, [loadChallenge, step === 'login']);

  useEffect(() => {
    let active = true;
    handleFirebaseRedirectLogin()
      .then((fbProfile) => {
        if (active && fbProfile) {
          onAuthenticated(fbProfile, false);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [onAuthenticated]);

  // Dramatic shout & skip timing during the Plane Jump finale
  useEffect(() => {
    if (step !== 'jump') {
      setJumpShoutVisible(false);
      setJumpSkipVisible(false);
      return;
    }
    const shoutTimer = window.setTimeout(() => setJumpShoutVisible(true), 850);
    const skipTimer = window.setTimeout(() => setJumpSkipVisible(true), 1600);
    return () => {
      window.clearTimeout(shoutTimer);
      window.clearTimeout(skipTimer);
    };
  }, [step]);

  // Debounced real-time check for unique nickname (Express API on web, local validator on desktop)
  useEffect(() => {
    if (step === 'login' || step === 'jump') return;
    const trimmed = nickname.trim();
    if (!trimmed) {
      setNickStatus({
        checking: false,
        valid: false,
        available: false,
        message: '',
        suggestions: [],
      });
      return;
    }

    if (useFirebaseAccountMode) {
      const res = validateFirebaseNicknameLocal(trimmed);
      setNickStatus({
        checking: false,
        valid: res.valid,
        available: res.valid,
        message: res.valid
          ? `Nick "${res.normalized}" válido! (unicidade verificada ao criar)`
          : res.reason || 'Nick inválido.',
        suggestions: res.suggestions,
      });
      return;
    }

    let cancelled = false;
    setNickStatus((prev) => ({ ...prev, checking: true }));

    const timer = window.setTimeout(async () => {
      try {
        const res = await onlineClient.checkNickname(trimmed);
        if (cancelled) return;
        setNickStatus({
          checking: false,
          valid: res.valid,
          available: res.available,
          message: res.available
            ? `Nick "${res.normalized}" disponível!`
            : res.reason || 'Nick indisponível.',
          suggestions: res.suggestions || [],
        });
      } catch {
        if (cancelled) return;
        const fallback = validateFirebaseNicknameLocal(trimmed);
        setNickStatus({
          checking: false,
          valid: fallback.valid,
          available: fallback.valid,
          message: fallback.valid
            ? `Nick "${fallback.normalized}" válido! (Firebase)`
            : fallback.reason || 'Nick inválido.',
          suggestions: fallback.suggestions,
        });
      }
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [useFirebaseAccountMode, nickname, step]);

  // Google Sign-In ONLY when VITE_GOOGLE_CLIENT_ID is actually configured (Login tab only)
  useEffect(() => {
    if (step !== 'login' || !clientId || !googleBtnRef.current) return;

    const initGoogleButton = () => {
      if (!window.google?.accounts?.id || !googleBtnRef.current) return;
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async (resp) => {
          if (!resp.credential) return;
          setLoading(true);
          setError(null);
          try {
            const user = await onlineClient.loginWithGoogle({ idToken: resp.credential });
            onAuthenticated(user, false);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Erro ao entrar com Google.');
          } finally {
            setLoading(false);
          }
        },
      });
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'filled_black',
        size: 'large',
        text: 'signin_with',
        shape: 'rectangular',
        width: 340,
      });
    };

    if (window.google?.accounts?.id) {
      initGoogleButton();
      return;
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existingScript) {
      existingScript.addEventListener('load', initGoogleButton);
      return () => existingScript.removeEventListener('load', initGoogleButton);
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGoogleButton;
    document.head.appendChild(script);
    return () => {
      script.onload = null;
    };
  }, [clientId, onAuthenticated, step]);

  const handleAdvanceFromName = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = nickname.trim();
    if (trimmed.length < 3) {
      setError('Digite um nick com pelo menos 3 caracteres.');
      return;
    }
    if (useFirebaseAccountMode) {
      const check = validateFirebaseNicknameLocal(trimmed);
      setNickStatus({
        checking: false,
        valid: check.valid,
        available: check.valid,
        message: check.valid
          ? `Nick "${check.normalized}" válido!`
          : check.reason || 'Nick inválido.',
        suggestions: check.suggestions,
      });
      if (!check.valid) {
        setError(check.reason || 'Nick inválido.');
        return;
      }
      gameAudio.playUiClick();
      onStepChange('password');
      return;
    }
    setLoading(true);
    try {
      const check = await onlineClient.checkNickname(trimmed);
      setNickStatus({
        checking: false,
        valid: check.valid,
        available: check.available,
        message: check.available ? `Nick "${check.normalized}" disponível!` : check.reason || 'Indisponível.',
        suggestions: check.suggestions || [],
      });
      if (!check.valid || !check.available) {
        setError(check.reason || 'Este nick já está em uso! Escolha outro.');
        return;
      }
      gameAudio.playUiClick();
      onStepChange('password');
    } catch {
      const fallback = validateFirebaseNicknameLocal(trimmed);
      if (!fallback.valid) {
        setError(fallback.reason || 'Nick inválido.');
        return;
      }
      gameAudio.playUiClick();
      onStepChange('password');
    } finally {
      setLoading(false);
    }
  };

  const handleAdvanceFromPassword = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 6) {
      setError('A senha deve ter no mínimo 6 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setError('As senhas não conferem.');
      return;
    }
    gameAudio.playUiClick();
    onStepChange('botcheck');
  };

  const handleRegisterFinal = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!powReady || !challengeToken) {
      setError('Aguarde a validação Anti-Bot SHA-256 terminar.');
      return;
    }
    const parsedAnswer = Number(mathAnswer.trim());
    if (!mathAnswer.trim() || !Number.isFinite(parsedAnswer)) {
      setError('Responda ao cálculo da verificação Anti-Bot.');
      return;
    }
    if (honeypotWebsite.trim()) {
      setError('Verificação Anti-Bot falhou.');
      return;
    }

    setLoading(true);
    try {
      if (useFirebaseAccountMode || localMathExpectedRef.current !== null) {
        if (localMathExpectedRef.current === null || parsedAnswer !== localMathExpectedRef.current) {
          setError('Resposta do cálculo Anti-Bot incorreta. Tente novamente.');
          void loadChallenge();
          return;
        }
        const user = await registerWithFirebaseAccount(nickname.trim(), password);
        onAuthenticated(user, true);
        onStepChange('jump');
        return;
      }
      const user = await onlineClient.registerAccount({
        name: nickname.trim(),
        password,
        challengeToken,
        mathAnswer: parsedAnswer,
        powNonce,
        website: honeypotWebsite,
      });
      onAuthenticated(user, true);
      onStepChange('jump');
    } catch (err) {
      setError(formatFirebaseAuthError(err, 'account'));
      void loadChallenge();
    } finally {
      setLoading(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedNick = nickname.trim();
    if (trimmedNick.length < 3) {
      setError('Digite seu nick.');
      return;
    }
    if (password.length < 6) {
      setError('Digite sua senha (mínimo 6 caracteres).');
      return;
    }
    if (!powReady || !challengeToken) {
      setError('Aguarde a validação Anti-Bot SHA-256 terminar.');
      return;
    }
    const parsedAnswer = Number(mathAnswer.trim());
    if (!mathAnswer.trim() || !Number.isFinite(parsedAnswer)) {
      setError('Responda ao cálculo da verificação Anti-Bot.');
      return;
    }

    setLoading(true);
    try {
      if (useFirebaseAccountMode || localMathExpectedRef.current !== null) {
        if (localMathExpectedRef.current === null || parsedAnswer !== localMathExpectedRef.current) {
          setError('Resposta do cálculo Anti-Bot incorreta. Tente novamente.');
          void loadChallenge();
          return;
        }
        const user = await loginWithFirebaseAccount(trimmedNick, password);
        onAuthenticated(user, false);
        return;
      }
      const user = await onlineClient.loginAccount({
        name: trimmedNick,
        password,
        challengeToken,
        mathAnswer: parsedAnswer,
        powNonce,
        website: honeypotWebsite,
      });
      onAuthenticated(user, false);
    } catch (err) {
      setError(formatFirebaseAuthError(err, 'account'));
      void loadChallenge();
    } finally {
      setLoading(false);
    }
  };

  const handleFirebaseGoogleLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      const fbProfile = await loginWithFirebaseGoogle();
      gameAudio.playUiClick();
      onAuthenticated(fbProfile, false);
    } catch (err) {
      setError(formatFirebaseAuthError(err, 'google'));
    } finally {
      setLoading(false);
    }
  };

  // --- STEP 4: DRAMATIC PLANE JUMP & BATTLE CRY ("QUE COMEÇE A BATALHA!") ---
  if (step === 'jump') {
    return (
      <div className="fixed inset-0 z-40 pointer-events-none flex flex-col justify-between overflow-hidden">
        {/* Speed wind streaks */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-75">
          <div className="splash-wind-streak left-[12%]" style={{ animationDelay: '0s' }} />
          <div className="splash-wind-streak left-[29%]" style={{ animationDelay: '0.25s' }} />
          <div className="splash-wind-streak left-[54%]" style={{ animationDelay: '0.5s' }} />
          <div className="splash-wind-streak left-[76%]" style={{ animationDelay: '0.15s' }} />
          <div className="splash-wind-streak left-[90%]" style={{ animationDelay: '0.4s' }} />
        </div>

        {/* Top badge */}
        <div className="relative z-10 flex items-center justify-between px-5 pt-5">
          <div className="rounded-lg border border-amber-400/50 bg-zinc-950/85 px-3 py-1.5 text-xs font-display font-bold tracking-wider text-amber-300 shadow-lg">
            RECRUTA: <span className="text-white">{nickname.trim().toUpperCase()}</span>
          </div>
          {jumpSkipVisible && (
            <button
              type="button"
              onClick={onEnterLobbyAfterJump}
              className="pointer-events-auto rounded-lg border border-white/25 bg-zinc-950/85 hover:bg-amber-500 hover:text-zinc-950 px-3.5 py-1.5 font-display text-xs font-black tracking-wider text-white shadow-lg transition-colors cursor-pointer"
            >
              IR PARA O LOBBY &gt;&gt;
            </button>
          )}
        </div>

        {/* Center/Bottom Dramatic Battle Shout */}
        <div className="relative z-10 mt-auto pb-12 sm:pb-16 px-4 text-center">
          {jumpShoutVisible && (
            <div className="mx-auto max-w-2xl animate-booyah-fade-in space-y-2">
              <div className="inline-block rounded-full border border-red-500/60 bg-red-950/90 px-4 py-1 font-display text-[11px] font-black tracking-[0.25em] text-red-300 uppercase shadow-lg">
                KAEL · SALTO EM FORMAÇÃO
              </div>
              <h1 className="font-display text-3xl sm:text-5xl md:text-6xl font-black italic tracking-wider text-white drop-shadow-[0_6px_22px_rgba(0,0,0,0.95)]">
                <span className="bg-gradient-to-r from-yellow-300 via-amber-400 to-red-500 bg-clip-text text-transparent">
                  “QUE COMEÇE A BATALHA!”
                </span>
              </h1>
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- STEPS 1–3 (3D Red Character Close-Up Onboarding) & LOGIN ---
  const characterBubbleText =
    step === 'name'
      ? 'E aí, recruta! Chegando pro combate...'
      : step === 'password'
      ? 'Virei de costas! Não estou olhando 🔒'
      : step === 'botcheck'
      ? 'Só falta provar que não é um robô!'
      : 'Pronto pra voltar à ilha?';

  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-between p-4 sm:p-6 overflow-y-auto pointer-events-none">
      {/* Top Bar */}
      <div className="pointer-events-auto mx-auto flex w-full max-w-6xl items-center justify-between">
        {onBack ? (
          <button
            onClick={onBack}
            className="flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-950/90 px-3.5 py-2 text-xs sm:text-sm font-semibold text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer shadow-lg"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar
          </button>
        ) : (
          <div />
        )}

        <div className="relative flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/90 px-3 py-1.5 text-xs text-zinc-300 shadow-lg">
          <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
            <Globe className="h-3.5 w-3.5" />
            {health?.ok ? 'Servidor Online' : 'Online P2P Firebase'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="flex items-center gap-1 font-mono-num text-zinc-300">
            <Users className="h-3.5 w-3.5 text-amber-400" />
            {health?.onlinePlayers ?? 0} em sala
          </span>
          {onConfigureServerUrl && (
            <button
              type="button"
              onClick={() => {
                setServerTestMsg(null);
                setShowServerConfig((v) => !v);
              }}
              className="ml-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-bold text-amber-300 hover:bg-zinc-800 cursor-pointer"
            >
              Servidor
            </button>
          )}
          {showServerConfig && onConfigureServerUrl && (
            <div className="absolute right-0 top-full mt-2 w-72 sm:w-80 rounded-xl border border-zinc-700 bg-zinc-950/98 p-3 shadow-2xl space-y-2 z-50">
              <div className="text-[11px] font-bold text-amber-300">
                Endereço do Servidor Online (Opcional)
              </div>
              <p className="text-[10px] text-zinc-400 leading-snug">
                No APK, o multiplayer funciona direto via Firebase P2P. Se tiver um servidor dedicado, cole a URL abaixo:
              </p>
              <input
                type="url"
                value={serverUrlDraft}
                onChange={(e) => setServerUrlDraft(e.target.value)}
                placeholder="https://seu-servidor.com"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white placeholder-zinc-500 focus:border-amber-500 focus:outline-none"
              />
              {serverTestMsg && (
                <div className="text-[10px] font-semibold text-amber-200">{serverTestMsg}</div>
              )}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={testingServer}
                  onClick={async () => {
                    setTestingServer(true);
                    setServerTestMsg(null);
                    const ok = await onConfigureServerUrl(serverUrlDraft);
                    setServerTestMsg(
                      ok
                        ? 'Conectado ao servidor dedicado!'
                        : 'Servidor inacessível — usando Firebase P2P automaticamente.'
                    );
                    setTestingServer(false);
                  }}
                  className="flex-1 rounded-lg bg-amber-500 py-1.5 text-[11px] font-black text-zinc-950 hover:bg-amber-400 disabled:opacity-60 cursor-pointer"
                >
                  {testingServer ? 'Testando...' : 'Testar & Salvar'}
                </button>
                <button
                  type="button"
                  disabled={testingServer}
                  onClick={async () => {
                    setServerUrlDraft('');
                    await onConfigureServerUrl('');
                    setServerTestMsg('Modo padrão (Firebase P2P) restaurado.');
                  }}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-300 hover:bg-zinc-800 cursor-pointer"
                >
                  Padrão
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Main Split Area: 3D Character Left/Top + Speech Bubble + Form Card Right/Bottom */}
      <div className="mx-auto my-auto flex w-full max-w-6xl flex-col md:flex-row items-center justify-between gap-4 py-2">
        {/* Left / Top Space over 3D Character Head & Neck */}
        <div className="flex flex-col items-center md:items-start justify-end min-h-[195px] sm:min-h-[240px] md:min-h-[380px] md:w-1/2 pb-2 md:pb-8">
          <div className="animate-booyah-fade-in rounded-2xl border border-red-500/50 bg-zinc-950/92 px-4 py-2.5 shadow-[0_8px_28px_rgba(0,0,0,0.85)] max-w-xs text-center md:text-left">
            <div className="text-[10px] font-display font-black tracking-widest text-red-400 uppercase">
              KAEL · PERSONAGEM 3D
            </div>
            <div className="mt-0.5 text-xs sm:text-sm font-bold text-white">
              “{characterBubbleText}”
            </div>
          </div>
        </div>

        {/* Right / Bottom Interactive Card */}
        <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-zinc-700/90 bg-zinc-950/94 p-5 sm:p-6 shadow-[0_16px_48px_rgba(0,0,0,0.9)] space-y-4">
          {step !== 'login' && (
            <div className="flex items-center justify-between text-[11px] font-bold text-zinc-400">
              <span className="text-amber-400 font-display tracking-wider uppercase">
                CRIAR CONTA · ETAPA{' '}
                {step === 'name' ? '1/3' : step === 'password' ? '2/3' : '3/3'}
              </span>
              <div className="flex items-center gap-1.5">
                <span className={`h-2 w-6 rounded-full ${step === 'name' ? 'bg-amber-400' : 'bg-emerald-500'}`} />
                <span
                  className={`h-2 w-6 rounded-full ${
                    step === 'password'
                      ? 'bg-amber-400'
                      : step === 'botcheck'
                      ? 'bg-emerald-500'
                      : 'bg-zinc-800'
                  }`}
                />
                <span className={`h-2 w-6 rounded-full ${step === 'botcheck' ? 'bg-amber-400' : 'bg-zinc-800'}`} />
              </div>
            </div>
          )}

          {/* STEP 1: QUAL VAI SER SEU NOME? */}
          {step === 'name' && (
            <form onSubmit={handleAdvanceFromName} className="space-y-4">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-black tracking-wide text-white">
                  QUAL VAI SER SEU NOME?
                </h1>
                <p className="mt-1 text-xs text-zinc-400">
                  Escolha um nick único de combate entre 3 e 18 caracteres.
                </p>
              </div>

              <div>
                <div className="relative">
                  <input
                    type="text"
                    maxLength={18}
                    autoFocus
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="Ex: LoboBR_99"
                    autoComplete="username"
                    className={`w-full rounded-xl border bg-zinc-900 px-4 py-3 pr-10 text-sm font-semibold text-white placeholder-zinc-500 focus:outline-none ${
                      nickname.trim().length > 0 && !nickStatus.checking
                        ? nickStatus.valid && nickStatus.available
                          ? 'border-emerald-500/80 focus:border-emerald-400'
                          : 'border-red-500/80 focus:border-red-400'
                        : 'border-zinc-700 focus:border-amber-500'
                    }`}
                  />
                  {nickname.trim().length > 0 && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2">
                      {nickStatus.checking ? (
                        <RefreshCw className="h-4 w-4 animate-spin text-amber-400" />
                      ) : nickStatus.valid && nickStatus.available ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      ) : (
                        <XCircle className="h-4 w-4 text-red-400" />
                      )}
                    </div>
                  )}
                </div>

                {nickname.trim().length > 0 && nickStatus.message && !nickStatus.checking && (
                  <div className="mt-1.5 space-y-1.5">
                    <p
                      className={`text-[11px] font-medium ${
                        nickStatus.valid && nickStatus.available ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {nickStatus.message}
                    </p>
                    {nickStatus.suggestions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] text-zinc-400">Sugestões:</span>
                        {nickStatus.suggestions.map((sug) => (
                          <button
                            key={sug}
                            type="button"
                            onClick={() => setNickname(sug)}
                            className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                          >
                            {sug}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {error && (
                <div className="flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 py-3 font-display text-sm sm:text-base font-black tracking-wider text-zinc-950 transition-colors cursor-pointer"
              >
                <span>{loading ? 'VERIFICANDO...' : 'PRÓXIMO'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => void handleFirebaseGoogleLogin()}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-emerald-500/60 bg-emerald-950/60 hover:bg-emerald-900/70 disabled:opacity-60 py-2.5 font-display text-xs sm:text-sm font-black tracking-wide text-emerald-200 transition-colors cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                <span>ENTRAR COM GOOGLE (FIREBASE)</span>
              </button>

              {onPlayGuest && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={onPlayGuest}
                  className="w-full flex items-center justify-center gap-2 rounded-xl border border-zinc-600 bg-zinc-900 hover:bg-zinc-800 hover:border-amber-400/70 disabled:opacity-60 py-2.5 font-display text-xs sm:text-sm font-black tracking-wide text-white transition-colors cursor-pointer"
                >
                  <UserCheck className="h-4 w-4 text-amber-400" />
                  <span>MODO CONVIDADO</span>
                </button>
              )}

              <div className="pt-2 border-t border-zinc-800/80 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    onStepChange('login');
                  }}
                  className="text-xs font-semibold text-zinc-400 hover:text-amber-400 transition-colors cursor-pointer"
                >
                  Já tenho conta · Entrar direto
                </button>
              </div>
            </form>
          )}

          {/* STEP 2: SENHA (KAEL VIRA DE COSTA) */}
          {step === 'password' && (
            <form onSubmit={handleAdvanceFromPassword} className="space-y-4">
              <div>
                <h1 className="font-display text-2xl font-black tracking-wide text-white">
                  SUA SENHA SECRETA
                </h1>
                <p className="mt-1 text-xs text-zinc-400">
                  Kael virou de costas! Crie uma senha com pelo menos 6 caracteres.
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1">Senha</label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
                    <input
                      type={showPass ? 'text' : 'password'}
                      maxLength={64}
                      autoFocus
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      autoComplete="new-password"
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-900 pl-10 pr-10 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-amber-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                    >
                      {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1">
                    Confirmar Senha
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
                    <input
                      type={showPass ? 'text' : 'password'}
                      maxLength={64}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repita sua senha"
                      autoComplete="new-password"
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-900 pl-10 pr-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {error && (
                <div className="flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    onStepChange('name');
                  }}
                  className="rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-4 py-3 text-xs font-bold text-zinc-300 cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 py-3 font-display text-sm sm:text-base font-black tracking-wider text-zinc-950 transition-colors cursor-pointer"
                >
                  <span>CONTINUAR</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </form>
          )}

          {/* STEP 3: VERIFICAÇÃO ANTI-BOT -> DEPOIS PULA DO AVIÃO */}
          {step === 'botcheck' && (
            <form onSubmit={handleRegisterFinal} className="space-y-4">
              {/* Hidden Honeypot Anti-Bot Trap */}
              <div className="hidden" aria-hidden="true">
                <label htmlFor="website_trap">Website</label>
                <input
                  id="website_trap"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypotWebsite}
                  onChange={(e) => setHoneypotWebsite(e.target.value)}
                />
              </div>

              <div>
                <h1 className="font-display text-2xl font-black tracking-wide text-white">
                  VERIFICAÇÃO ANTI-BOT
                </h1>
                <p className="mt-1 text-xs text-zinc-400">
                  Resolva o desafio para confirmar que você é humano e pular do avião!
                </p>
              </div>

              <div className="rounded-xl border border-sky-500/40 bg-sky-950/30 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-sky-300">
                    <Bot className="h-4 w-4" />
                    Verificação Humana
                  </span>
                  <button
                    type="button"
                    onClick={() => void loadChallenge()}
                    className="flex items-center gap-1 text-[11px] font-semibold text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Trocar
                  </button>
                </div>

                <div className="flex items-center gap-2.5">
                  <div className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-sm font-bold text-amber-300">
                    {challengeQuestion}
                  </div>
                  <input
                    type="number"
                    inputMode="numeric"
                    autoFocus
                    value={mathAnswer}
                    onChange={(e) => setMathAnswer(e.target.value)}
                    placeholder="Resp."
                    className="w-24 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-center font-mono-num text-sm font-bold text-white placeholder-zinc-500 focus:border-sky-400 focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-between text-[11px]">
                  <span className={powReady ? 'text-emerald-400 font-semibold' : 'text-amber-300'}>
                    {powReady ? '✓ Escudo Anti-Bot validado' : 'Validando proteção SHA-256...'}
                  </span>
                  <span className="flex items-center gap-1 text-zinc-400">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                    Conta protegida
                  </span>
                </div>
              </div>

              {error && (
                <div className="flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    onStepChange('password');
                  }}
                  className="rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-4 py-3 text-xs font-bold text-zinc-300 cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  disabled={loading || !powReady}
                  className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-110 disabled:opacity-60 py-3 font-display text-sm sm:text-base font-black tracking-wider text-zinc-950 transition-all cursor-pointer shadow-lg"
                >
                  <UserPlus className="h-4 w-4" />
                  {loading ? 'CRIANDO CONTA...' : 'CONFIRMAR E SALTAR!'}
                </button>
              </div>
            </form>
          )}

          {/* LOGIN TAB (SEM CINEMATICA DE CRIAÇÃO) */}
          {step === 'login' && (
            <form onSubmit={handleLoginSubmit} className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h1 className="font-display text-2xl font-black tracking-wide text-white">
                  ENTRAR NA CONTA
                </h1>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    onStepChange('name');
                  }}
                  className="text-xs font-bold text-amber-400 hover:text-amber-300 cursor-pointer"
                >
                  Criar Nova Conta
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1">Nick</label>
                <input
                  type="text"
                  maxLength={18}
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="Seu nick cadastrado"
                  autoComplete="username"
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1">Senha</label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    maxLength={64}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Sua senha"
                    autoComplete="current-password"
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-900 pl-10 pr-10 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-amber-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-sky-500/30 bg-sky-950/20 p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-sky-300">
                  <span className="flex items-center gap-1.5">
                    <Bot className="h-3.5 w-3.5" /> Verificação Anti-Bot
                  </span>
                  <button
                    type="button"
                    onClick={() => void loadChallenge()}
                    className="flex items-center gap-1 text-[10px] font-semibold text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" /> Trocar
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-bold text-amber-300">
                    {challengeQuestion}
                  </div>
                  <input
                    type="number"
                    inputMode="numeric"
                    value={mathAnswer}
                    onChange={(e) => setMathAnswer(e.target.value)}
                    placeholder="Resp."
                    className="w-20 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-2 text-center font-mono-num text-sm font-bold text-white focus:border-sky-400 focus:outline-none"
                  />
                </div>
              </div>

              {error && (
                <div className="flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !powReady}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 py-3 font-display text-sm font-black tracking-wider text-zinc-950 transition-colors cursor-pointer"
              >
                <KeyRound className="h-4 w-4" />
                {loading ? 'ENTRANDO...' : 'ENTRAR NO LOBBY'}
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => void handleFirebaseGoogleLogin()}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-emerald-500/60 bg-emerald-950/60 hover:bg-emerald-900/70 disabled:opacity-60 py-2.5 font-display text-xs sm:text-sm font-black tracking-wide text-emerald-200 transition-colors cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                <span>ENTRAR COM GOOGLE (FIREBASE)</span>
              </button>

              {onPlayGuest && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={onPlayGuest}
                  className="w-full flex items-center justify-center gap-2 rounded-xl border border-zinc-600 bg-zinc-900 hover:bg-zinc-800 hover:border-amber-400/70 disabled:opacity-60 py-2.5 font-display text-xs sm:text-sm font-black tracking-wide text-white transition-colors cursor-pointer"
                >
                  <UserCheck className="h-4 w-4 text-amber-400" />
                  <span>MODO CONVIDADO</span>
                </button>
              )}

              {clientId && (
                <div className="pt-2 flex flex-col items-center">
                  <div ref={googleBtnRef} className="min-h-[44px] flex items-center justify-center" />
                </div>
              )}
            </form>
          )}
        </div>
      </div>

      <div />
    </div>
  );
};
