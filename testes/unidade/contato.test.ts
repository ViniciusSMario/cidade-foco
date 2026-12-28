import { describe, expect, it } from 'vitest';
import { cidade, contatos } from '../../servidor/cidades/sao-jose-do-rio-pardo';
import { emailValido, limparNomeBairro, linkTelefone } from '../../shared/texto';

describe('telefones de quem resolve', () => {
  it('discam certo no celular', () => {
    expect(linkTelefone('(19) 3682-9370')).toBe('tel:+551936829370');
    expect(linkTelefone('19 99999-0000')).toBe('tel:+5519999990000');
    expect(linkTelefone('0800 772 2196')).toBe('tel:08007722196');
    expect(linkTelefone('0800 010 10 10')).toBe('tel:08000101010');
    expect(linkTelefone('193')).toBe('tel:193');
    expect(linkTelefone('4003-1234')).toBe('tel:40031234');
  });
  it('sem DDD, incompleto ou com número sobrando, não', () => {
    for (const t of ['', '3682-9370', '(19) 3682-937', '(09) 3682-9370', '(19) 99999-00001', 'ligue já']) expect(linkTelefone(t)).toBeNull();
  });
  it('os da cidade são válidos e cobrem todas as categorias', () => {
    for (const c of contatos) {
      expect(linkTelefone(c.telefone), c.nome).not.toBeNull();
      expect(c.nome.length).toBeLessThanOrEqual(60);
      expect(c.sobre.length).toBeLessThanOrEqual(120);
      expect(c.telefone).toMatch(/^[0-9() -]{3,20}$/);
    }
    expect(new Set(contatos.flatMap((c) => c.categorias))).toEqual(new Set(cidade.categorias));
  });
});

describe('e-mail de contato', () => {
  it('aceita os comuns e recusa incompleto ou com algo que mude o link', () => {
    for (const e of ['contato@exemplo.com.br', 'cidade.infoco+sjrp@exemplo.test']) expect(emailValido(e), e).toBe(true);
    for (const e of ['', 'contato', 'contato@', 'contato@site', 'a b@site.com', 'a@site.com?bcc=x@y.com', 'a@b.com,c@d.com', `${'x'.repeat(120)}@a.com`])
      expect(emailValido(e), e).toBe(false);
  });
});

describe('nome de bairro pedido por morador', () => {
  it('aceita os nomes de verdade, sem espaço sobrando', () => {
    expect(limparNomeBairro('  Jardim   das\nAcácias ')).toBe('Jardim das Acácias');
    // Os que ainda faltam na cidade
    for (const n of ['Boa Vista do Leste', 'Chácara de Recreio Santa Lourdes', 'Fartura', 'João Minussi', 'Recanto da Espuma', 'Vale do Redentor 5', 'Jardim 13 de Maio'])
      expect(limparNomeBairro(n)).toBe(n);
  });
  it('recusa endereço, telefone, e-mail e o que não é nome', () => {
    for (const n of ['Rua das Flores, 123', 'Fartura (19) 99999-0000', 'fulano@exemplo.com', 'www.site.com', '12345', 'ab', '  ', '!!!', '🙂🙂🙂'])
      expect(limparNomeBairro(n), n).toBe('');
  });
});
