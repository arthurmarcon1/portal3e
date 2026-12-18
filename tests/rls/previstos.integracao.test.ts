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
 * Edição (0054): lançamento inteiro, excluir e restaurar, transferência,
 * previsto em série, desfazer pagamento, renomear e desativar conta do plano.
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
    const excluidos = (await fixture.from("lancamentos_excluidos").select("id").eq("contrato_id", contrato)).data ?? [];
    for (const e of excluidos) await fixture.from("lancamentos_excluidos").delete().eq("id", e.id);
    const previstos = (await fixture.from("previstos_conecta").select("id").eq("contrato_id", contrato)).data ?? [];
    for (const p of previstos) await fixture.from("previstos_conecta").delete().eq("id", p.id);
    const lancamentos = (await fixture.from("lancamentos_conecta").select("id").eq("contrato_id", contrato)).data ?? [];
    for (const l of lancamentos) await fixture.from("lancamentos_conecta").delete().eq("id", l.id);
  }
  const fornecedores = (await fixture.from("fornecedores").select("id").eq("contratante_id", contratante)).data ?? [];
  for (const f of fornecedores) await fixture.from("fornecedores").delete().eq("id", f.id);
  const contas = (await fixture.from("contas_bancarias").select("id").eq("contratante_id", contratante)).data ?? [];
  for (const c of contas) await fixture.from("contas_bancarias").delete().eq("id", c.id);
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

