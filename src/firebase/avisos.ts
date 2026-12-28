import { deleteToken, getMessaging, getToken, isSupported } from 'firebase/messaging';
import { USAR_EMULADOR, app } from './conexao';
import { garantirSessao } from './sessao';

export type Suporte = 'ok' | 'instalar' | 'nao' | 'sem-configuracao';

export async function verificarSuporte(): Promise<Suporte> {
  if (USAR_EMULADOR) return 'ok';
  const iphone = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const instalado = matchMedia('(display-mode: standalone)').matches;
  if (iphone && !instalado) return 'instalar'; // no iPhone, notificação só existe no app instalado
  if (!(await isSupported().catch(() => false))) return 'nao';
  return import.meta.env.VITE_FCM_VAPID ? 'ok' : 'sem-configuracao';
}

export async function pedirToken(): Promise<string> {
  // O FCM não tem emulador: em desenvolvimento só a inscrição é testada
  if (USAR_EMULADOR) return `emulador-${(await garantirSessao()).uid}`.padEnd(24, '0');
  if ((await Notification.requestPermission()) !== 'granted')
    throw new Error('As notificações estão bloqueadas. Libere nas configurações do navegador e tente de novo.');
  const token = await tokenAtual();
  if (!token) throw new Error('Não foi possível ativar as notificações neste aparelho.');
  return token;
}

const tokenAtual = async (): Promise<string> =>
  getToken(getMessaging(app), {
    vapidKey: import.meta.env.VITE_FCM_VAPID,
    serviceWorkerRegistration: await navigator.serviceWorker.ready,
  }).catch(() => '');

/** O navegador troca o token de tempos em tempos. Devolve o novo, ou null se não mudou ou não há como saber. */
export async function tokenTrocado(antigo: string): Promise<string | null> {
  if (USAR_EMULADOR || !(await isSupported().catch(() => false)) || Notification.permission !== 'granted') return null;
  const token = await tokenAtual();
  return token && token !== antigo ? token : null;
}

const PREFIXO_ADMIN = 'cidade-alerta:aparelho-admin:';
export const chaveAparelhoAdmin = (uid: string) => PREFIXO_ADMIN + uid;

/**
 * O token é um só por navegador. Se este aparelho também recebe os avisos do painel, desligar os alertas
 * de morador não pode apagá-lo.
 */
export async function esquecerToken(): Promise<void> {
  if (USAR_EMULADOR || Object.keys(localStorage).some((k) => k.startsWith(PREFIXO_ADMIN))) return;
  await deleteToken(getMessaging(app)).catch(() => false);
}
