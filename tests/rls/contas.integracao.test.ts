import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { CAMPOS_DAS_CONTAS } from "@/features/alimentacoes/visao";

import { clienteDeFixture, como, CONTRATOS, exigir, ORG, PERSONAS, SENHA, type Cliente } from "./apoio";

/**
 * Saldo das contas do cliente (0047): `contas_do_contrato()`.
 *
 * A empresa vê, por conta bancária do cliente e mês, o saldo de abertura e o
 * movimento do contrato — só por esta função, nunca pelas tabelas
 * (invariante 10). O contratante não recebe (decisão de 2026-12-17). Prova,
 * com contraponto no mesmo registro:
 *
 * - exatamente as colunas de `CAMPOS_DAS_CONTAS`, com os valores certos
 *   (entrada e saída pela natureza da rubrica, transferência dos dois lados);
 * - contrato fora do escopo da empresa: nada — o Admin geral lê o mesmo;
 * - contratante: nada;
 * - `contas_bancarias` e `saldos_de_abertura` direto: 0 linhas para a
 *   empresa, 1 para o Admin geral.
 *
 * Usuário da empresa e contas são do próprio teste; a limpeza apaga pelo id.
 */

const SANTO_ANGELO = "f308779d-7b6d-471a-90d3-c5e8ff5ec51d";
const ESTANCIA_AURORA = "6a6179a4-eebb-4b28-b637-af0964dca4ad";
const COMBUSTIVEL = "7de25b52-578c-4a62-b98d-8069136cfc1d";
const VENDA_DE_GADO = "2bfe605b-48f3-4780-b57d-e7b878a017b9";
const MES = "2026-11-01";

const EMAIL_EMPRESA = `teste-rls-contas-${crypto.randomUUID().slice(0, 8)}@conecta.portal3e`;
const MARCA = crypto.randomUUID().slice(0, 8);

let fixture: Cliente;
let empresa: Cliente;
let admin: Cliente;
let fiscal: Cliente;

let usuarioEmpresa: string | undefined;
let banco: string | undefined;
let aplicacao: string | undefined;
let saldo: string | undefined;
let fornecedor: string | undefined;
const NOME_DO_FORNECEDOR = `Posto teste contas ${MARCA}`;
const lancamentos: string[] = [];

beforeAll(async () => {
  fixture = clienteDeFixture();
  const [perfil] = exigir(
    await fixture.from("perfis").select("id").eq("org_id", ORG).eq("chave", "gestor_empresa"),
    "perfil gestor_empresa",
  );
  if (!perfil) throw new Error("fixture: perfil gestor_empresa ausente — migração 0033 não aplicada no alvo.");

  const { data: criado, error } = await fixture.auth.admin.createUser({ email: EMAIL_EMPRESA, password: SENHA, email_confirm: true });
  if (error || !criado.user) throw new Error(`fixture (auth da empresa): ${error?.message}`);
  usuarioEmpresa = criado.user.id;
  exigir(
    await fixture
      .from("usuarios")
      .insert({ id: usuarioEmpresa, org_id: ORG, tipo: "empresa", nome: "Teste RLS contas", email_login: EMAIL_EMPRESA, precisa_trocar_senha: false })
      .select("id"),
    "usuário da empresa",
  );
  exigir(await fixture.from("usuario_perfis").insert({ usuario_id: usuarioEmpresa, perfil_id: perfil.id }).select("usuario_id"), "perfil");
  exigir(await fixture.from("usuario_escopos").insert({ usuario_id: usuarioEmpresa, contrato_id: SANTO_ANGELO }).select("id"), "escopo");

  const [{ contratante_id }] = exigir(
    await fixture.from("contratos").select("contratante_id").eq("id", SANTO_ANGELO),
    "contratante de Santo Ângelo",
  );
  [banco, aplicacao] = exigir(
    await fixture
      .from("contas_bancarias")
      .insert([
        { org_id: ORG, contratante_id, nome: `Banco teste contas ${MARCA}` },
        { org_id: ORG, contratante_id, nome: `Aplicação teste contas ${MARCA}` },
      ])
      .select("id, nome"),
    "contas bancárias",
  )
    .sort((a, b) => (a.nome.startsWith("Banco") ? -1 : b.nome.startsWith("Banco") ? 1 : 0))
    .map((c) => c.id);
  saldo = exigir(
    await fixture.from("saldos_de_abertura").insert({ org_id: ORG, conta_bancaria_id: banco, competencia: MES, saldo: 1000 }).select("id").single(),
    "saldo de abertura",
  ).id;

  fornecedor = exigir(
    await fixture.from("fornecedores").insert({ org_id: ORG, contratante_id, nome: NOME_DO_FORNECEDOR }).select("id").single(),
    "fornecedor",
  ).id;

  // Lançamentos importados (0045): não precisam de alimentação.
  const base = {
    org_id: ORG,
    contrato_id: SANTO_ANGELO,
    unidade_id: ESTANCIA_AURORA,
    competencia: MES,
    origem: "importacao",
    criado_por: PERSONAS.adminGeral.id,
    tipo: "movimento",
    conta_destino_id: null as string | null,
    fornecedor_id: null as string | null,
  };
  lancamentos.push(
    ...exigir(
      await fixture
        .from("lancamentos_conecta")
        .insert([
          { ...base, importacao_chave: `teste-contas-${MARCA}-1`, rubrica_id: COMBUSTIVEL, conta_bancaria_id: banco, fornecedor_id: fornecedor!, descricao: "diesel (teste contas)", valor: 320 },
          { ...base, importacao_chave: `teste-contas-${MARCA}-2`, rubrica_id: VENDA_DE_GADO, conta_bancaria_id: banco, descricao: "boi (teste contas)", valor: 500 },
          {
            ...base,
            importacao_chave: `teste-contas-${MARCA}-3`,
            tipo: "transferencia",
            rubrica_id: null,
            conta_bancaria_id: banco,
            conta_destino_id: aplicacao,
            descricao: "aplicação (teste contas)",
            valor: 200,
          },
        ])
        .select("id"),
      "lançamentos",
    ).map((l) => l.id),
  );

  [empresa, admin, fiscal] = await Promise.all([como(EMAIL_EMPRESA), como(PERSONAS.adminGeral.email), como(PERSONAS.fiscal.email)]);
}, 60_000);

