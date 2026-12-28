import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { PROJETO_DEMO } from './comum.mjs';

/**
 * --emulador: grava nos emuladores.
 * --projeto=<id>: grava no Firebase real, com as credenciais do Google da sua máquina
 *                 (gcloud auth application-default login).
 */
export function conectar(): { emulador: boolean; projeto: string } {
  const projeto = process.argv.find((a) => a.startsWith('--projeto='))?.split('=')[1];
  const emulador = process.argv.includes('--emulador');
  if (emulador === Boolean(projeto)) {
    console.error('Diga onde gravar: --emulador ou --projeto=<id do projeto no Firebase>');
    process.exit(1);
  }
  if (emulador) {
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8188';
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9109';
    initializeApp({ projectId: PROJETO_DEMO });
    return { emulador: true, projeto: PROJETO_DEMO };
  }
  initializeApp({ projectId: projeto, credential: applicationDefault() });
  return { emulador: false, projeto: projeto! };
}
