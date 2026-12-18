import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { clienteDeFixture, como, exigir, ORG, PERSONAS, type Cliente } from "./apoio";

/**
 * Importação de lançamentos pela tela (0052).
 *
 * - `estado_para_importacao()` e `importar_lancamentos()`: só interno com
 *   `importacao:criar` (Admin geral). Suporte/Auditoria (interno sem a
 *   permissão) e o contratante recebem 42501 — com o Admin geral como
 *   contraponto, no mesmo contrato;
 * - a gravação é idempotente: a segunda chamada não cria nada e devolve as
 *   chaves que já existiam;
 * - o pendente sem conta: entra com `sentido`, aparece como `sem_conta` nas
 *   pendências, conta no saldo da conta bancária e é classificado pela
 *   correção, só do mesmo lado;
 * - `mapeamentos_de_importacao`: quem importa lê e grava; Suporte não lê a
 *   linha que o Admin geral lê.
 *
 * Cliente, contrato e unidade são do próprio teste. A limpeza apaga pelo id,
 * lendo antes o que a função criou no contrato do teste.
 */

const MARCA = crypto.randomUUID().slice(0, 8);
const MES = "2026-10-01";

let fixture: Cliente;
let admin: Cliente;
let suporte: Cliente;
let fiscal: Cliente;

let contratante: string | undefined;
let contrato: string | undefined;
let unidade: string | undefined;
const mapeamentos: string[] = [];

function dados() {
  return {
    plano: [
      { chave: `d_teste_${MARCA}`, nome: `Despesa teste ${MARCA}`, natureza: "despesa", subcontas: [{ chave: `d_teste_${MARCA}.diesel`, nome: "Diesel" }] },
      { chave: `r_teste_${MARCA}`, nome: `Receita teste ${MARCA}`, natureza: "receita", subcontas: [] },
    ],
    fornecedores: [`Posto teste ${MARCA}`],
    contas: [`Banco teste ${MARCA}`, `Aplicação teste ${MARCA}`],
    saldos: [{ conta: `Banco teste ${MARCA}`, competencia: MES, saldo: 1000 }],
    lancamentos: [
      {
        chave: `teste-imp-${MARCA}-1`, tipo: "movimento", rubrica: `d_teste_${MARCA}.diesel`, sentido: "saida", unidade,
        descricao: "diesel (teste importação)", valor: 300, data: "2026-10-05", fornecedor: `Posto teste ${MARCA}`,
        conta: `Banco teste ${MARCA}`, conta_destino: null, forma: "pix", cheque: null,
      },
      {
        chave: `teste-imp-${MARCA}-2`, tipo: "movimento", rubrica: null, sentido: "saida", unidade,
        descricao: "compra sem conta (teste importação)", valor: 100, data: "2026-10-06", fornecedor: null,
        conta: `Banco teste ${MARCA}`, conta_destino: null, forma: null, cheque: null,
      },
      {
        chave: `teste-imp-${MARCA}-3`, tipo: "transferencia", rubrica: null, sentido: "saida", unidade: null,
        descricao: "aplicação (teste importação)", valor: 200, data: "2026-10-07", fornecedor: null,
        conta: `Banco teste ${MARCA}`, conta_destino: null, forma: null, cheque: null,
      },
    ],
  };
}

async function lancamentosDoTeste() {
  if (!contrato) return [];
  return exigir(
    await fixture.from("lancamentos_conecta").select("id, rubrica_id, sentido, tipo, importacao_chave").eq("contrato_id", contrato).order("importacao_chave"),
    "lançamentos do teste",
  );
}

beforeAll(async () => {
  fixture = clienteDeFixture();
  contratante = exigir(await fixture.from("contratantes").insert({ org_id: ORG, nome: `Fazenda teste importação ${MARCA}` }).select("id").single(), "contratante").id;
  contrato = exigir(
    await fixture.from("contratos").insert({ org_id: ORG, contratante_id: contratante, numero: `IMP-${MARCA}` }).select("id").single(),
    "contrato",
  ).id;
  unidade = exigir(
    await fixture.from("unidades").insert({ org_id: ORG, contratante_id: contratante, nome: `Sede teste ${MARCA}` }).select("id").single(),
    "unidade",
  ).id;
  exigir(await fixture.from("contrato_unidades").insert({ contrato_id: contrato, unidade_id: unidade }).select("contrato_id"), "contrato_unidades");

  [admin, suporte, fiscal] = await Promise.all([como(PERSONAS.adminGeral.email), como(PERSONAS.suporte.email), como(PERSONAS.fiscal.email)]);
}, 60_000);

