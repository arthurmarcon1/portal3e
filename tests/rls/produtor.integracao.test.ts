import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { CAMPOS_DO_LANCAMENTO } from "@/features/alimentacoes/resumo";

import { clienteDeFixture, como, exigir, ORG, PERSONAS, SENHA, type Cliente } from "./apoio";

/**
 * Cliente produtor rural (0034).
 *
 * O produtor é contratante com escopo de UNIDADE: a Estância Aurora. No mesmo
 * contrato (Santo Ângelo) há a Fazenda São Pedro, de outro produtor. Prova:
 *
 * - `lancamentos_conecta_do_escopo()` devolve o lançamento da Aurora e não o
 *   da São Pedro — e o Admin geral lê os dois na tabela (contraponto);
 * - as colunas são as de `CAMPOS_DO_LANCAMENTO`, sem áudio nem transcrição;
 * - nenhuma tabela do Conecta é lida direto pelo produtor;
 * - o produtor não confere (0030: escrita exige interno);
 * - o custo da EMPRESA para atender a Aurora (0037) não chega ao produtor, e o
 *   Admin geral lê o mesmo lançamento na tabela (contraponto).
 *
 * Usuário do próprio teste, não do seed: roda igual no local e na nuvem.
 */

const SANTO_ANGELO = "f308779d-7b6d-471a-90d3-c5e8ff5ec51d";
const ESTANCIA_AURORA = "6a6179a4-eebb-4b28-b637-af0964dca4ad";
const FAZENDA_SAO_PEDRO = "a13e1d26-b2f7-4c6b-a6d0-a6b7209f6a30";
const COMBUSTIVEL = "7de25b52-578c-4a62-b98d-8069136cfc1d";

const EMAIL_PRODUTOR = `teste-rls-produtor-${crypto.randomUUID().slice(0, 8)}@conecta.portal3e`;

let fixture: Cliente;
let produtor: Cliente;
let admin: Cliente;

let usuarioProdutor: string | undefined;
const alimentacoes: string[] = [];
const lancamentos: Record<"aurora" | "saoPedro" | "empresaNaAurora", string | undefined> = {
  aurora: undefined,
  saoPedro: undefined,
  empresaNaAurora: undefined,
};

async function lancamentoConferido(
  unidade: string,
  descricao: string,
  custo: { custo_de: "propriedade" | "empresa"; responsavel?: string } = { custo_de: "propriedade" },
): Promise<string> {
  const id = crypto.randomUUID();
  exigir(
    await fixture
      .from("alimentacoes")
      .insert({
        id,
        org_id: ORG,
        contrato_id: SANTO_ANGELO,
        tipo: "audio",
        arquivo_path: `teste-rls-produtor/${id}.ogg`,
        arquivo_mime: "audio/ogg",
        arquivo_bytes: 1234,
        arquivo_hash: "0".repeat(64),
        enviada_por: PERSONAS.adminGeral.id,
        transcricao: "TRANSCRICAO-TESTE-PRODUTOR",
        transcricao_origem: "manual",
      })
      .select("id"),
    "alimentação",
  );
  alimentacoes.push(id);
  const { data, error } = await admin.rpc("conferir_alimentacao", {
    p_alimentacao: id,
    p_rubrica: COMBUSTIVEL,
    p_unidade: unidade,
    p_descricao: descricao,
    p_valor: 150,
    p_competencia: "2026-11-01",
    p_custo_de: custo.custo_de,
    p_responsavel: custo.responsavel,
  });
  if (error) throw new Error(`fixture (conferir): ${error.message}`);
  return data as unknown as string;
}

beforeAll(async () => {
  fixture = clienteDeFixture();
  const [perfil] = exigir(
    await fixture.from("perfis").select("id").eq("org_id", ORG).eq("chave", "produtor"),
    "perfil produtor",
  );
  if (!perfil) throw new Error("fixture: perfil produtor ausente — migração 0034 não aplicada no alvo.");

  const { data: criado, error } = await fixture.auth.admin.createUser({
    email: EMAIL_PRODUTOR,
    password: SENHA,
    email_confirm: true,
  });
  if (error || !criado.user) throw new Error(`fixture (auth do produtor): ${error?.message}`);
  usuarioProdutor = criado.user.id;
  exigir(
    await fixture
      .from("usuarios")
      .insert({ id: usuarioProdutor, org_id: ORG, tipo: "contratante", nome: "Teste RLS produtor", email_login: EMAIL_PRODUTOR, precisa_trocar_senha: false })
      .select("id"),
    "usuário do produtor",
  );
  exigir(await fixture.from("usuario_perfis").insert({ usuario_id: usuarioProdutor, perfil_id: perfil.id }).select("usuario_id"), "perfil");
  exigir(await fixture.from("usuario_escopos").insert({ usuario_id: usuarioProdutor, unidade_id: ESTANCIA_AURORA }).select("id"), "escopo");

  [produtor, admin] = await Promise.all([como(EMAIL_PRODUTOR), como(PERSONAS.adminGeral.email)]);
  lancamentos.aurora = await lancamentoConferido(ESTANCIA_AURORA, "Diesel do trator (teste produtor, Aurora)");
  lancamentos.saoPedro = await lancamentoConferido(FAZENDA_SAO_PEDRO, "Diesel do trator (teste produtor, São Pedro)");
  lancamentos.empresaNaAurora = await lancamentoConferido(ESTANCIA_AURORA, "Gasolina da visita (teste produtor, empresa)", {
    custo_de: "empresa",
    responsavel: "Técnico de campo (teste)",
  });
}, 60_000);

