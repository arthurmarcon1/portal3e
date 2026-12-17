import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { clienteDeFixture, como, exigir, ORG, PERSONAS, SENHA, type Cliente } from "./apoio";

/**
 * Fechamento do mês (0050).
 *
 * - `saldos_para_fechar()`: abertura + entradas − saídas = calculado;
 * - `fechar_mes()`: recusa com pendência e com extrato diferente; fecha sem
 *   as duas, grava quem fechou e cria a abertura do mês seguinte;
 * - a trava: lançamento e saldo do mês fechado não mudam, nem pela
 *   `service_role`; reaberto, voltam a mudar;
 * - `reabrir_mes()`: só quem tem `alimentacoes:editar` e
 *   `administracao:editar` (Admin geral), com motivo; o histórico fica;
 * - `meses_fechados()`: a empresa lê competência e data, nada mais; o
 *   contratante, nada.
 *
 * Contratante, contrato, conta e usuário da empresa são do próprio teste —
 * um contrato do seed pode ter alimentação pendente, que impede fechar
 * qualquer mês dele. A limpeza apaga pelo id; o fechamento sai primeiro,
 * senão a trava segura os lançamentos.
 */

const COMBUSTIVEL = "7de25b52-578c-4a62-b98d-8069136cfc1d";
const VENDA_DE_GADO = "2bfe605b-48f3-4780-b57d-e7b878a017b9";
const MES = "2026-11-01";
const SEGUINTE = "2026-12-01";

const MARCA = crypto.randomUUID().slice(0, 8);
const EMAIL_EMPRESA = `teste-rls-fechamento-${MARCA}@conecta.portal3e`;

let fixture: Cliente;
let empresa: Cliente;
let admin: Cliente;
let suporte: Cliente;
let fiscal: Cliente;

let usuarioEmpresa: string | undefined;
let contratante: string | undefined;
let contrato: string | undefined;
let unidade: string | undefined;
let conta: string | undefined;
let fornecedor: string | undefined;
const lancamentos: string[] = [];

async function fechamentosDoTeste(): Promise<{ id: string; reaberto_em: string | null; motivo_reabertura: string | null }[]> {
  if (!contrato) return [];
  return exigir(
    await fixture.from("fechamentos_de_mes").select("id, reaberto_em, motivo_reabertura").eq("contrato_id", contrato).order("fechado_em"),
    "fechamentos do teste",
  );
}

beforeAll(async () => {
  fixture = clienteDeFixture();
  const [perfil] = exigir(
    await fixture.from("perfis").select("id").eq("org_id", ORG).eq("chave", "gestor_empresa"),
    "perfil gestor_empresa",
  );
  if (!perfil) throw new Error("fixture: perfil gestor_empresa ausente — migração 0033 não aplicada no alvo.");

  contratante = exigir(await fixture.from("contratantes").insert({ org_id: ORG, nome: `Fazenda teste fechamento ${MARCA}` }).select("id").single(), "contratante").id;
  contrato = exigir(
    await fixture.from("contratos").insert({ org_id: ORG, contratante_id: contratante, numero: `FECH-${MARCA}` }).select("id").single(),
    "contrato",
  ).id;
  unidade = exigir(
    await fixture.from("unidades").insert({ org_id: ORG, contratante_id: contratante, nome: `Sede teste ${MARCA}` }).select("id").single(),
    "unidade",
  ).id;
  conta = exigir(
    await fixture.from("contas_bancarias").insert({ org_id: ORG, contratante_id: contratante, nome: `Banco teste ${MARCA}` }).select("id").single(),
    "conta",
  ).id;
  exigir(await fixture.from("saldos_de_abertura").insert({ org_id: ORG, conta_bancaria_id: conta, competencia: MES, saldo: 1000 }).select("id"), "saldo");
  fornecedor = exigir(
    await fixture.from("fornecedores").insert({ org_id: ORG, contratante_id: contratante, nome: `Posto teste ${MARCA}` }).select("id").single(),
    "fornecedor",
  ).id;

  const base = {
    org_id: ORG,
    contrato_id: contrato,
    unidade_id: unidade,
    competencia: MES,
    origem: "importacao",
    criado_por: PERSONAS.adminGeral.id,
    tipo: "movimento",
    conta_bancaria_id: conta,
    conta_destino_id: null as string | null,
  };
  lancamentos.push(
    ...exigir(
      await fixture
        .from("lancamentos_conecta")
        .insert([
          { ...base, importacao_chave: `teste-fech-${MARCA}-1`, rubrica_id: COMBUSTIVEL, fornecedor_id: fornecedor, descricao: "diesel (teste fechamento)", valor: 320 },
          // Sem fornecedor: é a pendência que segura o primeiro fechamento.
          { ...base, importacao_chave: `teste-fech-${MARCA}-2`, rubrica_id: VENDA_DE_GADO, fornecedor_id: null, descricao: "boi (teste fechamento)", valor: 500 },
        ])
        .select("id, valor")
        .order("valor"),
      "lançamentos",
    ).map((l) => l.id),
  );

  const { data: criado, error } = await fixture.auth.admin.createUser({ email: EMAIL_EMPRESA, password: SENHA, email_confirm: true });
  if (error || !criado.user) throw new Error(`fixture (auth da empresa): ${error?.message}`);
  usuarioEmpresa = criado.user.id;
  exigir(
    await fixture
      .from("usuarios")
      .insert({ id: usuarioEmpresa, org_id: ORG, tipo: "empresa", nome: "Teste RLS fechamento", email_login: EMAIL_EMPRESA, precisa_trocar_senha: false })
      .select("id"),
    "usuário da empresa",
  );
  exigir(await fixture.from("usuario_perfis").insert({ usuario_id: usuarioEmpresa, perfil_id: perfil.id }).select("usuario_id"), "perfil");
  exigir(await fixture.from("usuario_escopos").insert({ usuario_id: usuarioEmpresa, contrato_id: contrato }).select("id"), "escopo");

  [empresa, admin, suporte, fiscal] = await Promise.all([
    como(EMAIL_EMPRESA),
    como(PERSONAS.adminGeral.email),
    como(PERSONAS.suporte.email),
    como(PERSONAS.fiscal.email),
  ]);
}, 60_000);