afterAll(async () => {
  if (!fixture || !contratante) return;
  for (const id of mapeamentos) await fixture.from("mapeamentos_de_importacao").delete().eq("id", id);
  for (const l of await lancamentosDoTeste().catch(() => [])) await fixture.from("lancamentos_conecta").delete().eq("id", l.id);
  const contas = (await fixture.from("contas_bancarias").select("id").eq("contratante_id", contratante)).data ?? [];
  for (const c of contas) {
    const saldos = (await fixture.from("saldos_de_abertura").select("id").eq("conta_bancaria_id", c.id)).data ?? [];
    for (const s of saldos) await fixture.from("saldos_de_abertura").delete().eq("id", s.id);
    await fixture.from("contas_bancarias").delete().eq("id", c.id);
  }
  const fornecedores = (await fixture.from("fornecedores").select("id").eq("contratante_id", contratante)).data ?? [];
  for (const f of fornecedores) await fixture.from("fornecedores").delete().eq("id", f.id);
  const rubricas = (await fixture.from("rubricas").select("id, pai_id").eq("contratante_id", contratante)).data ?? [];
  for (const r of rubricas.filter((x) => x.pai_id)) await fixture.from("rubricas").delete().eq("id", r.id);
  for (const r of rubricas.filter((x) => !x.pai_id)) await fixture.from("rubricas").delete().eq("id", r.id);
  if (contrato && unidade) await fixture.from("contrato_unidades").delete().eq("contrato_id", contrato).eq("unidade_id", unidade);
  if (unidade) await fixture.from("unidades").delete().eq("id", unidade);
  if (contrato) await fixture.from("contratos").delete().eq("id", contrato);
  await fixture.from("contratantes").delete().eq("id", contratante);
}, 60_000);

describe("estado_para_importacao()", () => {
  it("Admin geral (importacao:criar) recebe o estado do contrato, com a unidade", async () => {
    const { data, error } = await admin.rpc("estado_para_importacao", { p_contrato: contrato! });
    expect(error).toBeNull();
    expect(data).toMatchObject({ rubricas: [], chaves: [], meses_fechados: [], unidades: [unidade] });
  });

  it("Suporte/Auditoria (interno, sem a permissão) e o contratante: 42501", async () => {
    for (const quem of [suporte, fiscal]) {
      const { error } = await quem.rpc("estado_para_importacao", { p_contrato: contrato! });
      expect(error?.code).toBe("42501");
    }
  });
});

describe("importar_lancamentos()", () => {
  it("Suporte/Auditoria não grava (e nada entra)", async () => {
    const { error } = await suporte.rpc("importar_lancamentos", { p_contrato: contrato!, p_dados: dados() });
    expect(error?.code).toBe("42501");
    expect(await lancamentosDoTeste()).toHaveLength(0);
  });

  it("Admin geral grava tudo numa chamada; o pendente entra com o sentido", async () => {
    const { data, error } = await admin.rpc("importar_lancamentos", { p_contrato: contrato!, p_dados: dados() });
    expect(error).toBeNull();
    expect(data).toMatchObject({
      rubricas_novas: 3,
      fornecedores_novos: 1,
      contas_novas: 2,
      saldos_gravados: 1,
      lancamentos_novos: 3,
      pendentes_novos: 1,
      transferencias_novas: 1,
      ja_existiam: [],
      mes_fechado: [],
    });
    const linhas = await lancamentosDoTeste();
    expect(linhas.map((l) => [l.tipo, l.rubrica_id === null, l.sentido])).toEqual([
      ["movimento", false, null],
      ["movimento", true, "saida"],
      ["transferencia", true, null],
    ]);
  });

  it("de novo, com a mesma planilha: nada novo, e as chaves voltam como já existentes", async () => {
    const { data, error } = await admin.rpc("importar_lancamentos", { p_contrato: contrato!, p_dados: dados() });
    expect(error).toBeNull();
    expect(data).toMatchObject({ rubricas_novas: 0, fornecedores_novos: 0, contas_novas: 0, lancamentos_novos: 0 });
    expect((data as { ja_existiam: string[] }).ja_existiam).toHaveLength(3);
    expect(await lancamentosDoTeste()).toHaveLength(3);
  });

  it("lançamento do lado errado da conta é recusado e nada da chamada fica", async () => {
    const errado = dados();
    errado.lancamentos = [{ ...errado.lancamentos[0], chave: `teste-imp-${MARCA}-errado`, sentido: "entrada" }];
    const { error } = await admin.rpc("importar_lancamentos", { p_contrato: contrato!, p_dados: errado });
    expect(error?.code).toBe("22023");
    expect(await lancamentosDoTeste()).toHaveLength(3);
  });
});

