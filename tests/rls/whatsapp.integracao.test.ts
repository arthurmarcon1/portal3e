import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ErroDeOriginal } from "@/features/alimentacoes/original";
import { receberMensagem } from "@/features/whatsapp/receber";
import { RESPOSTAS } from "@/features/whatsapp/resposta";

import { clienteDeFixture, como, exigir, ORG, PERSONAS, SENHA, type Cliente } from "./apoio";

/**
 * WhatsApp do Conecta (0036): mensagem → alimentação pendente.
 *
 * Passa pelo `receberMensagem` de verdade, contra o Postgres e o Storage de
 * verdade, com um produtor criado pelo próprio teste (contratante com escopo
 * na Estância Aurora, telefone fictício). Prova:
 *
 * - a foto com legenda vira alimentação pendente, `canal = simulador`, em nome
 *   do produtor, no contrato da propriedade dele, com a sugestão das regras —
 *   e a propriedade vem do escopo quando a legenda não diz;
 * - o produtor não lê a alimentação que originou; o Admin geral lê
 *   (contraponto — e é ele quem confere);
 * - no canal real, número fora de `WHATSAPP_NUMEROS_PERMITIDOS` é recusado sem
 *   gravar nada (trava da prova de conceito, docs/06);
 * - o mesmo `wamid` não vira duas alimentações;
 * - telefone desconhecido é recusado com a resposta que diz o que fazer.
 *
 * Limpa pelo id o que criou: alimentações, arquivos do bucket e o usuário.
 */

const SANTO_ANGELO = "f308779d-7b6d-471a-90d3-c5e8ff5ec51d";
const ESTANCIA_AURORA = "6a6179a4-eebb-4b28-b637-af0964dca4ad";
const COMBUSTIVEL = "7de25b52-578c-4a62-b98d-8069136cfc1d";

const sufixo = String(Math.floor(1000 + Math.random() * 9000));
// Faixa 99900-xxxx com DDD 55: fictícia. A Meta mandaria "555599900xxxx".
const TELEFONE_CADASTRO = `(55) 99900-${sufixo}`;
const TELEFONE_META = `555599900${sufixo}`;
const EMAIL = `teste-whatsapp-${crypto.randomUUID().slice(0, 8)}@conecta.portal3e`;

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(64).fill(0)]);
const OGG = new Uint8Array([0x4f, 0x67, 0x67, 0x53, ...new Array(64).fill(0)]);

