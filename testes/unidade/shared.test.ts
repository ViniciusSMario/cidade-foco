import { describe, expect, it } from 'vitest';
import { aproximar, celula, celulasVizinhas, distanciaM, maisProximo } from '@shared/geo';
import { redeDoCabecalho } from '../../functions/src/base/rede';
import { contarVotos, denunciasParaOcultar, topicosDaInscricao, votosNecessarios } from '@shared/regras';
import { gerarSlug, limparDescricao } from '@shared/texto';

const limpar = (t: string) => limparDescricao(t, { ocultarNumeroDaCasa: true });

describe('limparDescricao', () => {
  it.each([
    ['me liga (19) 99123-4567', 'me liga [removido]'],
    ['19991234567 falar com Ana', '[removido] falar com Ana'],
    ['+55 19 3608-1234', '[removido]'],
    ['cpf 123.456.789-09', 'cpf [removido]'],
    ['escreva para ana.silva@exemplo.com.br', 'escreva para [removido]'],
    ['veja https://golpe.exemplo/x agora', 'veja [removido] agora'],
    ['Rua Marechal Floriano, 432, sem água', 'Rua Marechal Floriano, [removido], sem água'],
    ['av. Brasil 1200', 'av. Brasil [removido]'],
    ['moro na casa 12', 'moro na casa [removido]'],
    ['portão nº 45', 'portão nº [removido]'],
    // Achados da auditoria de 28/12/2026
    ['Rua 9 de Julho, 123', 'Rua 9 de Julho, [removido]'],
    ['na rua 9 de julho 123 sem luz', 'na rua 9 de julho [removido] sem luz'],
    ['Rua Dr. Silva, 45', 'Rua Dr. Silva, [removido]'],
    ['Av. Cel. Alípio Dias, 780', 'Av. Cel. Alípio Dias, [removido]'],
    ['Rua 13, 45', 'Rua 13, [removido]'],
    ['Rua Dom Pedro 2, 100', 'Rua Dom Pedro [removido]'],
    ['Rua das Flores, 123-A', 'Rua das Flores, [removido]'],
    ['Rua das Flores, nº 123 e 125', 'Rua das Flores, nº [removido]'],
    ['Rua das Flores 123, 3 buracos', 'Rua das Flores [removido], 3 buracos'],
    ['Rua das Flores, em frente ao 88', 'Rua das Flores, em frente ao [removido]'],
    ['Rua das Flores esquina com Rua 13, 45', 'Rua das Flores esquina com Rua 13, [removido]'],
    ['no 123 da Rua das Flores', 'no [removido] da Rua das Flores'],
    ['Rua das Flores - 123', 'Rua das Flores - [removido]'],
    ['Rua das Flores 123 B', 'Rua das Flores [removido]'],
    ['moro na R. São José,55', 'moro na R. São José,[removido]'],
    ['travessa São João 7B', 'travessa São João [removido]'],
    ['quadra 5 lote 12', 'quadra [removido] lote [removido]'],
    ['cpf 12345678901', 'cpf [removido]'],
    ['cpf12345678901', 'cpf[removido]'],
    ['cpf 123 456 789 01', 'cpf [removido]'],
    ['cnpj 12.345.678/0001-90', 'cnpj [removido]'],
    ['cnpj 12345678000190', 'cnpj [removido]'],
    ['rg 12.345.678-9', 'rg [removido]'],
    ['ligue 99999 9999', 'ligue [removido]'],
    ['ligue 999999999', 'ligue [removido]'],
    ['ligue 9 9999-9999', 'ligue [removido]'],
    ['ligue (19) 9 9999 9999', 'ligue [removido]'],
    ['ligue 19 99999-9999.', 'ligue [removido].'],
    ['fixo 3608 1234', 'fixo [removido]'],
    ['zap 5519991234567', 'zap [removido]'],
  ])('%s', (entrada, saida) => expect(limpar(entrada)).toBe(saida));

  it.each([
    'Acabou por volta das 14h30',
    'Sem energia desde 27/12, já são 2 dias',
    'Buraco de 40 cm, uns 3 metros antes da lombada',
    'Rua Quinze de Novembro inteira sem água',
    'Rua 9 de Julho sem luz',
    'Rua 13 toda no escuro',
    'Rua 24 de Maio, dois postes apagados',
    'Buraco na rua há 3 dias',
    'Rua das Flores há 30 dias sem coleta',
    'Rua das Flores sem luz desde 18h',
    'Rua das Flores às 18:30',
    'Rua das Flores desde 2023',
    'Na rua 3 postes apagados',
    'Rua das Flores, sem água desde ontem, 4 famílias',
    'Rua das Flores, poste 45 apagado',
    'Avenida Brasil a 200 m do trevo',
    'Rodovia SP-350, km 255',
    'Entre as ruas 7 de Setembro e 13 de Maio',
    'Faltou água em 27/12/2026 às 10h, das 8 às 12',
    'Já são 2 semanas, 15 sacos de lixo',
    'Protocolo 2026123456 na concessionária',
  ])('não estraga texto normal: %s', (t) => expect(limpar(t)).toBe(t));

  it('tira caracteres invisíveis e corta o excesso', () => {
    expect(limpar('oi\u202Eabc\u200B  tudo')).toBe('oiabc tudo');
    expect(limpar('a'.repeat(900))).toHaveLength(400);
  });
});

