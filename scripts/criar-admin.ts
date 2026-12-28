import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { contaDaEquipe } from '../shared/contas';
import { conectar } from './conexao';

/**
 * Cria o primeiro administrador geral. Os demais são criados no painel, em Equipe.
 *   npm run admin:criar -- --projeto=<id> --email=voce@exemplo.com --nome="Seu nome"
 */
const opcao = (n: string) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const { emulador, projeto } = conectar();
const email = opcao('email')?.toLowerCase();
const nome = opcao('nome') ?? 'Administração';
if (!email) {
  console.error('Informe --email=');
  process.exit(1);
}
const auth = getAuth();
const administrador = (uid: string) => getFirestore().doc(`administradores/${uid}`);
const { usuario } = await contaDaEquipe(auth, async (uid) => (await administrador(uid).get()).exists, { email, displayName: nome });
await administrador(usuario.uid).set({ nome, email, papel: 'geral', cidades: [], criadoEm: Timestamp.now() });

console.log(`Administrador geral pronto em ${projeto}: ${email}`);
if (emulador && process.env.SENHA_TESTE) {
  await auth.updateUser(usuario.uid, { password: process.env.SENHA_TESTE });
  console.log('Senha de teste definida pela variável SENHA_TESTE.');
} else console.log(`Abra para definir a senha:\n${await auth.generatePasswordResetLink(email)}`);