/** O que muda depois de criado (0054). Cada caso cria o que usa. */
describe("edição", () => {
  const novo = async (descricao: string, valor = 100) => {
    const r = await admin.rpc("lancar_manual", {
      p_contrato: contrato!, p_sentido: "saida", p_data: "2026-10-05", p_valor: valor, p_descricao: descricao, p_rubrica: subconta!,
    });
    expect(r.error).toBeNull();
    return r.data!;
  };
  const prever = async (descricao: string, vezes: number) => {
    const r = await admin.rpc("prever", {
      p_contrato: contrato!, p_sentido: "saida", p_vencimento: "2027-05-10", p_valor: 50, p_descricao: descricao, p_rubrica: subconta!, p_vezes: vezes,
    });
    expect(r.error).toBeNull();
    return exigir(
      await admin.from("previstos_conecta").select("id, descricao, vencimento, valor, status, parcela").eq("contrato_id", contrato!).like("descricao", `${descricao}%`).order("vencimento"),
      "previstos",
    );
  };

  it("edita valor e data (a competência acompanha); UPDATE direto do valor continua barrado", async () => {
    const id = await novo("editar (teste)");
    const ok = await admin.rpc("editar_lancamento", {
      p_lancamento: id, p_valor: 120.5, p_descricao: "editado (teste)", p_data: "2026-09-30", p_rubrica: subconta!, p_unidade: unidade,
    });
    expect(ok.error).toBeNull();
    const l = exigir(await admin.from("lancamentos_conecta").select("valor, descricao, data, competencia, unidade_id").eq("id", id).single(), "editado");
    expect(l).toEqual({ valor: 120.5, descricao: "editado (teste)", data: "2026-09-30", competencia: "2026-09-01", unidade_id: unidade });

    expect((await admin.from("lancamentos_conecta").update({ valor: 1 }).eq("id", id)).error?.code).toBe("22023");
    const negado = await suporte.rpc("editar_lancamento", { p_lancamento: id, p_valor: 1, p_descricao: "x", p_rubrica: subconta! });
    expect(negado.error?.code).toBe("42501");
  });

  it("no que veio de planilha, mudar o valor pede motivo; excluído não volta na reimportação", async () => {
    const linha = {
      org_id: ORG, contrato_id: contrato!, rubrica_id: subconta!, descricao: "planilha (teste)", valor: 70, competencia: "2026-08-01", data: "2026-08-10",
      criado_por: exigir(await fixture.from("lancamentos_conecta").select("criado_por").eq("contrato_id", contrato!).limit(1).single(), "autor").criado_por,
      origem: "importacao", importacao_chave: `teste-${MARCA}`,
    };
    const { id } = exigir(await fixture.from("lancamentos_conecta").insert(linha).select("id").single(), "importado");
    const base = { p_lancamento: id, p_valor: 75, p_descricao: "planilha (teste)", p_data: "2026-08-10", p_rubrica: subconta! };
    expect((await admin.rpc("editar_lancamento", base)).error?.code).toBe("22023");
    expect((await admin.rpc("editar_lancamento", { ...base, p_motivo: "nota fiscal" })).error).toBeNull();

    expect((await suporte.rpc("excluir_lancamento", { p_lancamento: id, p_motivo: "duplicado" })).error?.code).toBe("42501");
    expect((await admin.rpc("excluir_lancamento", { p_lancamento: id, p_motivo: "" })).error?.code).toBe("22023");
    const excluido = await admin.rpc("excluir_lancamento", { p_lancamento: id, p_motivo: "duplicado" });
    expect(excluido.error).toBeNull();

    const denovo = await fixture.from("lancamentos_conecta").insert(linha).select("id");
    expect(denovo.error).toBeNull();
    expect(denovo.data).toEqual([]);

    // Quem confere lê o excluído; o contratante, não.
    expect(exigir(await admin.from("lancamentos_excluidos").select("id").eq("id", excluido.data!), "excluído")).toHaveLength(1);
    expect((await fiscal.from("lancamentos_excluidos").select("id").eq("id", excluido.data!)).data ?? []).toEqual([]);

    expect((await admin.rpc("restaurar_lancamento", { p_excluido: excluido.data! })).error).toBeNull();
    const voltou = exigir(await admin.from("lancamentos_conecta").select("valor, importacao_chave").eq("id", id).single(), "restaurado");
    expect(voltou).toEqual({ valor: 75, importacao_chave: `teste-${MARCA}` });
    expect((await admin.rpc("restaurar_lancamento", { p_excluido: excluido.data! })).error?.code).toBe("22023");
  });

  it("a busca acha sem acento, soma o filtro inteiro e não abre para o contratante", async () => {
    await novo(`Manutenção ${MARCA}`, 30);
    await novo(`manutencao ${MARCA}`, 12);
    const busca = { p_contrato: contrato!, p_busca: `MANUTENÇÃO ${MARCA}`, p_limite: 1 };
    const r = exigir(await admin.rpc("buscar_lancamentos", busca), "busca");
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ total_linhas: 2, total_saidas: 42, total_entradas: 0, lado: "saida" });
    expect(exigir(await admin.rpc("buscar_lancamentos", { ...busca, p_lado: "entrada" }), "entradas")).toEqual([]);
    expect(exigir(await fiscal.rpc("buscar_lancamentos", busca), "contratante")).toEqual([]);
  });

  it("transfere entre duas contas do cliente e recusa a mesma conta", async () => {
    const contas = exigir(
      await admin.from("contas_bancarias").insert(["Banco", "Caixa"].map((nome) => ({ org_id: ORG, contratante_id: contratante!, nome }))).select("id"),
      "contas",
    );
    const base = { p_contrato: contrato!, p_data: "2026-10-02", p_valor: 300, p_origem: contas[0].id };
    expect((await admin.rpc("transferir_entre_contas", { ...base, p_destino: contas[0].id })).error?.code).toBe("22023");
    expect((await suporte.rpc("transferir_entre_contas", { ...base, p_destino: contas[1].id })).error?.code).toBe("42501");
    const ok = await admin.rpc("transferir_entre_contas", { ...base, p_destino: contas[1].id });
    expect(ok.error).toBeNull();
    const l = exigir(await admin.from("lancamentos_conecta").select("tipo, rubrica_id, conta_destino_id").eq("id", ok.data!).single(), "transferência");
    expect(l).toEqual({ tipo: "transferencia", rubrica_id: null, conta_destino_id: contas[1].id });
  });

  it("edita esta parcela e as seguintes, sem tocar na anterior", async () => {
    const [p1, p2] = await prever(`serie-${MARCA}`, 3);
    const r = await admin.rpc("editar_previsto", {
      p_previsto: p2.id, p_vencimento: "2027-06-15", p_valor: 60, p_descricao: p2.descricao, p_rubrica: subconta!, p_seguintes: true,
    });
    expect(r.error).toBeNull();
    expect(r.data).toBe(2);
    const depois = exigir(
      await admin.from("previstos_conecta").select("vencimento, valor, descricao").like("descricao", `serie-${MARCA}%`).order("vencimento"),
      "série",
    );
    expect(depois).toEqual([
      { vencimento: "2027-05-10", valor: 50, descricao: `serie-${MARCA} (1/3)` },
      { vencimento: "2027-06-15", valor: 60, descricao: `serie-${MARCA} (2/3)` },
      { vencimento: "2027-07-15", valor: 60, descricao: `serie-${MARCA} (3/3)` },
    ]);
    expect((await suporte.rpc("editar_previsto", { p_previsto: p1.id, p_vencimento: "2027-05-10", p_valor: 1, p_descricao: "x" })).error?.code).toBe("42501");

    expect((await admin.rpc("cancelar_previsto", { p_previsto: p2.id, p_motivo: "quitado", p_seguintes: true })).data).toBe(2);
    expect((await admin.rpc("reabrir_previsto", { p_previsto: p2.id })).error).toBeNull();
    expect((await admin.rpc("reabrir_previsto", { p_previsto: p1.id })).error?.code).toBe("22023");
  });

  it("desfazer o pagamento tira o lançamento e reabre o previsto", async () => {
    const [p] = await prever(`desfazer-${MARCA}`, 1);
    const lancamento = await admin.rpc("pagar_previsto", { p_previsto: p.id, p_data: "2026-10-20" });
    expect(lancamento.error).toBeNull();
    expect((await suporte.rpc("desfazer_pagamento", { p_previsto: p.id })).error?.code).toBe("42501");
    expect((await admin.rpc("desfazer_pagamento", { p_previsto: p.id })).error).toBeNull();
    const depois = exigir(await admin.from("previstos_conecta").select("status, lancamento_id, pago_em").eq("id", p.id).single(), "previsto");
    expect(depois).toEqual({ status: "previsto", lancamento_id: null, pago_em: null });
    expect(exigir(await admin.from("lancamentos_conecta").select("id").eq("id", lancamento.data!), "lançamento")).toEqual([]);
  });

  it("renomeia conta; não desativa a que tem subconta ativa", async () => {
    expect((await admin.rpc("editar_rubrica", { p_rubrica: subconta!, p_nome: "Luz da casa", p_ativa: true })).error).toBeNull();
    expect((await admin.rpc("editar_rubrica", { p_rubrica: despesa!, p_nome: `Energia ${MARCA}`, p_ativa: false })).error?.code).toBe("22023");
    expect((await suporte.rpc("editar_rubrica", { p_rubrica: subconta!, p_nome: "x", p_ativa: true })).error?.code).toBe("42501");
    expect((await admin.rpc("editar_rubrica", { p_rubrica: subconta!, p_nome: "Luz da casa", p_ativa: false })).error).toBeNull();
    const lida = exigir(await admin.from("rubricas").select("nome, status").eq("id", subconta!).single(), "subconta");
    expect(lida).toEqual({ nome: "Luz da casa", status: "inativo" });
  });
});
