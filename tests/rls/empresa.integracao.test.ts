import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { CAMPOS_DO_LANCAMENTO } from "@/features/alimentacoes/resumo";
import { CAMPOS_DO_QUADRO } from "@/features/contratante/quadro";
import { CAMPOS_DO_PEDIDO } from "@/features/empresa/pedidos";

import { clienteDeFixture, como, CONTRATOS, exigir, ORG, PERSONAS, SENHA, type Cliente } from "./apoio";

/**
 * Área da empresa (0032, 0033).
 *
 * A empresa que opera o contrato (Marcon, ou a 3e em Santo Ângelo) vê o
 * quadro, a situação dos pedidos e os lançamentos conferidos do Conecta dos
 * contratos do escopo — e só por função de lista explícita. Prova, sempre
 * com contraponto no mesmo registro:
 *
 * - as funções devolvem exatamente as colunas de docs/02 ("Empresa");
 * - pessoa de contrato fora do escopo não aparece (a Maria, no 042);
 * - tabela nenhuma é lida direto: `pessoas`, `alocacoes`, `solicitacoes`,
 *   `lancamentos_conecta`, `alimentacoes`, `documentos` dão 0 linhas — e o
 *   Admin geral lê as mesmas linhas;
 * - o texto do pedido (título e descrição) não sai em resposta nenhuma;
 * - contratante e interno não usam as funções da empresa.
 *
 * O usuário da empresa é do próprio teste (não do seed): roda igual contra
 * o banco local resetado e contra a nuvem, onde o seed não é reaplicado.
 * `service_role` só no fixture; a limpeza apaga pelo id o que criou.
 */

const SANTO_ANGELO = "f308779d-7b6d-471a-90d3-c5e8ff5ec51d";
const ESTANCIA_AURORA = "6a6179a4-eebb-4b28-b637-af0964dca4ad";
const COMBUSTIVEL = "7de25b52-578c-4a62-b98d-8069136cfc1d";

const EMAIL_EMPRESA = `teste-rls-empresa-${crypto.randomUUID().slice(0, 8)}@conecta.portal3e`;
const TEXTO_DO_PEDIDO = "CID-TESTE-EMPRESA atestado sigiloso";

function cpfValido(base: string): string {
  const dv = (s: string) => {
    const soma = [...s].reduce((t, d, i) => t + Number(d) * (s.length + 1 - i), 0);
    const r = (soma * 10) % 11;
    return String(r === 10 ? 0 : r);
  };
  const d1 = dv(base);
  return base + d1 + dv(base + d1);
}
// Fora da faixa do seed (01000791998–01023757044) e das outras suítes (0951–0953).
const CPF = cpfValido("095400001");

let fixture: Cliente;
let empresa: Cliente;
let admin: Cliente;
let fiscal: Cliente;

let usuarioEmpresa: string | undefined;
let pessoa: string | undefined;
let alocacao: string | undefined;
let pedido: string | undefined;
let alimentacao: string | undefined;
// 0043: uma transferência entre contas no mesmo contrato — não entra nos painéis.
let alimentacaoTransferencia: string | undefined;
let contaOrigem: string | undefined;
let contaDestino: string | undefined;

