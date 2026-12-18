import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { clienteDeFixture, como, exigir, ORG, PERSONAS, type Cliente } from "./apoio";

/**
 * Previstos, lançamento manual e plano pela tela (0053).
 *
 * - Admin geral (alimentacoes:editar) cria conta no plano, lança, prevê em 3
 *   parcelas, paga (vira lançamento manual) e cancela;
 * - lado errado (conta de despesa numa entrada) dá 22023;
 * - Suporte/Auditoria (interno sem editar) recebe 42501 em toda escrita;
 * - `previstos_do_contrato()`: o Admin geral lê; o contratante (fiscal) lê 0
 *   linhas do mesmo contrato.
 *
 * Cliente, contrato e unidade são do próprio teste; a limpeza apaga pelo id.
 */

const MARCA = crypto.randomUUID().slice(0, 8);

let fixture: Cliente;
let admin: Cliente;
let suporte: Cliente;
let fiscal: Cliente;

let contratante: string | undefined;
let contrato: string | undefined;
let unidade: string | undefined;
let despesa: string | undefined;
let subconta: string | undefined;

beforeAll(async () => {
  fixture = clienteDeFixture();
  contratante = exigir(await fixture.from("contratantes").insert({ org_id: ORG, nome: `Fazenda teste previstos ${MARCA}` }).select("id").single(), "contratante").id;
  contrato = exigir(
    await fixture.from("contratos").insert({ org_id: ORG, contratante_id: contratante, numero: `PRV-${MARCA}` }).select("id").single(),
    "contrato",
  ).id;
  unidade = exigir(
    await fixture.from("unidades").insert({ org_id: ORG, contratante_id: contratante, nome: `Sede previstos ${MARCA}` }).select("id").single(),
    "unidade",
  ).id;
  exigir(await fixture.from("contrato_unidades").insert({ contrato_id: contrato, unidade_id: unidade }).select("contrato_id"), "contrato_unidades");
  [admin, suporte, fiscal] = await Promise.all([como(PERSONAS.adminGeral.email), como(PERSONAS.suporte.email), como(PERSONAS.fiscal.email)]);
}, 60_000);