afterAll(async () => {
  if (!fixture) return;
  for (const f of await fechamentosDoTeste().catch(() => [])) await fixture.from("fechamentos_de_mes").delete().eq("id", f.id);
  for (const id of lancamentos) await fixture.from("lancamentos_conecta").delete().eq("id", id);
  if (conta) {
    const saldos = (await fixture.from("saldos_de_abertura").select("id").eq("conta_bancaria_id", conta)).data ?? [];
    for (const s of saldos) await fixture.from("saldos_de_abertura").delete().eq("id", s.id);
    await fixture.from("contas_bancarias").delete().eq("id", conta);
  }
  if (fornecedor) await fixture.from("fornecedores").delete().eq("id", fornecedor);
  if (usuarioEmpresa) {
    await fixture.from("usuarios").delete().eq("id", usuarioEmpresa);
    await fixture.auth.admin.deleteUser(usuarioEmpresa);
  }
  if (unidade) await fixture.from("unidades").delete().eq("id", unidade);
  if (contrato) await fixture.from("contratos").delete().eq("id", contrato);
  if (contratante) await fixture.from("contratantes").delete().eq("id", contratante);
});

const extrato = (saldo: number) => [{ conta_bancaria_id: conta!, saldo }];

describe("fechamento do mês (0050)", () => {
  it("saldos_para_fechar: abertura + entradas − saídas = calculado", async () => {
    const saldos = exigir(await admin.rpc("saldos_para_fechar", { p_contrato: contrato!, p_competencia: MES }), "saldos");
    expect(saldos).toHaveLength(1);
    const [s] = saldos;
    expect({
      abertura: Number(s.saldo_abertura),
      informada: s.abertura_informada,
      entradas: Number(s.entradas),
      saidas: Number(s.saidas),
      calculado: Number(s.saldo_calculado),
      seguinte: s.saldo_seguinte,
    }).toEqual({ abertura: 1000, informada: true, entradas: 500, saidas: 320, calculado: 1180, seguinte: null });
  });

  it("com pendência no mês, não fecha", async () => {
    const r = await admin.rpc("fechar_mes", { p_contrato: contrato!, p_competencia: MES, p_extratos: extrato(1180) });
    expect(r.error?.code).toBe("22023");
    expect(r.error?.message).toMatch(/pendente/);
    expect(await fechamentosDoTeste()).toEqual([]);
  });

  it("com o extrato diferente do calculado, não fecha", async () => {
    exigir(await fixture.from("lancamentos_conecta").update({ fornecedor_id: fornecedor }).eq("id", lancamentos[1]).select("id"), "pendência resolvida");
    const r = await admin.rpc("fechar_mes", { p_contrato: contrato!, p_competencia: MES, p_extratos: extrato(1179.99) });
    expect(r.error?.code).toBe("22023");
    expect(r.error?.message).toMatch(/não bate/);
    expect(await fechamentosDoTeste()).toEqual([]);
  });

  it("empresa e quem não edita alimentação não fecham", async () => {
    for (const quem of [empresa, suporte]) {
      const r = await quem.rpc("fechar_mes", { p_contrato: contrato!, p_competencia: MES, p_extratos: extrato(1180) });
      expect(r.error?.code).toBe("42501");
    }
    expect(await fechamentosDoTeste()).toEqual([]);
  });

  it("sem pendência e com o extrato batendo, fecha — e o extrato vira a abertura do mês seguinte", async () => {
    const r = await admin.rpc("fechar_mes", { p_contrato: contrato!, p_competencia: MES, p_extratos: extrato(1180) });
    expect(r.error).toBeNull();
    const [f] = exigir(
      await fixture.from("fechamentos_de_mes").select("id, fechado_por, reaberto_em, fechamento_saldos(saldo_calculado, saldo_extrato)").eq("id", r.data!),
      "fechamento",
    );
    expect(f.fechado_por).toBe(PERSONAS.adminGeral.id);
    expect(f.reaberto_em).toBeNull();
    expect(f.fechamento_saldos.map((s) => [Number(s.saldo_calculado), Number(s.saldo_extrato)])).toEqual([[1180, 1180]]);
    const [seguinte] = exigir(
      await fixture.from("saldos_de_abertura").select("saldo").eq("conta_bancaria_id", conta!).eq("competencia", SEGUINTE),
      "abertura seguinte",
    );
    expect(Number(seguinte.saldo)).toBe(1180);
  });

  it("mês fechado: o lançamento não muda, não entra e o saldo não muda — nem pela service_role", async () => {
    const correcao = await admin.rpc("corrigir_lancamento", { p_lancamento: lancamentos[0], p_rubrica: COMBUSTIVEL, p_fornecedor: undefined, p_conta_bancaria: conta });
    expect(correcao.error?.code).toBe("22023");
    expect(correcao.error?.message).toMatch(/fechado/);

    const novo = await fixture.from("lancamentos_conecta").insert({
      org_id: ORG,
      contrato_id: contrato!,
      unidade_id: unidade,
      competencia: MES,
      origem: "importacao",
      importacao_chave: `teste-fech-${MARCA}-3`,
      criado_por: PERSONAS.adminGeral.id,
      tipo: "movimento",
      rubrica_id: COMBUSTIVEL,
      conta_bancaria_id: conta,
      fornecedor_id: fornecedor,
      descricao: "não entra (teste fechamento)",
      valor: 1,
    }).select("id");
    if (novo.data?.[0]) lancamentos.push(novo.data[0].id);
    expect(novo.error?.code).toBe("22023");

    const saldo = await fixture.from("saldos_de_abertura").update({ saldo: 1 }).eq("conta_bancaria_id", conta!).eq("competencia", MES).select("id");
    expect(saldo.error?.code).toBe("22023");
  });

  it("meses_fechados: a empresa lê competência e data; o contratante, nada; o fechamento em si, só o interno", async () => {
    const daEmpresa = exigir(await empresa.rpc("meses_fechados", { p_contrato: contrato! }), "meses pela empresa");
    expect(daEmpresa).toHaveLength(1);
    expect(Object.keys(daEmpresa[0]).sort()).toEqual(["competencia", "fechado_em"]);
    expect(daEmpresa[0].competencia).toBe(MES);
    expect((await fiscal.rpc("meses_fechados", { p_contrato: contrato! })).data).toEqual([]);

    expect((await empresa.from("fechamentos_de_mes").select("id").eq("contrato_id", contrato!)).data).toEqual([]);
    expect((await admin.from("fechamentos_de_mes").select("id").eq("contrato_id", contrato!)).data).toHaveLength(1);
  });

  it("reabrir: empresa e Suporte não reabrem; sem motivo, nem o Admin geral", async () => {
    for (const quem of [empresa, suporte]) {
      const r = await quem.rpc("reabrir_mes", { p_contrato: contrato!, p_competencia: MES, p_motivo: "motivo longo o bastante" });
      expect(r.error?.code).toBe("42501");
    }
    const curto = await admin.rpc("reabrir_mes", { p_contrato: contrato!, p_competencia: MES, p_motivo: "erro" });
    expect(curto.error?.code).toBe("22023");
    expect((await fechamentosDoTeste()).map((f) => f.reaberto_em)).toEqual([null]);
  });

  it("o Admin geral reabre com motivo: o histórico fica e o lançamento volta a mudar", async () => {
    const r = await admin.rpc("reabrir_mes", { p_contrato: contrato!, p_competencia: MES, p_motivo: "Extrato do banco chegou corrigido." });
    expect(r.error).toBeNull();
    const historico = await fechamentosDoTeste();
    expect(historico).toHaveLength(1);
    expect(historico[0].motivo_reabertura).toBe("Extrato do banco chegou corrigido.");
    expect(historico[0].reaberto_em).not.toBeNull();
    expect((await empresa.rpc("meses_fechados", { p_contrato: contrato! })).data).toEqual([]);

    const correcao = await admin.rpc("corrigir_lancamento", { p_lancamento: lancamentos[0], p_rubrica: COMBUSTIVEL, p_fornecedor: fornecedor, p_conta_bancaria: conta });
    expect(correcao.error).toBeNull();

    // Fechar de novo é uma linha nova; a reaberta continua lá.
    const outra = await admin.rpc("fechar_mes", { p_contrato: contrato!, p_competencia: MES, p_extratos: extrato(1180) });
    expect(outra.error).toBeNull();
    expect((await fechamentosDoTeste()).map((f) => f.reaberto_em === null)).toEqual([false, true]);
  });
});
