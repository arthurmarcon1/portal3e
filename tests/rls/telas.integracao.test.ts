import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { clienteDeFixture, como, CONTRATOS, exigir, ORG, PERSONAS, SENHA, type Cliente } from "./apoio";

/**
 * Telas por contrato (0035).
 *
 * Esconder uma tela num contrato tira a permissão do público de fora — no
 * banco, não só o botão. Prova, com o antes e o depois no mesmo usuário:
 *
 * - produtor da Estância Aurora: com `contratante:alimentacoes` escondido em
 *   Santo Ângelo, `alimentacoes:ver` some de `minhas_permissoes()` e a função
 *   de lançamentos volta vazia; antes, devolvia o lançamento do fixture;
 * - Maria (042): com `funcionario:solicitacoes` escondido, os pedidos entram
 *   em `minhas_telas_ocultas()`; antes, não;
 * - documentos do funcionário não se escondem; quem não é admin não esconde;
 * - a equipe interna não é afetada.
 *
 * Só apaga as linhas que inseriu, pela chave inteira, e confere antes que
 * elas não existiam.
 */

const SANTO_ANGELO = "f308779d-7b6d-471a-90d3-c5e8ff5ec51d";
const ESTANCIA_AURORA = "6a6179a4-eebb-4b28-b637-af0964dca4ad";
const COMBUSTIVEL = "7de25b52-578c-4a62-b98d-8069136cfc1d";
const EMAIL_PRODUTOR = `teste-rls-telas-${crypto.randomUUID().slice(0, 8)}@conecta.portal3e`;

type Oculta = { contrato_id: string; tipo: "contratante" | "funcionario"; modulo: string };

const ESCONDER: readonly Oculta[] = [
  { contrato_id: SANTO_ANGELO, tipo: "contratante", modulo: "alimentacoes" },
  { contrato_id: CONTRATOS.c042, tipo: "funcionario", modulo: "solicitacoes" },
];

let fixture: Cliente;
let admin: Cliente;
let produtor: Cliente;
let maria: Cliente;
let fiscal: Cliente;

let usuarioProdutor: string | undefined;
let alimentacao: string | undefined;
const inseridas: Oculta[] = [];

async function lancamentosDoProdutor() {
  return exigir(await produtor.rpc("lancamentos_conecta_do_escopo"), "lançamentos do produtor");
}

async function permissoesDoProdutor() {
  return exigir(await produtor.rpc("minhas_permissoes"), "permissões do produtor").map((p) => `${p.modulo}:${p.acao}`);
}

beforeAll(async () => {
  fixture = clienteDeFixture();

  for (const linha of ESCONDER) {
    const existe = exigir(
      await fixture.from("contrato_telas_ocultas").select("contrato_id").match(linha),
      "telas já escondidas",
    );
    if (existe.length > 0) {
      throw new Error(`${linha.tipo}:${linha.modulo} já está escondida no contrato ${linha.contrato_id} — este teste não sobrescreve.`);
    }
  }

  const [perfil] = exigir(await fixture.from("perfis").select("id").eq("org_id", ORG).eq("chave", "produtor"), "perfil produtor");
  if (!perfil) throw new Error("fixture: perfil produtor ausente — migração 0034 não aplicada no alvo.");
  const { data: criado, error } = await fixture.auth.admin.createUser({ email: EMAIL_PRODUTOR, password: SENHA, email_confirm: true });
  if (error || !criado.user) throw new Error(`fixture (auth): ${error?.message}`);
  usuarioProdutor = criado.user.id;
  exigir(
    await fixture
      .from("usuarios")
      .insert({ id: usuarioProdutor, org_id: ORG, tipo: "contratante", nome: "Teste RLS telas", email_login: EMAIL_PRODUTOR, precisa_trocar_senha: false })
      .select("id"),
    "usuário",
  );
  exigir(await fixture.from("usuario_perfis").insert({ usuario_id: usuarioProdutor, perfil_id: perfil.id }).select("usuario_id"), "perfil");
  exigir(await fixture.from("usuario_escopos").insert({ usuario_id: usuarioProdutor, unidade_id: ESTANCIA_AURORA }).select("id"), "escopo");

  [admin, produtor, maria, fiscal] = await Promise.all([
    como(PERSONAS.adminGeral.email),
    como(EMAIL_PRODUTOR),
    como(PERSONAS.maria.email),
    como(PERSONAS.fiscal.email),
  ]);

  alimentacao = crypto.randomUUID();
  exigir(
    await fixture
      .from("alimentacoes")
      .insert({
        id: alimentacao,
        org_id: ORG,
        contrato_id: SANTO_ANGELO,
        tipo: "audio",
        arquivo_path: `teste-rls-telas/${alimentacao}.ogg`,
        arquivo_mime: "audio/ogg",
        arquivo_bytes: 1234,
        arquivo_hash: "0".repeat(64),
        enviada_por: PERSONAS.adminGeral.id,
        transcricao_origem: "manual",
      })
      .select("id"),
    "alimentação",
  );
  const conferida = await admin.rpc("conferir_alimentacao", {
    p_alimentacao: alimentacao,
    p_rubrica: COMBUSTIVEL,
    p_unidade: ESTANCIA_AURORA,
    p_descricao: "Teste telas por contrato",
    p_valor: 99,
    p_competencia: "2026-11-01",
  });
  if (conferida.error) throw new Error(`fixture (conferir): ${conferida.error.message}`);
}, 60_000);

