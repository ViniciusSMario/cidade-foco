import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { getStorage } from 'firebase-admin/storage';
import type { CallableOptions } from 'firebase-functions/v2/https';

const app = getApps()[0] ?? initializeApp();

export const db = getFirestore(app);
export const auth = getAuth(app);
export const messaging = () => getMessaging(app);
export const bucket = () => getStorage(app).bucket();

export const REGIAO = 'southamerica-east1';
export const EM_EMULADOR = process.env.FUNCTIONS_EMULATOR === 'true';

export const opcoesChamada: CallableOptions = {
  region: REGIAO,
  maxInstances: 20,
  memory: '256MiB',
  // App Check barra chamadas que não vêm do site. Nos emuladores ele não existe.
  enforceAppCheck: !EM_EMULADOR && process.env.APP_CHECK_OBRIGATORIO !== 'false',
};

export const projeto = () =>
  process.env.GCLOUD_PROJECT ?? (JSON.parse(process.env.FIREBASE_CONFIG ?? '{}').projectId as string);

/** Nunca vem do cabeçalho da requisição, para ninguém desviar o endereço. */
export function urlPublica(): string {
  if (process.env.URL_PUBLICA) return process.env.URL_PUBLICA.replace(/\/+$/, '');
  return EM_EMULADOR ? 'http://127.0.0.1:5055' : `https://${projeto()}.web.app`;
}
