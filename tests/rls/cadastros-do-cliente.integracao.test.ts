import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { clienteDeFixture, como, exigir, ORG, PERSONAS, type Cliente } from "./apoio";

/**
 * Cadastros do cliente no Conecta (roadmap Bica, 0039 em diante): fornecedor,
 * conta bancária e o plano de contas do cliente. São do CLIENTE (contratante),
 * não da organização, e só a equipe interna com `alimentacoes` os lê.
 *
 * Cada "não lê" tem o contraponto do Admin geral lendo o MESMO registro.
 * `service_role` só no fixture; apaga pelo id o que criou, mesmo se falhar.
 */

const SANTO_ANGELO = "f308779d-7b6d-471a-90d3-c5e8ff5ec51d"; // contrato provisório do seed

let fixture: Cliente;
let admin: Cliente;
let rh: Cliente;
let fiscal: Cliente;
let maria: Cliente;
let contratante: string;

const fornecedores: string[] = [];
const contas: string[] = [];
const saldos: string[] = [];
const rubricas: string[] = [];

beforeAll(async () => {
  fixture = clienteDeFixture();
  const [contrato] = exigir(
    await fixture.from("contratos").select("contratante_id").eq("id", SANTO_ANGELO),
    "contrato do seed",
  );
  if (!contrato) throw new Error("fixture: o seed não trouxe o contrato provisório de Santo Ângelo");
  contratante = contrato.contratante_id;

  const [f] = exigir(
    await fixture
      .from("fornecedores")
      .insert({ org_id: ORG, contratante_id: contratante, nome: `Cooperativa de teste ${crypto.randomUUID()}` })
      .select("id"),
    "fornecedor",
  );
  fornecedores.push(f.id);

  const [c] = exigir(
    await fixture
      .from("contas_bancarias")
      .insert({ org_id: ORG, contratante_id: contratante, nome: `Banco de teste ${crypto.randomUUID()}` })
      .select("id"),
    "conta bancária",
  );
  contas.push(c.id);
  const [s] = exigir(
    await fixture
      .from("saldos_de_abertura")
      .insert({ org_id: ORG, conta_bancaria_id: c.id, competencia: "2026-01-01", saldo: -1500.5 })
      .select("id"),
    "saldo de abertura",
  );
  saldos.push(s.id);

  [admin, rh, fiscal, maria] = await Promise.all([
    como(PERSONAS.adminGeral.email),
    como(PERSONAS.rhDp.email),
    como(PERSONAS.fiscal.email),
    como(PERSONAS.maria.email),
  ]);
});

afterAll(async () => {
  if (!fixture) return;
  // Filhas antes da pai (FK).
  for (const id of [...rubricas].reverse()) await fixture.from("rubricas").delete().eq("id", id);
  if (saldos.length) await fixture.from("saldos_de_abertura").delete().in("id", saldos);
  if (contas.length) await fixture.from("contas_bancarias").delete().in("id", contas);
  if (fornecedores.length) await fixture.from("fornecedores").delete().in("id", fornecedores);
});

async function fornecedoresVisiveis(quem: Cliente): Promise<string[]> {
  const { data, error } = await quem.from("fornecedores").select("id").in("id", fornecedores);
  expect(error).toBeNull();
  return (data ?? []).map((l) => l.id);
}

describe("fornecedor", () => {
  it("Admin geral lê o fornecedor do cliente — o contraponto dos casos abaixo", async () => {
    expect(await fornecedoresVisiveis(admin)).toEqual([fornecedores[0]]);
  });

  it.each([
    ["RH/DP (interno sem o módulo)", () => rh],
    ["fiscal (contratante)", () => fiscal],
    ["Maria (funcionária)", () => maria],
  ])("%s não lê o fornecedor", async (_, quem) => {
    expect(await fornecedoresVisiveis(quem())).toEqual([]);
  });

  it("Admin geral cadastra; o mesmo nome com outra caixa é recusado", async () => {
    const nome = `Agropecuária de teste ${crypto.randomUUID()}`;
    const { data, error } = await admin
      .from("fornecedores")
      .insert({ org_id: ORG, contratante_id: contratante, nome, documento: "12345678000199" })
      .select("id");
    expect(error).toBeNull();
    fornecedores.push(...(data ?? []).map((l) => l.id));

    const repetido = await admin
      .from("fornecedores")
      .insert({ org_id: ORG, contratante_id: contratante, nome: nome.toUpperCase() })
      .select("id");
    if (repetido.data?.length) fornecedores.push(...repetido.data.map((l) => l.id));
    expect(repetido.error?.code).toBe("23505");
  });

  it("documento só com 11 ou 14 dígitos", async () => {
    const { data, error } = await admin
      .from("fornecedores")
      .insert({ org_id: ORG, contratante_id: contratante, nome: `Doc ruim ${crypto.randomUUID()}`, documento: "12.345" })
      .select("id");
    if (data?.length) fornecedores.push(...data.map((l) => l.id));
    expect(error?.code).toBe("23514");
  });

  it("RH/DP não cadastra", async () => {
    const { data, error } = await rh
      .from("fornecedores")
      .insert({ org_id: ORG, contratante_id: contratante, nome: `Sem módulo ${crypto.randomUUID()}` })
      .select("id");
    if (data?.length) fornecedores.push(...data.map((l) => l.id));
    expect(error).not.toBeNull();
  });
});