afterAll(async () => {
  if (!fixture) return;
  for (const linha of inseridas) await fixture.from("contrato_telas_ocultas").delete().match(linha);
  if (alimentacao) {
    await fixture.from("lancamentos_conecta").delete().eq("alimentacao_id", alimentacao);
    await fixture.from("alimentacoes").delete().eq("id", alimentacao);
  }
  if (usuarioProdutor) {
    await fixture.from("usuarios").delete().eq("id", usuarioProdutor);
    await fixture.auth.admin.deleteUser(usuarioProdutor);
  }
});

describe("telas por contrato", () => {
  it("antes: o produtor tem alimentacoes:ver e vê o lançamento; a Maria vê os pedidos", async () => {
    expect(await permissoesDoProdutor()).toContain("alimentacoes:ver");
    expect((await lancamentosDoProdutor()).map((l) => l.descricao)).toContain("Teste telas por contrato");
    expect(exigir(await maria.rpc("minhas_telas_ocultas"), "telas da Maria")).not.toContain("solicitacoes");
  });

  it("quem não é admin não esconde; documentos do funcionário não se escondem", async () => {
    const doFiscal = await fiscal.from("contrato_telas_ocultas").insert(ESCONDER[0]).select("contrato_id");
    if (!doFiscal.error) inseridas.push(ESCONDER[0]);
    expect(doFiscal.error).not.toBeNull();

    const documentos = await admin
      .from("contrato_telas_ocultas")
      .insert({ contrato_id: CONTRATOS.c042, tipo: "funcionario", modulo: "documentos" })
      .select("contrato_id");
    if (!documentos.error) await fixture.from("contrato_telas_ocultas").delete().match({ contrato_id: CONTRATOS.c042, tipo: "funcionario", modulo: "documentos" });
    expect(documentos.error?.code).toBe("23514");
  });

  it("depois: o Admin geral esconde, e o banco tira a permissão — não só a tela", async () => {
    for (const linha of ESCONDER) {
      const r = await admin.from("contrato_telas_ocultas").insert(linha).select("contrato_id");
      if (!r.error) inseridas.push(linha);
      expect(r.error, `${linha.tipo}:${linha.modulo}`).toBeNull();
    }

    expect(await permissoesDoProdutor()).not.toContain("alimentacoes:ver");
    expect(await permissoesDoProdutor()).toContain("pessoas:ver");
    expect(await lancamentosDoProdutor()).toEqual([]);
    expect(exigir(await maria.rpc("minhas_telas_ocultas"), "telas da Maria")).toContain("solicitacoes");

    // A equipe interna não é afetada pelo que o contrato esconde.
    expect(exigir(await admin.rpc("minhas_telas_ocultas"), "telas do admin")).toEqual([]);
    expect(exigir(await admin.from("lancamentos_conecta").select("id").eq("alimentacao_id", alimentacao!), "admin")).toHaveLength(1);
  });
});