describe('geografia', () => {
  const p = { lat: -21.59893, lng: -46.89021 };
  it('arredonda para cerca de 11 metros', () => {
    expect(aproximar(p)).toEqual({ lat: -21.5989, lng: -46.8902 });
    expect(distanciaM(p, aproximar(p))).toBeLessThan(8);
  });
  it('todo ponto a até 40 m cai numa célula vizinha', () => {
    for (let i = 0; i < 400; i++) {
      const a = aproximar({ lat: -21.6 + Math.random() / 50, lng: -46.9 + Math.random() / 50 });
      const ang = Math.random() * 2 * Math.PI;
      const b = aproximar({ lat: a.lat + (Math.sin(ang) * 35) / 111_200, lng: a.lng + (Math.cos(ang) * 35) / 103_400 });
      expect(celulasVizinhas(a)).toContain(celula(b));
    }
  });
  it('acha o bairro mais próximo', () => {
    const l = [{ id: 'a', centro: { lat: -21.6, lng: -46.9 } }, { id: 'b', centro: { lat: -21.5, lng: -46.8 } }];
    expect(maisProximo({ lat: -21.51, lng: -46.81 }, l)?.id).toBe('b');
  });
});

describe('regras', () => {
  it('votos para fechar crescem com os relatos', () => {
    expect(votosNecessarios(1)).toBe(2);
    expect(votosNecessarios(4)).toBe(2);
    expect(votosNecessarios(40)).toBe(12);
  });
  it('uma rede sozinha não fecha o relato dos outros, por mais sessões que abra', () => {
    const votos = (n: number, rede: string, relatou = false) => Array.from({ length: n }, () => ({ rede, relatou }));
    expect(contarVotos(votos(50, 'a'), 3)).toEqual({ contam: 1, faltam: 1 });
    expect(contarVotos([...votos(1, 'a'), ...votos(1, 'b')], 3).faltam).toBe(0);
    expect(contarVotos(votos(50, 'a'), 40)).toEqual({ contam: 6, faltam: 6 });
    // Fingir que relatou também não adianta: quem abriu o relato continua sem votar
    expect(contarVotos(votos(9, 'a', true), 10).faltam).toBeGreaterThan(0);
  });
  it('se todos os que relataram dizem que acabou, fecha, mesmo na mesma casa', () => {
    expect(contarVotos([{ rede: 'a', relatou: true }], 1).faltam).toBe(0);
    expect(contarVotos([{ rede: 'a', relatou: true }, { rede: 'a', relatou: true }], 2).faltam).toBe(0);
    expect(contarVotos([{ rede: 'a', relatou: false }], 1).faltam).toBe(1);
  });
  it('denúncias para ocultar crescem com os relatos', () => {
    expect(denunciasParaOcultar(1)).toBe(3);
    expect(denunciasParaOcultar(40)).toBe(20);
  });
  it('tópicos aceitos pelo FCM', () => {
    const t = topicosDaInscricao({ cidadeId: 'sao-jose', bairros: [], categorias: ['agua'], comunicados: true });
    expect(t).toEqual(['oc_sao-jose_~todos_agua', 'of_sao-jose']);
    t.forEach((x) => expect(x).toMatch(/^[a-zA-Z0-9-_.~%]+$/));
  });
  it('slug', () => expect(gerarSlug('Conj. Habitacional São João II')).toBe('conj-habitacional-sao-joao-ii'));
});

describe('rede de quem chama', () => {
  it.each([
    ['203.0.113.7', '203.0.113.7'],
    // O começo do cabeçalho é de quem chama; só o fim vem do Google
    ['1.1.1.1, 203.0.113.7', '203.0.113.7'],
    ['qualquer coisa, 203.0.113.7', '203.0.113.7'],
    ['203.0.113.7, 169.254.1.1', '203.0.113.7'],
    ['203.0.113.7, 130.211.1.9, 10.0.0.1', '203.0.113.7'],
    ['::ffff:203.0.113.7', '203.0.113.7'],
    ['', null],
    ['texto', null],
    ['203.0.113.7, texto', null],
    ['10.0.0.1', null],
  ])('%s', (cabecalho, rede) => expect(redeDoCabecalho(cabecalho)).toBe(rede));

  it('em IPv6 junta os endereços da mesma casa, escritos de qualquer jeito', () => {
    const casa = redeDoCabecalho('2804:14c:1:2f00::1');
    expect(casa).not.toBeNull();
    for (const ip of ['2804:14c:1:2f00:9:9:9:9', '2804:014c:0001:2fAB::7', '2804:14c:1:2fff:0:0:0:1'])
      expect(redeDoCabecalho(ip)).toBe(casa);
    expect(redeDoCabecalho('2804:14c:1:3000::1')).not.toBe(casa);
    expect(redeDoCabecalho('2804:14c::a:1:1:1')).toBe(redeDoCabecalho('2804:14c::b:1:1:1'));
  });
});