describe("o pendente sem conta", () => {
  it("aparece como sem_conta nas pendências do mês", async () => {
    const pendencias = exigir(await admin.rpc("pendencias_do_mes", { p_contrato: contrato!, p_competencia: MES }), "pendências");
    const [pendente] = (await lancamentosDoTeste()).filter((l) => l.tipo === "movimento" && l.rubrica_id === null);
    expect(pendencias.filter((p) => p.tipo === "sem_conta").map((p) => p.id)).toEqual([pendente.id]);
  });

  it("conta no saldo da conta bancária, pelo sentido", async () => {
    const contas = exigir(await admin.rpc("contas_do_contrato", { p_contrato: contrato! }), "contas");
    const banco = contas.find((c) => c.conta === `Banco teste ${MARCA}` && c.competencia === MES)!;
    expect(banco).toMatchObject({ saldo_abertura: 1000, entradas: 0, saidas: 400, transferencias_saida: 200 });
  });

  it("a correção classifica só do mesmo lado", async () => {
    const [pendente] = (await lancamentosDoTeste()).filter((l) => l.tipo === "movimento" && l.rubrica_id === null);
    const rubricas = exigir(await fixture.from("rubricas").select("id, chave").eq("contratante_id", contratante!), "rubricas");
    const receita = rubricas.find((r) => r.chave === `r_teste_${MARCA}`)!;
    const diesel = rubricas.find((r) => r.chave === `d_teste_${MARCA}.diesel`)!;

    const lado = await admin.rpc("corrigir_lancamento", { p_lancamento: pendente.id, p_rubrica: receita.id });
    expect(lado.error?.code).toBe("22023");

    const certo = await admin.rpc("corrigir_lancamento", { p_lancamento: pendente.id, p_rubrica: diesel.id });
    expect(certo.error).toBeNull();
    const depois = await lancamentosDoTeste();
    expect(depois.find((l) => l.id === pendente.id)?.rubrica_id).toBe(diesel.id);
  });
});

describe("mapeamentos_de_importacao", () => {
  it("Admin geral grava e lê; Suporte não lê a mesma linha nem grava", async () => {
    const criado = exigir(
      await admin
        .from("mapeamentos_de_importacao")
        .insert({ org_id: ORG, contratante_id: contratante!, nome: `Teste ${MARCA}`, mapeamento: { versao: 1 }, criado_por: PERSONAS.adminGeral.id })
        .select("id")
        .single(),
      "mapeamento",
    );
    mapeamentos.push(criado.id);

    const doAdmin = exigir(await admin.from("mapeamentos_de_importacao").select("id").eq("id", criado.id), "leitura do admin");
    const doSuporte = exigir(await suporte.from("mapeamentos_de_importacao").select("id").eq("id", criado.id), "leitura do suporte");
    expect(doAdmin).toHaveLength(1);
    expect(doSuporte).toHaveLength(0);

    const { error } = await suporte
      .from("mapeamentos_de_importacao")
      .insert({ org_id: ORG, contratante_id: contratante!, nome: `Suporte ${MARCA}`, mapeamento: { versao: 1 }, criado_por: PERSONAS.suporte.id });
    expect(error?.code).toBe("42501");
  });
});
