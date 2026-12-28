import { initializeApp } from 'firebase/app';
import { ReCaptchaEnterpriseProvider, initializeAppCheck } from 'firebase/app-check';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';

const env = import.meta.env;
export const USAR_EMULADOR = env.VITE_USAR_EMULADOR === 'true';
export const CIDADE_PADRAO: string = env.VITE_CIDADE_PADRAO || 'sao-jose-do-rio-pardo';
const BALDE: string = env.VITE_FIREBASE_STORAGE_BUCKET;

export const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: BALDE,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
});

// Precisa vir antes de qualquer chamada
if (!USAR_EMULADOR && env.VITE_APPCHECK_CHAVE)
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(env.VITE_APPCHECK_CHAVE),
    isTokenAutoRefreshEnabled: true,
  });

export const auth = getAuth(app);
/**
 * O mapa fica guardado no aparelho para abrir sem internet. O painel nunca: em um computador dividido, a próxima
 * pessoa leria relatos ocultos, denúncias e e-mails da equipe.
 */
export const GUARDA_NO_APARELHO = !USAR_EMULADOR && !/^\/admin(\/|$)/.test(location.pathname);
export const db = initializeFirestore(app, {
  localCache: GUARDA_NO_APARELHO ? persistentLocalCache({ tabManager: persistentMultipleTabManager() }) : memoryLocalCache(),
});
/** Quem sai do painel apaga o que ficou guardado. O mapa aberto em outra aba recarrega, ou pararia de funcionar. */
// iPhones anteriores ao iOS 15.4 não têm BroadcastChannel
export const canalDeSaida = 'BroadcastChannel' in window ? new BroadcastChannel('saida-do-painel') : null;
if (canalDeSaida && GUARDA_NO_APARELHO) canalDeSaida.onmessage = () => location.reload();

export const functions = getFunctions(app, 'southamerica-east1');

if (USAR_EMULADOR) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9109', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8188);
  connectFunctionsEmulator(functions, '127.0.0.1', 5111);
}

/** Endereço direto de uma foto aprovada (a pasta publico/ é aberta nas regras do Storage). */
export const urlFoto = (caminho: string) =>
  `${USAR_EMULADOR ? 'http://127.0.0.1:9119' : 'https://firebasestorage.googleapis.com'}/v0/b/${BALDE}/o/${encodeURIComponent(caminho)}?alt=media`;