describe("conta bancária e saldo de abertura", () => {
  async function visiveis(quem: Cliente) {
    const [c, s] = await Promise.all([
      quem.from("contas_bancarias").select("id").in("id", contas),
      quem.from("saldos_de_abertura").select("id, saldo").in("id", saldos),
    ]);
    expect(c.error).toBeNull();
    expect(s.error).toBeNull();
    return { contas: (c.data ?? []).map((l) => l.id), saldos: s.data ?? [] };
  }

  it("Admin geral lê a conta e o saldo, negativo inclusive — o contraponto", async () => {
    const v = await visiveis(admin);
    expect(v.contas).toEqual([contas[0]]);
    expect(v.saldos.map((l) => Number(l.saldo))).toEqual([-1500.5]);
  });

  it.each([
    ["RH/DP (interno sem o módulo)", () => rh],
    ["fiscal (contratante)", () => fiscal],
    ["Maria (funcionária)", () => maria],
  ])("%s não lê conta nem saldo", async (_, quem) => {
    expect(await visiveis(quem())).toEqual({ contas: [], saldos: [] });
  });

  it("um saldo por conta e mês, sempre no dia 1", async () => {
    const repetido = await admin
      .from("saldos_de_abertura")
      .insert({ org_id: ORG, conta_bancaria_id: contas[0], competencia: "2026-01-01", saldo: 1 })
      .select("id");
    if (repetido.data?.length) saldos.push(...repetido.data.map((l) => l.id));
    expect(repetido.error?.code).toBe("23505");

    const meio = await admin
      .from("saldos_de_abertura")
      .insert({ org_id: ORG, conta_bancaria_id: contas[0], competencia: "2026-02-15", saldo: 1 })
      .select("id");
    if (meio.data?.length) saldos.push(...meio.data.map((l) => l.id));
    expect(meio.error?.code).toBe("23514");
  });

  it("RH/DP não corrige o saldo — e ele continua igual", async () => {
    await rh.from("saldos_de_abertura").update({ saldo: 0 }).eq("id", saldos[0]);
    const [linha] = exigir(await fixture.from("saldos_de_abertura").select("saldo").eq("id", saldos[0]), "saldo");
    expect(Number(linha.saldo)).toBe(-1500.5);
  });
});

describe("plano de contas do cliente (dois níveis)", () => {
  const sufixo = crypto.randomUUID().slice(0, 8);
  let conta: string;

  async function nova(dados: { nome: string; pai_id?: string | null; natureza?: "receita" | "despesa" }) {
    const resultado = await fixture
      .from("rubricas")
      .insert({ org_id: ORG, contratante_id: contratante, chave: `teste_${sufixo}_${rubricas.length}`, ...dados })
      .select("id, natureza");
    if (resultado.data?.length) rubricas.push(...resultado.data.map((l) => l.id));
    return resultado;
  }

  beforeAll(async () => {
    const [c] = exigir(await nova({ nome: `Bovinos ${sufixo}`, natureza: "despesa" }), "conta do plano");
    conta = c.id;
  });

  it("a subconta herda a natureza da conta pai, mesmo pedindo outra", async () => {
    const [sub] = exigir(await nova({ nome: "Vacinas", pai_id: conta, natureza: "receita" }), "subconta");
    expect(sub.natureza).toBe("despesa");
  });

  it("dois níveis só: subconta de subconta é recusada", async () => {
    const subconta = rubricas[rubricas.length - 1];
    const { error } = await nova({ nome: "Neta", pai_id: subconta });
    expect(error?.code).toBe("22023");
  });

  it("a mesma chave pode existir em outro plano, não no mesmo", async () => {
    const chave = `teste_${sufixo}_repetida`;
    const primeira = await fixture
      .from("rubricas")
      .insert({ org_id: ORG, contratante_id: contratante, chave, nome: "Repetida" })
      .select("id");
    if (primeira.data?.length) rubricas.push(...primeira.data.map((l) => l.id));
    expect(primeira.error).toBeNull();
    const segunda = await fixture
      .from("rubricas")
      .insert({ org_id: ORG, contratante_id: contratante, chave, nome: "Repetida de novo" })
      .select("id");
    if (segunda.data?.length) rubricas.push(...segunda.data.map((l) => l.id));
    expect(segunda.error?.code).toBe("23505");
  });

  it("Admin geral lê o plano do cliente; RH/DP e o contratante não", async () => {
    const ler = async (quem: Cliente) => {
      const { data, error } = await quem.from("rubricas").select("id").eq("id", conta);
      expect(error).toBeNull();
      return (data ?? []).map((l) => l.id);
    };
    expect(await ler(admin)).toEqual([conta]);
    expect(await ler(rh)).toEqual([]);
    expect(await ler(fiscal)).toEqual([]);
  });
});
