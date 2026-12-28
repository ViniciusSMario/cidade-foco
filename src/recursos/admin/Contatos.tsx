import { updateDoc } from 'firebase/firestore';
import { useState } from 'react';
import { emailValido } from '@shared/texto';
import type { Cidade } from '@shared/tipos';
import { useAvisar } from '@/componentes/Avisador';
import { Botao, CAMPO, Campo, Recado } from '@/componentes/basicos';
import { mensagemErro } from '@/firebase/chamadas';
import { documento } from '@/firebase/dados';
import { useCidadeAdmin } from './Admin';
import { TelefonesUteis } from './TelefonesUteis';
import { Titulo } from './pecas';

export function Contatos() {
  const { cidade } = useCidadeAdmin();
  return (
    <>
      <Titulo sobre={`O e-mail e os telefones valem só para ${cidade.nome}. Cada cidade tem os seus.`}>Contatos</Titulo>
      <EmailContato key={cidade.id} />
      <TelefonesUteis key={`telefones-${cidade.id}`} />
    </>
  );
}

function EmailContato() {
  const { cidade } = useCidadeAdmin();
  const avisar = useAvisar();
  const [email, setEmail] = useState(cidade.emailContato ?? '');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  return (
    <form
      noValidate
      className="max-w-xl space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setErro('');
        const limpo = email.trim();
        if (limpo && !emailValido(limpo)) return setErro('Confira o e-mail. Ele parece incompleto.');
        setOcupado(true);
        try {
          await updateDoc(documento<Cidade>('cidades', cidade.id), { emailContato: limpo });
          setEmail(limpo);
          avisar(limpo ? 'E-mail salvo.' : 'E-mail retirado dos termos de uso.');
        } catch (x) {
          setErro(mensagemErro(x));
        } finally {
          setOcupado(false);
        }
      }}
    >
      <Campo rotulo="E-mail de contato" ajuda="Fica público, na página de termos de uso. Prefira um e-mail só do site, e não o seu pessoal.">
        <input type="email" value={email} maxLength={120} autoComplete="off" onChange={(e) => setEmail(e.target.value)} className={CAMPO} />
      </Campo>
      {erro && <Recado tom="erro">{erro}</Recado>}
      <Botao type="submit" tom="principal" ocupado={ocupado}>Salvar e-mail</Botao>
    </form>
  );
}