beforeAll(async () => {
  fixture = clienteDeFixture();

  const colisao = exigir(await fixture.from("pessoas").select("id").eq("cpf", CPF), "colisão de CPF");
  if (colisao.length > 0) {
    throw new Error(`CPF de teste ${CPF} já existe — sobra de execução que morreu. Apague à mão; este teste não sobrescreve.`);
  }
  const [perfil] = exigir(
    await fixture.from("perfis").select("id").eq("org_id", ORG).eq("chave", "gestor_empresa"),
    "perfil gestor_empresa",
  );
  if (!perfil) throw new Error("fixture: perfil gestor_empresa ausente — migração 0033 não aplicada no alvo.");

  // --- Usuário da empresa, escopo em Santo Ângelo
  const { data: criado, error } = await fixture.auth.admin.createUser({
    email: EMAIL_EMPRESA,
    password: SENHA,
    email_confirm: true,
  });
  if (error || !criado.user) throw new Error(`fixture (auth da empresa): ${error?.message}`);
  usuarioEmpresa = criado.user.id;
  exigir(
    await fixture
      .from("usuarios")
      .insert({ id: usuarioEmpresa, org_id: ORG, tipo: "empresa", nome: "Teste RLS empresa", email_login: EMAIL_EMPRESA, precisa_trocar_senha: false })
      .select("id"),
    "usuário da empresa",
  );
  exigir(await fixture.from("usuario_perfis").insert({ usuario_id: usuarioEmpresa, perfil_id: perfil.id }).select("usuario_id"), "perfil");
  exigir(await fixture.from("usuario_escopos").insert({ usuario_id: usuarioEmpresa, contrato_id: SANTO_ANGELO }).select("id"), "escopo");

  // --- Funcionário alocado na Estância Aurora, com um pedido pessoal
  pessoa = exigir(
    await fixture.from("pessoas").insert({ org_id: ORG, nome: "Teste Empresa Peão", cpf: CPF }).select("id").single(),
    "pessoa",
  ).id;
  alocacao = exigir(
    await fixture
      .from("alocacoes")
      .insert({ org_id: ORG, pessoa_id: pessoa, contrato_id: SANTO_ANGELO, unidade_id: ESTANCIA_AURORA, funcao: "Peão de campo", data_inicio: "2026-11-01" })
      .select("id")
      .single(),
    "alocação",
  ).id;
  pedido = exigir(
    await fixture
      .from("solicitacoes")
      .insert({ org_id: ORG, tipo: "afastamento", titulo: TEXTO_DO_PEDIDO, descricao: TEXTO_DO_PEDIDO, pessoa_id: pessoa, aberta_por: PERSONAS.adminGeral.id })
      .select("id")
      .single(),
    "pedido",
  ).id;

  // --- Um lançamento conferido, pelo caminho de verdade (0030)
  alimentacao = crypto.randomUUID();
  exigir(
    await fixture
      .from("alimentacoes")
      .insert({
        id: alimentacao,
        org_id: ORG,
        contrato_id: SANTO_ANGELO,
        tipo: "audio",
        arquivo_path: `teste-rls-empresa/${alimentacao}.ogg`,
        arquivo_mime: "audio/ogg",
        arquivo_bytes: 1234,
        arquivo_hash: "0".repeat(64),
        enviada_por: PERSONAS.adminGeral.id,
        transcricao: "TRANSCRICAO-TESTE-EMPRESA",
        transcricao_origem: "manual",
      })
      .select("id"),
    "alimentação",
  );

  [empresa, admin, fiscal] = await Promise.all([
    como(EMAIL_EMPRESA),
    como(PERSONAS.adminGeral.email),
    como(PERSONAS.fiscal.email),
  ]);
  const conferida = await admin.rpc("conferir_alimentacao", {
    p_alimentacao: alimentacao,
    p_rubrica: COMBUSTIVEL,
    p_unidade: ESTANCIA_AURORA,
    p_descricao: "Gasolina da caminhonete (teste empresa)",
    p_valor: 320,
    p_competencia: "2026-11-01",
    // Custo da EMPRESA (0037): a empresa vê; o produtor, não (produtor.integracao).
    p_custo_de: "empresa",
    p_responsavel: "Técnico de campo (teste)",
  });
  if (conferida.error) throw new Error(`fixture (conferir): ${conferida.error.message}`);

  // --- Uma transferência (0043), direto pelo fixture: a conferência de
  // transferência pela tela é outra prova (alimentacoes.integracao).
  const [{ contratante_id }] = exigir(
    await fixture.from("contratos").select("contratante_id").eq("id", SANTO_ANGELO),
    "contratante de Santo Ângelo",
  );
  [contaOrigem, contaDestino] = exigir(
    await fixture
      .from("contas_bancarias")
      .insert([
        { org_id: ORG, contratante_id, nome: `Banco teste empresa ${crypto.randomUUID()}` },
        { org_id: ORG, contratante_id, nome: `Aplicação teste empresa ${crypto.randomUUID()}` },
      ])
      .select("id"),
    "contas bancárias",
  ).map((c) => c.id);
  alimentacaoTransferencia = crypto.randomUUID();
  exigir(
    await fixture
      .from("alimentacoes")
      .insert({
        id: alimentacaoTransferencia,
        org_id: ORG,
        contrato_id: SANTO_ANGELO,
        tipo: "audio",
        arquivo_path: `teste-rls-empresa/${alimentacaoTransferencia}.ogg`,
        arquivo_mime: "audio/ogg",
        arquivo_bytes: 1234,
        arquivo_hash: "0".repeat(64),
        enviada_por: PERSONAS.adminGeral.id,
        status: "conferida",
        decidida_por: PERSONAS.adminGeral.id,
        decidida_em: new Date().toISOString(),
      })
      .select("id"),
    "alimentação da transferência",
  );
  exigir(
    await fixture
      .from("lancamentos_conecta")
      .insert({
        org_id: ORG,
        contrato_id: SANTO_ANGELO,
        unidade_id: ESTANCIA_AURORA,
        alimentacao_id: alimentacaoTransferencia,
        tipo: "transferencia",
        rubrica_id: null,
        conta_bancaria_id: contaOrigem,
        conta_destino_id: contaDestino,
        descricao: "TRANSFERENCIA-TESTE-EMPRESA aplicação",
        valor: 50000,
        competencia: "2026-11-01",
        criado_por: PERSONAS.adminGeral.id,
      })
      .select("id"),
    "transferência",
  );
}, 60_000);