afterAll(async () => {
  if (!fixture) return;
  for (const id of lancamentos) await fixture.from("lancamentos_conecta").delete().eq("id", id);
  if (saldo) await fixture.from("saldos_de_abertura").delete().eq("id", saldo);
  if (fornecedor) await fixture.from("fornecedores").delete().eq("id", fornecedor);
  for (const conta of [banco, aplicacao]) if (conta) await fixture.from("contas_bancarias").delete().eq("id", conta);
  if (usuarioEmpresa) {
    await fixture.from("usuarios").delete().eq("id", usuarioEmpresa);
    await fixture.auth.admin.deleteUser(usuarioEmpresa);
  }
});

describe("contas_do_contrato()", () => {
  it("a empresa recebe as colunas da lista, com entrada, saída e transferência certas", async () => {
    const { data, error } = await empresa.rpc("contas_do_contrato", { p_contrato: SANTO_ANGELO });
    expect(error).toBeNull();
    const doBanco = data!.find((l) => l.conta_id === banco && l.competencia === MES);
    const daAplicacao = data!.find((l) => l.conta_id === aplicacao && l.competencia === MES);
    expect(doBanco).toBeDefined();
    expect(Object.keys(doBanco!).sort()).toEqual([...CAMPOS_DAS_CONTAS].sort());
    expect({
      saldo: Number(doBanco!.saldo_abertura),
      entradas: Number(doBanco!.entradas),
      saidas: Number(doBanco!.saidas),
      saiu: Number(doBanco!.transferencias_saida),
      entrou: Number(doBanco!.transferencias_entrada),
    }).toEqual({ saldo: 1000, entradas: 500, saidas: 320, saiu: 200, entrou: 0 });
    // A aplicação não tem saldo informado: vem com a transferência e sem abertura.
    expect(daAplicacao).toMatchObject({ saldo_abertura: null });
    expect(Number(daAplicacao!.transferencias_entrada)).toBe(200);
  });

  it("contrato fora do escopo da empresa: nada — o Admin geral lê o contrato dela", async () => {
    expect((await empresa.rpc("contas_do_contrato", { p_contrato: CONTRATOS.c042 })).data).toEqual([]);
    const doAdmin = exigir(await admin.rpc("contas_do_contrato", { p_contrato: SANTO_ANGELO }), "contas pelo admin");
    expect(doAdmin.some((l) => l.conta_id === banco)).toBe(true);
  });

  it("contratante não recebe saldo de conta", async () => {
    expect((await fiscal.rpc("contas_do_contrato", { p_contrato: SANTO_ANGELO })).data).toEqual([]);
  });

  it.each([
    ["contas_bancarias", () => empresa.from("contas_bancarias").select("id").eq("id", banco!), () => admin.from("contas_bancarias").select("id").eq("id", banco!)],
    [
      "saldos_de_abertura",
      () => empresa.from("saldos_de_abertura").select("id").eq("id", saldo!),
      () => admin.from("saldos_de_abertura").select("id").eq("id", saldo!),
    ],
  ])("%s direto: 0 linhas para a empresa; o Admin geral lê a mesma", async (_, daEmpresa, doAdmin) => {
    const e = await daEmpresa();
    expect(e.error).toBeNull();
    expect(e.data).toEqual([]);
    expect((await doAdmin()).data).toHaveLength(1);
  });
});

