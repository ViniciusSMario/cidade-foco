import type { Aparelho } from '@shared/tipos';
import { Aviso } from './pedir';

export type Suporte = 'ok' | 'instalar' | 'nao';
/** O site de desenvolvimento não tem service worker: ali só a inscrição é testada. */
export const AVISO_DE_MENTIRA = import.meta.env.DEV;

export function verificarSuporte(): Suporte {
  if (AVISO_DE_MENTIRA) return 'ok';
  const iphone = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const instalado = matchMedia('(display-mode: standalone)').matches;
  if (iphone && !instalado) return 'instalar'; // no iPhone, notificação só existe no app instalado
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window ? 'ok' : 'nao';
}

const emBytes = (base64url: string) => Uint8Array.from(atob(base64url.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
const iguais = (a: ArrayBuffer | null | undefined, b: Uint8Array) => {
  const x = a && new Uint8Array(a);
  return Boolean(x && x.length === b.length && x.every((v, i) => v === b[i]));
};
const falhou = () => new Aviso('Não foi possível ativar as notificações neste aparelho.');

function deMentira(): Aparelho {
  const chave = 'cidade-alerta:aparelho-de-mentira';
  const nome = localStorage.getItem(chave) ?? crypto.randomUUID();
  localStorage.setItem(chave, nome);
  return { endpoint: `https://fcm.googleapis.com/fcm/send/${nome}`, p256dh: 'B'.padEnd(87, 'A'), auth: 'A'.repeat(22) };
}

/** Pede a permissão e devolve o endereço de avisos deste aparelho. `chave` é a chave pública do site. */
export async function pedirAparelho(chave: string): Promise<Aparelho> {
  if (AVISO_DE_MENTIRA) return deMentira();
  if ((await Notification.requestPermission()) !== 'granted')
    throw new Aviso('As notificações estão bloqueadas. Libere nas configurações do navegador e tente de novo.');
  const registro = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, falhar) => setTimeout(() => falhar(falhou()), 10_000)),
  ]);
  const applicationServerKey = emBytes(chave);
  try {
    let s = await registro.pushManager.getSubscription();
    if (s && !iguais(s.options.applicationServerKey, applicationServerKey)) {
      await s.unsubscribe();
      s = null;
    }
    s ??= await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
    const { endpoint, keys } = s.toJSON();
    return { endpoint: endpoint!, p256dh: keys!.p256dh, auth: keys!.auth };
  } catch {
    throw falhou();
  }
}

/** O mesmo código com que o servidor guarda o aparelho de quem administra. */
export async function idDoAparelho(a: Aparelho): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(a.endpoint));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

const PREFIXO_ADMIN = 'cidade-alerta:aparelho-admin:';
export const chaveAparelhoAdmin = (adminId: string) => PREFIXO_ADMIN + adminId;

/**
 * O endereço de avisos é um só por navegador. Se este aparelho também recebe os avisos do painel, desligar os alertas
 * de morador não pode apagá-lo.
 */
export async function esquecerAparelho(): Promise<void> {
  if (AVISO_DE_MENTIRA || Object.keys(localStorage).some((k) => k.startsWith(PREFIXO_ADMIN))) return;
  const registro = await navigator.serviceWorker.getRegistration();
  await (await registro?.pushManager.getSubscription())?.unsubscribe().catch(() => false);
}