afterAll(async () => {
  if (!fixture) return;
  if (alimentacaoTransferencia) {
    await fixture.from("lancamentos_conecta").delete().eq("alimentacao_id", alimentacaoTransferencia);
    await fixture.from("alimentacoes").delete().eq("id", alimentacaoTransferencia);
  }
  for (const conta of [contaOrigem, contaDestino]) {
    if (conta) await fixture.from("contas_bancarias").delete().eq("id", conta);
  }
  if (alimentacao) {
    await fixture.from("lancamentos_conecta").delete().eq("alimentacao_id", alimentacao);
    await fixture.from("alimentacoes").delete().eq("id", alimentacao);
  }
  if (pedido) {
    await fixture.from("notificacoes").delete().eq("referencia_id", pedido);
    await fixture.from("solicitacao_eventos").delete().eq("solicitacao_id", pedido);
    await fixture.from("solicitacoes").delete().eq("id", pedido);
  }
  if (alocacao) await fixture.from("alocacoes").delete().eq("id", alocacao);
  if (pessoa) await fixture.from("pessoas").delete().eq("id", pessoa);
  if (usuarioEmpresa) {
    await fixture.from("usuarios").delete().eq("id", usuarioEmpresa);
    await fixture.auth.admin.deleteUser(usuarioEmpresa);
  }
});