describe("sugestoes_por_fornecedor() (0048)", () => {
  it("o interno recebe a rubrica mais usada pelo fornecedor, com a contagem", async () => {
    const doAdmin = exigir(await admin.rpc("sugestoes_por_fornecedor", { p_contrato: SANTO_ANGELO }), "sugestões pelo admin");
    expect(doAdmin.find((s) => s.fornecedor === NOME_DO_FORNECEDOR)).toEqual({
      fornecedor: NOME_DO_FORNECEDOR,
      rubrica_id: COMBUSTIVEL,
      vezes: 1,
      de: 1,
    });
  });

  it("quem não lê lançamento (empresa, contratante) não recebe nada — é a RLS de quem chama", async () => {
    expect((await empresa.rpc("sugestoes_por_fornecedor", { p_contrato: SANTO_ANGELO })).data).toEqual([]);
    expect((await fiscal.rpc("sugestoes_por_fornecedor", { p_contrato: SANTO_ANGELO })).data).toEqual([]);
  });
});

describe("pendencias_do_mes() (0049)", () => {
  it("o interno vê o lançamento sem fornecedor; o completo não aparece", async () => {
    const doAdmin = exigir(await admin.rpc("pendencias_do_mes", { p_contrato: SANTO_ANGELO, p_competencia: MES }), "pendências pelo admin");
    const [diesel, boi] = lancamentos;
    expect(doAdmin.filter((p) => p.id === boi).map((p) => p.tipo)).toEqual(["sem_fornecedor"]);
    expect(doAdmin.some((p) => p.id === diesel)).toBe(false);
    // A transferência não tem rubrica nem fornecedor: não é pendência.
    expect(doAdmin.some((p) => p.id === lancamentos[2])).toBe(false);
  });

  it("quem não lê lançamento (empresa, contratante) não recebe nada", async () => {
    expect((await empresa.rpc("pendencias_do_mes", { p_contrato: SANTO_ANGELO, p_competencia: MES })).data).toEqual([]);
    expect((await fiscal.rpc("pendencias_do_mes", { p_contrato: SANTO_ANGELO, p_competencia: MES })).data).toEqual([]);
  });
});

describe("corrigir_lancamento() (0049)", () => {
  let outraSaida: string;

  beforeAll(async () => {
    const [{ contratante_id, natureza }] = exigir(
      await fixture.from("rubricas").select("contratante_id, natureza").eq("id", COMBUSTIVEL),
      "rubrica combustível",
    );
    let irmas = fixture.from("rubricas").select("id").eq("org_id", ORG).eq("status", "ativo").eq("natureza", natureza).neq("id", COMBUSTIVEL);
    irmas = contratante_id ? irmas.eq("contratante_id", contratante_id) : irmas.is("contratante_id", null);
    const candidatas = exigir(await irmas, "rubricas da mesma natureza").map((r) => r.id);
    const comFilhas = new Set(
      exigir(await fixture.from("rubricas").select("pai_id").in("pai_id", candidatas).eq("status", "ativo"), "subcontas").map((r) => r.pai_id),
    );
    const folha = candidatas.find((id) => !comFilhas.has(id));
    if (!folha) throw new Error("fixture: o plano do seed não tem outra subconta de saída além de Combustível.");
    outraSaida = folha;
  });

  afterAll(async () => {
    // Devolve a classificação original do diesel (sem sessão: o trigger não barra).
    if (lancamentos[0]) await fixture.from("lancamentos_conecta").update({ rubrica_id: COMBUSTIVEL, fornecedor_id: fornecedor, conta_bancaria_id: banco }).eq("id", lancamentos[0]);
  });

  it("o interno troca a rubrica por outra da mesma natureza", async () => {
    const r = await admin.rpc("corrigir_lancamento", { p_lancamento: lancamentos[0], p_rubrica: outraSaida, p_fornecedor: fornecedor, p_conta_bancaria: banco });
    expect(r.error).toBeNull();
    const [lido] = exigir(await fixture.from("lancamentos_conecta").select("rubrica_id, valor").eq("id", lancamentos[0]), "lançamento corrigido");
    expect(lido).toMatchObject({ rubrica_id: outraSaida });
    expect(Number(lido.valor)).toBe(320);
  });

  it("saída não vira entrada", async () => {
    const r = await admin.rpc("corrigir_lancamento", { p_lancamento: lancamentos[0], p_rubrica: VENDA_DE_GADO, p_fornecedor: fornecedor, p_conta_bancaria: banco });
    expect(r.error?.code).toBe("22023");
  });

  it("valor não muda, nem por update direto de quem pode corrigir", async () => {
    const r = await admin.from("lancamentos_conecta").update({ valor: 1 }).eq("id", lancamentos[0]).select("id");
    expect(r.error?.code).toBe("22023");
    const [lido] = exigir(await fixture.from("lancamentos_conecta").select("valor").eq("id", lancamentos[0]), "valor");
    expect(Number(lido.valor)).toBe(320);
  });

  it("empresa e contratante não corrigem — o Admin geral corrige o mesmo (acima)", async () => {
    for (const quem of [empresa, fiscal]) {
      const r = await quem.rpc("corrigir_lancamento", { p_lancamento: lancamentos[0], p_rubrica: COMBUSTIVEL });
      expect(r.error?.code).toBe("P0002");
    }
    const [lido] = exigir(await fixture.from("lancamentos_conecta").select("rubrica_id").eq("id", lancamentos[0]), "rubrica");
    expect(lido.rubrica_id).toBe(outraSaida);
  });
});
