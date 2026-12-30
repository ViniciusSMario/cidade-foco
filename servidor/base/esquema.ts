import { pool } from './banco';

const cod = (n: number) => `VARCHAR(${n}) CHARACTER SET ascii COLLATE ascii_bin`;
const ID = cod(60);
const HASH = cod(64);
const FIM = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
const DA_OCORRENCIA = 'FOREIGN KEY (ocorrencia_id) REFERENCES ocorrencias(id) ON DELETE CASCADE';

/** Cada item é uma versão do banco, aplicada uma vez, em ordem. Nunca edite uma já publicada: acrescente outra. */
const VERSOES: string[][] = [
  [
    `CREATE TABLE cidades (
      id ${ID} PRIMARY KEY, nome VARCHAR(80) NOT NULL, uf CHAR(2) NOT NULL, codigo_ibge CHAR(7) NOT NULL,
      centro_lat DOUBLE NOT NULL, centro_lng DOUBLE NOT NULL, zoom DOUBLE NOT NULL,
      sul DOUBLE NOT NULL, oeste DOUBLE NOT NULL, norte DOUBLE NOT NULL, leste DOUBLE NOT NULL,
      categorias TEXT NOT NULL, ativa TINYINT(1) NOT NULL, fotos_exigem_aprovacao TINYINT(1) NOT NULL,
      relatos_para_avisar INT NOT NULL, email_contato VARCHAR(120) NOT NULL DEFAULT '') ${FIM}`,
    `CREATE TABLE bairros (
      cidade_id ${ID} NOT NULL, id ${ID} NOT NULL, nome VARCHAR(80) NOT NULL, lat DOUBLE NOT NULL, lng DOUBLE NOT NULL,
      tipo ${cod(10)} NOT NULL, ativo TINYINT(1) NOT NULL, PRIMARY KEY (cidade_id, id)) ${FIM}`,
    `CREATE TABLE contatos (
      cidade_id ${ID} NOT NULL, id ${ID} NOT NULL, nome VARCHAR(60) NOT NULL, telefone VARCHAR(20) NOT NULL,
      sobre VARCHAR(120) NOT NULL, categorias TEXT NOT NULL, PRIMARY KEY (cidade_id, id)) ${FIM}`,
    `CREATE TABLE pedidos_bairro (
      cidade_id ${ID} NOT NULL, id ${ID} NOT NULL, nome VARCHAR(80) NOT NULL, pedidos INT NOT NULL,
      ultimo_em BIGINT NOT NULL, apagar_em BIGINT NOT NULL, PRIMARY KEY (cidade_id, id), KEY (apagar_em)) ${FIM}`,

    // autor_uid, autor_rede e mantida nunca saem daqui para o site
    `CREATE TABLE ocorrencias (
      id ${ID} PRIMARY KEY, cidade_id ${ID} NOT NULL, bairro_id ${ID} NOT NULL, bairro_nome VARCHAR(80) NOT NULL,
      categoria ${cod(20)} NOT NULL, descricao TEXT NOT NULL, gravidade ${cod(20)} NULL, situacoes TEXT NOT NULL,
      lat DOUBLE NOT NULL, lng DOUBLE NOT NULL, celula ${cod(30)} NOT NULL,
      status ${cod(20)} NOT NULL, visivel TINYINT(1) NOT NULL, relatos INT NOT NULL, votos_resolvido INT NOT NULL,
      denuncias INT NOT NULL, criada_em BIGINT NOT NULL, atualizada_em BIGINT NOT NULL, ultimo_relato_em BIGINT NOT NULL,
      perguntar_em BIGINT NOT NULL, perguntada_em BIGINT NULL, resolvida_em BIGINT NULL,
      autor_uid ${ID} NULL, autor_rede ${cod(20)} NULL, fotos_enviadas INT NOT NULL DEFAULT 0,
      mantida TINYINT(1) NOT NULL DEFAULT 0, apagar_autoria_em BIGINT NULL,
      KEY mapa (cidade_id, visivel, status, categoria, ultimo_relato_em), KEY perto (cidade_id, categoria, celula),
      KEY por_data (cidade_id, criada_em), KEY perguntas (status, perguntar_em), KEY autoria (apagar_autoria_em)) ${FIM}`,
    `CREATE TABLE fotos (
      caminho ${cod(120)} PRIMARY KEY, ocorrencia_id ${ID} NOT NULL, largura INT NOT NULL, altura INT NOT NULL,
      aprovada TINYINT(1) NOT NULL, em BIGINT NOT NULL, KEY (ocorrencia_id), ${DA_OCORRENCIA}) ${FIM}`,
    // rede: código que só vale dentro desta ocorrência, apagado quando ela fecha
    `CREATE TABLE confirmacoes (
      ocorrencia_id ${ID} NOT NULL, uid ${ID} NOT NULL, autor TINYINT(1) NOT NULL, relatou TINYINT(1) NOT NULL,
      resolvido TINYINT(1) NOT NULL, rede ${cod(20)} NULL, em BIGINT NOT NULL, apagar_em BIGINT NOT NULL,
      PRIMARY KEY (ocorrencia_id, uid), KEY (apagar_em), ${DA_OCORRENCIA}) ${FIM}`,
    `CREATE TABLE denuncias (
      ocorrencia_id ${ID} NOT NULL, uid ${ID} NOT NULL, motivo VARCHAR(300) NOT NULL, rede ${cod(20)} NULL, em BIGINT NOT NULL,
      PRIMARY KEY (ocorrencia_id, uid), ${DA_OCORRENCIA}) ${FIM}`,
    `CREATE TABLE historico (
      id BIGINT AUTO_INCREMENT PRIMARY KEY, ocorrencia_id ${ID} NOT NULL, de ${cod(20)} NULL, para ${cod(20)} NOT NULL,
      origem ${cod(20)} NOT NULL, nota VARCHAR(600) NOT NULL, em BIGINT NOT NULL, KEY (ocorrencia_id, em), ${DA_OCORRENCIA}) ${FIM}`,

    `CREATE TABLE comunicados (
      id ${ID} PRIMARY KEY, cidade_id ${ID} NOT NULL, titulo VARCHAR(120) NOT NULL, texto TEXT NOT NULL,
      orgao_nome VARCHAR(80) NOT NULL, orgao_tipo ${cod(20)} NOT NULL, categoria ${cod(20)} NULL, bairros TEXT NOT NULL,
      link VARCHAR(600) NOT NULL, publicado TINYINT(1) NOT NULL, inicio_em BIGINT NOT NULL, fim_em BIGINT NULL,
      criado_por ${ID} NOT NULL, criado_em BIGINT NOT NULL, KEY (cidade_id, criado_em)) ${FIM}`,

    // endpoint, p256dh e auth: o endereço que o navegador da pessoa criou para receber avisos deste site
    `CREATE TABLE inscricoes (
      cidade_id ${ID} NOT NULL, uid ${ID} NOT NULL, endpoint VARCHAR(1000) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      p256dh ${cod(120)} NOT NULL, auth ${cod(60)} NOT NULL, bairros TEXT NOT NULL, categorias TEXT NOT NULL,
      comunicados TINYINT(1) NOT NULL, perguntas TINYINT(1) NOT NULL, atualizada_em BIGINT NOT NULL,
      PRIMARY KEY (cidade_id, uid)) ${FIM}`,
    `CREATE TABLE avisos (
      cidade_id ${ID} NOT NULL, id ${cod(120)} NOT NULL, titulo VARCHAR(200) NOT NULL, corpo VARCHAR(500) NOT NULL,
      caminho VARCHAR(200) NOT NULL, para_admin TINYINT(1) NOT NULL, aparelhos INT NOT NULL, situacao VARCHAR(20) NOT NULL,
      criado_em BIGINT NOT NULL, PRIMARY KEY (cidade_id, id), KEY (criado_em)) ${FIM}`,
    // Liga a notificação à pessoa sem guardar a chave: só o resumo dela
    `CREATE TABLE perguntas (
      hash ${HASH} PRIMARY KEY, cidade_id ${ID} NOT NULL, ocorrencia_id ${ID} NOT NULL, uid ${ID} NOT NULL,
      expira_em BIGINT NOT NULL, KEY (expira_em), ${DA_OCORRENCIA}) ${FIM}`,

    `CREATE TABLE bloqueados (
      cidade_id ${ID} NOT NULL, uid ${ID} NOT NULL, ocorrencia_id ${ID} NOT NULL, por ${ID} NOT NULL, em BIGINT NOT NULL,
      rede ${cod(20)} NULL, rede_ate BIGINT NULL, apagar_em BIGINT NOT NULL,
      PRIMARY KEY (cidade_id, uid), KEY (cidade_id, rede_ate), KEY (apagar_em)) ${FIM}`,
    `CREATE TABLE visitas (
      cidade_id ${ID} NOT NULL, dia CHAR(10) CHARACTER SET ascii NOT NULL, visitas INT NOT NULL, aparelhos INT NOT NULL,
      novos INT NOT NULL, PRIMARY KEY (cidade_id, dia)) ${FIM}`,
    `CREATE TABLE limites (id ${cod(190)} PRIMARY KEY, n INT NOT NULL, expira_em BIGINT NOT NULL, KEY (expira_em)) ${FIM}`,

    `CREATE TABLE administradores (
      id ${ID} PRIMARY KEY, nome VARCHAR(80) NOT NULL, email VARCHAR(190) NOT NULL UNIQUE, papel ${cod(10)} NOT NULL,
      cidades TEXT NOT NULL, senha VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NULL, criado_em BIGINT NOT NULL) ${FIM}`,
    `CREATE TABLE sessoes (
      hash ${HASH} PRIMARY KEY, admin_id ${ID} NOT NULL, expira_em BIGINT NOT NULL, KEY (expira_em),
      FOREIGN KEY (admin_id) REFERENCES administradores(id) ON DELETE CASCADE) ${FIM}`,
    `CREATE TABLE links_senha (
      hash ${HASH} PRIMARY KEY, admin_id ${ID} NOT NULL, expira_em BIGINT NOT NULL,
      FOREIGN KEY (admin_id) REFERENCES administradores(id) ON DELETE CASCADE) ${FIM}`,
    `CREATE TABLE aparelhos_admin (
      admin_id ${ID} NOT NULL, id ${HASH} NOT NULL, endpoint VARCHAR(1000) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      p256dh ${cod(120)} NOT NULL, auth ${cod(60)} NOT NULL, em BIGINT NOT NULL, PRIMARY KEY (admin_id, id),
      FOREIGN KEY (admin_id) REFERENCES administradores(id) ON DELETE CASCADE) ${FIM}`,
    `CREATE TABLE tarefas (nome ${ID} PRIMARY KEY, proxima_em BIGINT NOT NULL) ${FIM}`,
  ],
  // Água e energia que faltam em um lugar só. Nas outras categorias o ponto é sempre exato e a coluna não é lida
  ['ALTER TABLE ocorrencias ADD COLUMN no_ponto TINYINT(1) NOT NULL DEFAULT 0'],
  // Fotos de qualquer morador, também depois do conserto. ocorrencias.fotos_enviadas deixou de ser usada
  // uid: quem mandou, só enquanto a foto espera análise
  [`ALTER TABLE fotos ADD COLUMN depois TINYINT(1) NOT NULL DEFAULT 0, ADD COLUMN uid ${ID} NULL`],
  // Para "Meus relatos"
  ['ALTER TABLE confirmacoes ADD KEY por_pessoa (uid)'],
];

/** Cria ou atualiza as tabelas quando o servidor liga. A trava impede dois processos de fazerem isso juntos. */
export async function prepararBanco(): Promise<void> {
  const c = await pool.getConnection();
  try {
    const [trava] = await c.query<any[]>("SELECT GET_LOCK('cidade_infoco_esquema', 60) ok");
    if (trava[0].ok !== 1) throw new Error('Outro processo está preparando o banco há mais de um minuto.');
    await c.query(`CREATE TABLE IF NOT EXISTS sistema (chave ${ID} PRIMARY KEY, valor TEXT NOT NULL) ${FIM}`);
    const [r] = await c.query<any[]>("SELECT valor FROM sistema WHERE chave = 'versao'");
    for (let v = Number(r[0]?.valor ?? 0); v < VERSOES.length; v++) {
      for (const sql of VERSOES[v]) await c.query(sql);
      await c.query("INSERT INTO sistema (chave, valor) VALUES ('versao', ?) ON DUPLICATE KEY UPDATE valor = VALUES(valor)", [String(v + 1)]);
    }
  } finally {
    await c.query("SELECT RELEASE_LOCK('cidade_infoco_esquema')").catch(() => undefined);
    c.release();
  }
}