/** PDF mínimo de uma página com texto — o que um boleto ou nota em PDF traz. */
function pdfComTexto(texto: string): Uint8Array {
  const conteudo = `BT /F1 12 Tf 72 720 Td (${texto}) Tj ET`;
  const objetos = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${conteudo.length} >>\nstream\n${conteudo}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let saida = "%PDF-1.4\n";
  const posicoes: number[] = [];
  objetos.forEach((o, i) => {
    posicoes.push(saida.length);
    saida += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = saida.length;
  saida += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  for (const p of posicoes) saida += `${String(p).padStart(10, "0")} 00000 n \n`;
  saida += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(saida);
}

let fixture: Cliente;
let admin: Cliente;
let produtor: Cliente;
let usuario: string | undefined;
const criadas: string[] = [];

beforeAll(async () => {
  fixture = clienteDeFixture();
  const contrato = exigir(await fixture.from("contratos").select("id").eq("id", SANTO_ANGELO), "contrato do seed");
  if (contrato.length !== 1) throw new Error("fixture: o seed não trouxe o contrato provisório de Santo Ângelo");

  // O telefone não pode ser de mais ninguém — senão o teste mudaria quem é reconhecido.
  const outros = exigir(await fixture.from("usuarios").select("id, telefone").not("telefone", "is", null), "telefones");
  if (outros.some((u) => (u.telefone ?? "").replace(/\D/g, "").endsWith(`99900${sufixo}`))) {
    throw new Error("fixture: telefone de teste já existe no banco — rode de novo (sufixo aleatório).");
  }

  const [perfil] = exigir(await fixture.from("perfis").select("id").eq("org_id", ORG).eq("chave", "produtor"), "perfil produtor");
  if (!perfil) throw new Error("fixture: perfil produtor ausente — migração 0034 não aplicada no alvo.");

  const { data: criado, error } = await fixture.auth.admin.createUser({ email: EMAIL, password: SENHA, email_confirm: true });
  if (error || !criado.user) throw new Error(`fixture (auth): ${error?.message}`);
  usuario = criado.user.id;
  exigir(
    await fixture
      .from("usuarios")
      .insert({
        id: usuario,
        org_id: ORG,
        tipo: "contratante",
        nome: "Teste WhatsApp produtor",
        email_login: EMAIL,
        telefone: TELEFONE_CADASTRO,
        precisa_trocar_senha: false,
      })
      .select("id"),
    "usuário",
  );
  exigir(await fixture.from("usuario_perfis").insert({ usuario_id: usuario, perfil_id: perfil.id }).select("usuario_id"), "perfil");
  exigir(await fixture.from("usuario_escopos").insert({ usuario_id: usuario, unidade_id: ESTANCIA_AURORA }).select("id"), "escopo");

  [admin, produtor] = await Promise.all([como(PERSONAS.adminGeral.email), como(EMAIL)]);
}, 60_000);

afterAll(async () => {
  if (!fixture) return;
  if (criadas.length) {
    const linhas = (await fixture.from("alimentacoes").select("arquivo_path").in("id", criadas)).data ?? [];
    await fixture.from("alimentacoes").delete().in("id", criadas);
    if (linhas.length) await fixture.storage.from("alimentacoes").remove(linhas.map((l) => l.arquivo_path));
  }
  if (usuario) {
    await fixture.from("usuarios").delete().eq("id", usuario);
    await fixture.auth.admin.deleteUser(usuario);
  }
});

describe("mensagem do produtor vira alimentação pendente", () => {
  it("foto com legenda: pendente, em nome do produtor, no contrato da propriedade dele, com sugestão", async () => {
    const r = await receberMensagem(
      { id: `teste.${crypto.randomUUID()}`, de: TELEFONE_META, tipo: "imagem", midiaId: "m", texto: "gasolina da caminhonete 320 reais novembro" },
      { canal: "simulador", obterMidia: async () => JPEG },
    );
    if (r.alimentacaoId) criadas.push(r.alimentacaoId);
    expect(r.situacao).toBe("criada");
    expect(r.resposta).toContain("A equipe da 3e confere antes de lançar.");

    const [linha] = exigir(
      await fixture
        .from("alimentacoes")
        .select("status, canal, enviada_por, contrato_id, tipo, transcricao_origem, extracao, mensagem_externa_id")
        .eq("id", r.alimentacaoId!),
      "alimentação criada",
    );
    expect(linha).toMatchObject({
      status: "pendente",
      canal: "simulador",
      enviada_por: usuario,
      contrato_id: SANTO_ANGELO,
      tipo: "foto",
      transcricao_origem: "whatsapp:legenda",
      mensagem_externa_id: null,
    });
    const extracao = linha.extracao as { rubrica_id: string; unidade_id: string; valor: number };
    expect(extracao.rubrica_id).toBe(COMBUSTIVEL);
    // A legenda não disse a propriedade: vem do escopo do produtor.
    expect(extracao.unidade_id).toBe(ESTANCIA_AURORA);
    expect(extracao.valor).toBe(320);
  });

  it("PDF com texto: tipo documento, total e data tirados do PDF, legenda junto", async () => {
    const r = await receberMensagem(
      { id: `teste.${crypto.randomUUID()}`, de: TELEFONE_META, tipo: "documento", midiaId: "m", texto: "nota da racao" },
      { canal: "simulador", obterMidia: async () => pdfComTexto("Agropecuaria Teste - Valor total R$ 1.500,00 - Emissao 20/11/2026") },
    );
    if (r.alimentacaoId) criadas.push(r.alimentacaoId);
    expect(r.situacao).toBe("criada");
    expect(r.resposta).toContain("Recebi seu PDF.");

    const [linha] = exigir(
      await fixture.from("alimentacoes").select("tipo, arquivo_mime, transcricao, transcricao_origem, extracao").eq("id", r.alimentacaoId!),
      "alimentação do PDF",
    );
    expect(linha).toMatchObject({ tipo: "documento", arquivo_mime: "application/pdf", transcricao_origem: "pdf:texto" });
    expect(linha.transcricao).toContain("nota da racao");
    expect(linha.transcricao).toContain("Valor total R$ 1.500,00");
    expect(linha.extracao).toMatchObject({ valor: 1500, competencia: "2026-11-01", unidade_id: ESTANCIA_AURORA });
  });

  it("o produtor não lê a alimentação que originou; o Admin geral lê", async () => {
    expect((await produtor.from("alimentacoes").select("id").in("id", criadas)).data).toEqual([]);
    expect((await admin.from("alimentacoes").select("id").in("id", criadas)).data).toHaveLength(criadas.length);
  });
});

describe("recusas", () => {
  it("canal real: número fora da lista da prova de conceito não grava nada", async () => {
    const antes = process.env.WHATSAPP_NUMEROS_PERMITIDOS;
    process.env.WHATSAPP_NUMEROS_PERMITIDOS = "";
    try {
      const wamid = `wamid.teste.${crypto.randomUUID()}`;
      let baixou = false;
      const r = await receberMensagem(
        { id: wamid, de: TELEFONE_META, tipo: "audio", midiaId: "m", texto: null },
        { canal: "whatsapp", obterMidia: async () => ((baixou = true), OGG) },
      );
      expect(r).toEqual({ situacao: "recusada", resposta: RESPOSTAS.naoLiberado, alimentacaoId: null });
      expect(baixou).toBe(false);
      expect((await fixture.from("alimentacoes").select("id").eq("mensagem_externa_id", wamid)).data).toEqual([]);
    } finally {
      process.env.WHATSAPP_NUMEROS_PERMITIDOS = antes;
    }
  });

  it("trava por cadastro (prompt 5): sem lista, o número cadastrado entra e o desconhecido é recusado", async () => {
    const antes = { lista: process.env.WHATSAPP_NUMEROS_PERMITIDOS, trava: process.env.WHATSAPP_TRAVA };
    process.env.WHATSAPP_NUMEROS_PERMITIDOS = "";
    process.env.WHATSAPP_TRAVA = "cadastro";
    try {
      const aceita = await receberMensagem(
        { id: `wamid.teste.${crypto.randomUUID()}`, de: TELEFONE_META, tipo: "audio", midiaId: "m", texto: null },
        { canal: "whatsapp", obterMidia: async () => OGG },
      );
      if (aceita.alimentacaoId) criadas.push(aceita.alimentacaoId);
      expect(aceita.situacao).toBe("criada");

      let baixou = false;
      const desconhecido = await receberMensagem(
        { id: `wamid.teste.${crypto.randomUUID()}`, de: "5555999990000", tipo: "audio", midiaId: "m", texto: null },
        { canal: "whatsapp", obterMidia: async () => ((baixou = true), OGG) },
      );
      expect(desconhecido).toEqual({ situacao: "recusada", resposta: RESPOSTAS.numeroDesconhecido, alimentacaoId: null });
      expect(baixou).toBe(false);
    } finally {
      process.env.WHATSAPP_NUMEROS_PERMITIDOS = antes.lista;
      if (antes.trava === undefined) delete process.env.WHATSAPP_TRAVA;
      else process.env.WHATSAPP_TRAVA = antes.trava;
    }
  });

  it("canal real liberado: o mesmo wamid não vira duas alimentações", async () => {
    const antes = process.env.WHATSAPP_NUMEROS_PERMITIDOS;
    process.env.WHATSAPP_NUMEROS_PERMITIDOS = TELEFONE_CADASTRO;
    try {
      const mensagem = { id: `wamid.teste.${crypto.randomUUID()}`, de: TELEFONE_META, tipo: "audio" as const, midiaId: "m", texto: null };
      const opcoes = { canal: "whatsapp" as const, obterMidia: async () => OGG };
      const primeira = await receberMensagem(mensagem, opcoes);
      if (primeira.alimentacaoId) criadas.push(primeira.alimentacaoId);
      expect(primeira.situacao).toBe("criada");

      const reenvio = await receberMensagem(mensagem, opcoes);
      expect(reenvio).toEqual({ situacao: "repetida", resposta: "", alimentacaoId: primeira.alimentacaoId });
      const linhas = exigir(await fixture.from("alimentacoes").select("id, canal").eq("mensagem_externa_id", mensagem.id), "por wamid");
      expect(linhas).toEqual([{ id: primeira.alimentacaoId, canal: "whatsapp" }]);
    } finally {
      process.env.WHATSAPP_NUMEROS_PERMITIDOS = antes;
    }
  });

  it("arquivo acima de 7 MB: recusa dizendo o limite, sem gravar", async () => {
    const grande = new Uint8Array(7 * 1024 * 1024 + 1);
    grande.set(JPEG);
    const r = await receberMensagem(
      { id: `teste.${crypto.randomUUID()}`, de: TELEFONE_META, tipo: "imagem", midiaId: "m", texto: null },
      { canal: "simulador", obterMidia: async () => grande },
    );
    expect(r).toEqual({ situacao: "recusada", resposta: RESPOSTAS.arquivoGrande, alimentacaoId: null });

    // A Cloud API recusa pelo tamanho informado, antes de baixar.
    const r2 = await receberMensagem(
      { id: `teste.${crypto.randomUUID()}`, de: TELEFONE_META, tipo: "documento", midiaId: "m", texto: null },
      {
        canal: "simulador",
        obterMidia: async () => {
          throw new ErroDeOriginal("mídia acima de 7 MB", "grande");
        },
      },
    );
    expect(r2.resposta).toBe(RESPOSTAS.arquivoGrande);
  });

  it("telefone que não é de ninguém: recusa e diz o que fazer", async () => {
    const r = await receberMensagem(
      { id: `teste.${crypto.randomUUID()}`, de: "5555999990000", tipo: "audio", midiaId: "m", texto: null },
      { canal: "simulador", obterMidia: async () => OGG },
    );
    expect(r).toEqual({ situacao: "recusada", resposta: RESPOSTAS.numeroDesconhecido, alimentacaoId: null });
  });
});