afterAll(async () => {
  if (!fixture) return;
  if (alimentacoes.length > 0) {
    await fixture.from("lancamentos_conecta").delete().in("alimentacao_id", alimentacoes);
    await fixture.from("alimentacoes").delete().in("id", alimentacoes);
  }
  if (usuarioProdutor) {
    await fixture.from("usuarios").delete().eq("id", usuarioProdutor);
    await fixture.auth.admin.deleteUser(usuarioProdutor);
  }
});

describe("lançamentos do produtor", () => {
  it("vê a Estância Aurora e não a Fazenda São Pedro; o Admin geral lê as duas na tabela", async () => {
    const { data, error } = await produtor.rpc("lancamentos_conecta_do_escopo");
    expect(error).toBeNull();
    const ids = data!.map((l) => l.lancamento_id);
    expect(ids).toContain(lancamentos.aurora);
    expect(ids).not.toContain(lancamentos.saoPedro);
    expect(data!.every((l) => l.unidade_id === ESTANCIA_AURORA)).toBe(true);

    const doAdmin = exigir(
      await admin.from("lancamentos_conecta").select("id").in("alimentacao_id", alimentacoes),
      "lançamentos pelo admin",
    );
    expect(doAdmin).toHaveLength(3);
  });

  it("o custo da empresa para atender a Aurora não chega ao produtor; o Admin geral lê o mesmo lançamento", async () => {
    const { data, error } = await produtor.rpc("lancamentos_conecta_do_escopo");
    expect(error).toBeNull();
    expect(data!.map((l) => l.lancamento_id)).not.toContain(lancamentos.empresaNaAurora);
    expect(data!.every((l) => l.custo_de === "propriedade")).toBe(true);

    const [doAdmin] = exigir(
      await admin.from("lancamentos_conecta").select("custo_de, responsavel, unidade_id").eq("id", lancamentos.empresaNaAurora!),
      "custo da empresa pelo admin",
    );
    expect(doAdmin).toEqual({ custo_de: "empresa", responsavel: "Técnico de campo (teste)", unidade_id: ESTANCIA_AURORA });
  });

  it("colunas da lista, sem transcrição", async () => {
    const { data } = await produtor.rpc("lancamentos_conecta_do_escopo");
    const linha = data!.find((l) => l.lancamento_id === lancamentos.aurora)!;
    expect(Object.keys(linha).sort()).toEqual([...CAMPOS_DO_LANCAMENTO].sort());
    expect(JSON.stringify(data)).not.toContain("TRANSCRICAO-TESTE-PRODUTOR");
  });

  it("não lê tabela do Conecta direto; o Admin geral lê as mesmas linhas", async () => {
    expect((await produtor.from("lancamentos_conecta").select("id").in("alimentacao_id", alimentacoes)).data).toEqual([]);
    expect((await produtor.from("alimentacoes").select("id").in("id", alimentacoes)).data).toEqual([]);
    expect((await produtor.from("rubricas").select("id").eq("id", COMBUSTIVEL)).data).toEqual([]);
    expect((await admin.from("alimentacoes").select("id").in("id", alimentacoes)).data).toHaveLength(3);
    expect((await admin.from("rubricas").select("id").eq("id", COMBUSTIVEL)).data).toHaveLength(1);
  });

  it("não confere nem a própria alimentação", async () => {
    const id = crypto.randomUUID();
    exigir(
      await fixture
        .from("alimentacoes")
        .insert({
          id,
          org_id: ORG,
          contrato_id: SANTO_ANGELO,
          tipo: "audio",
          arquivo_path: `teste-rls-produtor/${id}.ogg`,
          arquivo_mime: "audio/ogg",
          arquivo_bytes: 1,
          arquivo_hash: "0".repeat(64),
          enviada_por: usuarioProdutor!,
        })
        .select("id"),
      "alimentação do produtor",
    );
    alimentacoes.push(id);
    const { error } = await produtor.rpc("conferir_alimentacao", {
      p_alimentacao: id,
      p_rubrica: COMBUSTIVEL,
      p_unidade: ESTANCIA_AURORA,
      p_descricao: "tentativa do produtor",
      p_valor: 10,
      p_competencia: "2026-11-01",
    });
    expect(error).not.toBeNull();
    const [linha] = exigir(await fixture.from("alimentacoes").select("status").eq("id", id), "status");
    expect(linha.status).toBe("pendente");
  });
});
