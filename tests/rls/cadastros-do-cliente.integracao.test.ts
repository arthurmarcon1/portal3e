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

  [admin, rh, fiscal, maria] = await Promise.all([
    como(PERSONAS.adminGeral.email),
    como(PERSONAS.rhDp.email),
    como(PERSONAS.fiscal.email),
    como(PERSONAS.maria.email),
  ]);
});

afterAll(async () => {
  if (!fixture) return;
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