afterAll(async () => {
  if (!fixture || !contratante) return;
  if (contrato) {
    const previstos = (await fixture.from("previstos_conecta").select("id").eq("contrato_id", contrato)).data ?? [];
    for (const p of previstos) await fixture.from("previstos_conecta").delete().eq("id", p.id);
    const lancamentos = (await fixture.from("lancamentos_conecta").select("id").eq("contrato_id", contrato)).data ?? [];
    for (const l of lancamentos) await fixture.from("lancamentos_conecta").delete().eq("id", l.id);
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

describe("plano de contas pela tela", () => {
  it("Admin geral cria conta e subconta; a subconta herda a natureza", async () => {
    const conta = await admin.rpc("criar_rubrica", { p_contratante: contratante!, p_nome: `Energia ${MARCA}`, p_natureza: "despesa" });
    expect(conta.error).toBeNull();
    despesa = conta.data!;
    const sub = await admin.rpc("criar_rubrica", { p_contratante: contratante!, p_nome: "Luz da sede", p_pai: despesa });
    expect(sub.error).toBeNull();
    subconta = sub.data!;
    const lida = exigir(await fixture.from("rubricas").select("natureza, pai_id").eq("id", subconta).single(), "subconta");
    expect(lida).toEqual({ natureza: "despesa", pai_id: despesa });
  });

  it("nome repetido dá 23505; Suporte/Auditoria dá 42501", async () => {
    const repetida = await admin.rpc("criar_rubrica", { p_contratante: contratante!, p_nome: `Energia ${MARCA}`, p_natureza: "despesa" });
    expect(repetida.error?.code).toBe("23505");
    const negada = await suporte.rpc("criar_rubrica", { p_contratante: contratante!, p_nome: "Outra", p_natureza: "despesa" });
    expect(negada.error?.code).toBe("42501");
  });
});

describe("lançamento manual e previstos", () => {
  it("lança na subconta (manual) e recusa a conta-título e o lado errado", async () => {
    const base = { p_contrato: contrato!, p_data: "2026-11-10", p_valor: 150, p_descricao: "luz (teste)", p_unidade: unidade };
    const ok = await admin.rpc("lancar_manual", { ...base, p_sentido: "saida", p_rubrica: subconta!, p_fornecedor: `Elétrica ${MARCA}` });
    expect(ok.error).toBeNull();
    const l = exigir(await fixture.from("lancamentos_conecta").select("origem, valor, competencia, fornecedor_id").eq("id", ok.data!).single(), "lançamento");
    expect(l).toMatchObject({ origem: "manual", valor: 150, competencia: "2026-11-01" });
    expect(l.fornecedor_id).not.toBeNull();

    expect((await admin.rpc("lancar_manual", { ...base, p_sentido: "saida", p_rubrica: despesa! })).error?.code).toBe("22023");
    expect((await admin.rpc("lancar_manual", { ...base, p_sentido: "entrada", p_rubrica: subconta! })).error?.code).toBe("22023");
    expect((await suporte.rpc("lancar_manual", { ...base, p_sentido: "saida", p_rubrica: subconta! })).error?.code).toBe("42501");
  });

  it("prevê em 3 parcelas mensais, paga uma e cancela outra", async () => {
    const criado = await admin.rpc("prever", {
      p_contrato: contrato!, p_sentido: "saida", p_vencimento: "2027-01-31", p_valor: 1000, p_descricao: "trator", p_vezes: 3,
    });
    expect(criado.error).toBeNull();
    expect(criado.data).toBe(3);

    const lidos = exigir(await admin.rpc("previstos_do_contrato", { p_contrato: contrato! }), "previstos");
    expect(lidos.map((p) => [p.descricao, p.vencimento])).toEqual([
      ["trator (1/3)", "2027-01-31"],
      ["trator (2/3)", "2027-02-28"],
      ["trator (3/3)", "2027-03-31"],
    ]);

    const [primeira, segunda] = lidos;
    // Sem conta do plano: pagar exige escolher uma.
    expect((await admin.rpc("pagar_previsto", { p_previsto: primeira.id, p_data: "2027-01-30" })).error?.code).toBe("22023");
    const pago = await admin.rpc("pagar_previsto", { p_previsto: primeira.id, p_data: "2027-01-30", p_valor: 980, p_rubrica: subconta! });
    expect(pago.error).toBeNull();
    const l = exigir(await fixture.from("lancamentos_conecta").select("origem, valor, data").eq("id", pago.data!).single(), "pago");
    expect(l).toMatchObject({ origem: "manual", valor: 980, data: "2027-01-30" });
    expect((await admin.rpc("pagar_previsto", { p_previsto: primeira.id, p_data: "2027-01-30", p_rubrica: subconta! })).error?.code).toBe("22023");

    expect((await suporte.rpc("cancelar_previsto", { p_previsto: segunda.id, p_motivo: "não vai" })).error?.code).toBe("42501");
    expect((await admin.rpc("cancelar_previsto", { p_previsto: segunda.id, p_motivo: "x" })).error?.code).toBe("22023");
    expect((await admin.rpc("cancelar_previsto", { p_previsto: segunda.id, p_motivo: "renegociado" })).error).toBeNull();

    const depois = exigir(await admin.rpc("previstos_do_contrato", { p_contrato: contrato! }), "previstos");
    expect(depois.map((p) => [p.descricao, p.status])).toEqual([
      ["trator (1/3)", "pago"],
      ["trator (3/3)", "previsto"],
    ]);
  });

  it("o contratante não lê os previstos que o Admin geral lê", async () => {
    const { data, error } = await fiscal.rpc("previstos_do_contrato", { p_contrato: contrato! });
    expect(error).toBeNull();
    expect(data).toEqual([]);
    const direto = await fiscal.from("previstos_conecta").select("id").eq("contrato_id", contrato!);
    expect(direto.data ?? []).toEqual([]);
  });
});