describe("funções da empresa: colunas de docs/02, e só do escopo", () => {
  it("quadro: a pessoa da Estância Aurora, com CPF nos 3 últimos; a Maria (042) não", async () => {
    const { data, error } = await empresa.rpc("quadro_da_empresa");
    expect(error).toBeNull();
    const linha = data!.find((l) => l.pessoa_id === pessoa);
    expect(linha).toBeDefined();
    expect(Object.keys(linha!).sort()).toEqual([...CAMPOS_DO_QUADRO].sort());
    expect(linha!.cpf_final).toBe(CPF.slice(-3));
    expect(data!.map((l) => l.pessoa_id)).not.toContain(PERSONAS.maria.pessoaId);
    expect(data!.every((l) => l.contrato_id === SANTO_ANGELO)).toBe(true);
  });

  it("pedidos: situação sem o texto; o Admin geral lê o texto do mesmo pedido", async () => {
    const { data, error } = await empresa.rpc("pedidos_da_empresa");
    expect(error).toBeNull();
    const linha = data!.find((l) => l.solicitacao_id === pedido);
    expect(linha).toBeDefined();
    expect(Object.keys(linha!).sort()).toEqual([...CAMPOS_DO_PEDIDO].sort());
    expect(JSON.stringify(data)).not.toContain(TEXTO_DO_PEDIDO);

    const doAdmin = exigir(await admin.from("solicitacoes").select("titulo").eq("id", pedido!), "pedido pelo admin");
    expect(doAdmin).toEqual([{ titulo: TEXTO_DO_PEDIDO }]);
  });

  it("lançamentos: o conferido da Estância Aurora, com o custo da empresa e quem teve, sem transcrição", async () => {
    const { data, error } = await empresa.rpc("lancamentos_conecta_do_escopo");
    expect(error).toBeNull();
    const linha = data!.find((l) => l.unidade_id === ESTANCIA_AURORA && l.descricao.includes("teste empresa"));
    expect(linha).toBeDefined();
    expect(Object.keys(linha!).sort()).toEqual([...CAMPOS_DO_LANCAMENTO].sort());
    expect(Number(linha!.valor)).toBe(320);
    expect(linha!.custo_de).toBe("empresa");
    expect(linha!.responsavel).toBe("Técnico de campo (teste)");
    expect(linha!.rubrica_chave).toBe("combustivel");
    // 0038: a natureza vem da rubrica — combustível é saída.
    expect(linha!.natureza).toBe("despesa");
    expect(JSON.stringify(data)).not.toContain("TRANSCRICAO-TESTE-EMPRESA");
  });

  it("lançamentos: a transferência entre contas não vem — e o Admin geral lê a mesma linha", async () => {
    const { data, error } = await empresa.rpc("lancamentos_conecta_do_escopo");
    expect(error).toBeNull();
    expect(JSON.stringify(data)).not.toContain("TRANSFERENCIA-TESTE-EMPRESA");
    const doAdmin = exigir(
      await admin.from("lancamentos_conecta").select("tipo").eq("alimentacao_id", alimentacaoTransferencia!),
      "transferência pelo admin",
    );
    expect(doAdmin).toEqual([{ tipo: "transferencia" }]);
  });

  it("contratante e interno não usam as funções da empresa", async () => {
    for (const fn of ["quadro_da_empresa", "pedidos_da_empresa"] as const) {
      expect((await fiscal.rpc(fn)).data, `fiscal · ${fn}`).toEqual([]);
      expect((await admin.rpc(fn)).data, `admin · ${fn}`).toEqual([]);
    }
    // O fiscal não tem alimentacoes:ver; o Admin geral é interno.
    expect((await fiscal.rpc("lancamentos_conecta_do_escopo")).data).toEqual([]);
    expect((await admin.rpc("lancamentos_conecta_do_escopo")).data).toEqual([]);
  });
});

describe("tabela nenhuma é lida direto pela empresa", () => {
  it.each([
    ["pessoas", () => empresa.from("pessoas").select("id").eq("id", pessoa!), () => admin.from("pessoas").select("id").eq("id", pessoa!)],
    ["alocacoes", () => empresa.from("alocacoes").select("id").eq("id", alocacao!), () => admin.from("alocacoes").select("id").eq("id", alocacao!)],
    ["solicitacoes", () => empresa.from("solicitacoes").select("id").eq("id", pedido!), () => admin.from("solicitacoes").select("id").eq("id", pedido!)],
    ["alimentacoes", () => empresa.from("alimentacoes").select("id").eq("id", alimentacao!), () => admin.from("alimentacoes").select("id").eq("id", alimentacao!)],
    [
      "lancamentos_conecta",
      () => empresa.from("lancamentos_conecta").select("id").eq("alimentacao_id", alimentacao!),
      () => admin.from("lancamentos_conecta").select("id").eq("alimentacao_id", alimentacao!),
    ],
  ])("%s: 0 linhas para a empresa; o Admin geral lê a mesma", async (_, daEmpresa, doAdmin) => {
    const e = await daEmpresa();
    expect(e.error).toBeNull();
    expect(e.data).toEqual([]);
    expect((await doAdmin()).data).toHaveLength(1);
  });

  it("documentos, ciências e auditoria: nada", async () => {
    for (const tabela of ["documentos", "ciencias", "auditoria"] as const) {
      expect((await empresa.from(tabela).select("id").limit(1)).data, tabela).toEqual([]);
    }
  });

  it("estrutura comercial: só Santo Ângelo; o Admin geral vê mais", async () => {
    const contratos = exigir(await empresa.from("contratos").select("id"), "contratos da empresa").map((c) => c.id);
    expect(contratos).toEqual([SANTO_ANGELO]);
    const doAdmin = exigir(await admin.from("contratos").select("id"), "contratos do admin").map((c) => c.id);
    expect(doAdmin).toContain(CONTRATOS.c042);
  });

  it("não escreve: contratante novo é recusado", async () => {
    const { data, error } = await empresa.from("contratantes").insert({ org_id: ORG, nome: "empresa não cria" }).select("id");
    for (const criado of data ?? []) await fixture.from("contratantes").delete().eq("id", criado.id);
    expect(error).not.toBeNull();
  });
});
