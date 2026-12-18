import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { clienteDeFixture, como, exigir, ORG, PERFIL_FISCAL, PERSONAS, type Cliente } from "./apoio";

/**
 * Teto de permissões por tipo (0031).
 *
 * O furo: policy de escrita da estrutura comercial e de Acessos confere
 * `app.tem_permissao`, não o tipo. Antes da 0031, "contratos:editar" marcado
 * num perfil de contratante deixava o cliente cadastrar contrato. Agora:
 *
 * - permissão fora do teto não nasce em `perfil_permissoes` (nem pelo
 *   `service_role`, que pula a RLS mas não o trigger);
 * - perfil de um tipo não se liga a usuário de outro;
 * - `minhas_permissoes()` devolve só o que está no teto do tipo.
 *
 * Contraponto de cada recusa: a mesma escrita, dentro do teto, passa — senão
 * um trigger que recusa tudo passaria por "teto funcionando".
 */

/** Perfil interno de Suporte/Auditoria (seed). */
const PERFIL_SUPORTE = "e2167a38-534d-52c9-b71d-3e298d1afafe";

/** Dentro do teto do contratante e fora da matriz do fiscal (docs/02: pessoas só V). */
const DENTRO_DO_TETO = { modulo: "pessoas", acao: "exportar" } as const;

let admin: Cliente;
let concedeuDentroDoTeto = false;
let concedeuForaDoTeto = false;
let ligouPerfilInterno = false;

beforeAll(async () => {
  admin = clienteDeFixture();
  const jaTem = exigir(
    await admin
      .from("perfil_permissoes")
      .select("modulo")
      .eq("perfil_id", PERFIL_FISCAL)
      .eq("modulo", DENTRO_DO_TETO.modulo)
      .eq("acao", DENTRO_DO_TETO.acao),
    "permissões do fiscal",
  );
  if (jaTem.length > 0) {
    throw new Error(
      `O perfil de fiscal já tem ${DENTRO_DO_TETO.modulo}:${DENTRO_DO_TETO.acao} — sujeira de outro teste ou seed mudado. Este não sobrescreve.`,
    );
  }
});

afterAll(async () => {
  if (!admin) return;
  // Só o que este arquivo criou, pela chave completa da linha.
  if (concedeuDentroDoTeto) {
    await admin
      .from("perfil_permissoes")
      .delete()
      .eq("perfil_id", PERFIL_FISCAL)
      .eq("modulo", DENTRO_DO_TETO.modulo)
      .eq("acao", DENTRO_DO_TETO.acao);
  }
  if (concedeuForaDoTeto) {
    await admin.from("perfil_permissoes").delete().eq("perfil_id", PERFIL_FISCAL).eq("modulo", "contratos").eq("acao", "editar");
  }
  if (ligouPerfilInterno) {
    await admin.from("usuario_perfis").delete().eq("usuario_id", PERSONAS.fiscal.id).eq("perfil_id", PERFIL_SUPORTE);
  }
});

describe("teto por tipo", () => {
  it("contratante nunca tem administração, financeiro, conferência nem escrita de contrato; funcionário não tem nada", async () => {
    const teto = exigir(await admin.from("tetos_de_permissao").select("tipo, modulo, acao"), "teto");
    const doContratante = teto.filter((t) => t.tipo === "contratante").map((t) => `${t.modulo}:${t.acao}`);

    expect(doContratante.length).toBeGreaterThan(0);
    for (const proibida of ["administracao:ver", "financeiro:ver", "alimentacoes:criar", "contratos:editar", "pessoas:editar"]) {
      expect(doContratante, proibida).not.toContain(proibida);
    }
    expect(teto.filter((t) => t.tipo === "funcionario")).toEqual([]);
    // Interno: tudo (12 módulos × 5 ações; `importacao` desde a 0052).
    expect(teto.filter((t) => t.tipo === "interno")).toHaveLength(60);
  });

  it("contratos:editar no perfil de fiscal é recusado; pessoas:exportar, dentro do teto, passa", async () => {
    const fora = await admin
      .from("perfil_permissoes")
      .insert({ perfil_id: PERFIL_FISCAL, modulo: "contratos", acao: "editar" })
      .select("perfil_id");
    if (!fora.error) concedeuForaDoTeto = true;
    expect(fora.error?.code).toBe("23514");

    const dentro = await admin
      .from("perfil_permissoes")
      .insert({ perfil_id: PERFIL_FISCAL, ...DENTRO_DO_TETO })
      .select("perfil_id");
    if (!dentro.error) concedeuDentroDoTeto = true;
    expect(dentro.error).toBeNull();

    const fiscal = await como(PERSONAS.fiscal.email);
    const minhas = exigir(await fiscal.rpc("minhas_permissoes"), "permissões do fiscal").map((p) => `${p.modulo}:${p.acao}`);
    expect(minhas).toContain(`${DENTRO_DO_TETO.modulo}:${DENTRO_DO_TETO.acao}`);
    expect(minhas).not.toContain("contratos:editar");
  });

  it("perfil interno não se liga a contratante; o fiscal segue sem escrever contrato", async () => {
    const liga = await admin
      .from("usuario_perfis")
      .insert({ usuario_id: PERSONAS.fiscal.id, perfil_id: PERFIL_SUPORTE })
      .select("usuario_id");
    if (!liga.error) ligouPerfilInterno = true;
    expect(liga.error?.code).toBe("23514");

    const fiscal = await como(PERSONAS.fiscal.email);
    const tentativa = await fiscal
      .from("contratantes")
      .insert({ org_id: ORG, nome: "teto — não pode nascer" })
      .select("id");
    for (const criado of tentativa.data ?? []) await admin.from("contratantes").delete().eq("id", criado.id);
    expect(tentativa.data ?? []).toEqual([]);
    expect(tentativa.error).not.toBeNull();
  });

  it("minhas_permissoes: funcionário vazio; Admin geral com a matriz cheia", async () => {
    const maria = await como(PERSONAS.maria.email);
    expect(exigir(await maria.rpc("minhas_permissoes"), "permissões da Maria")).toEqual([]);

    const adminGeral = await como(PERSONAS.adminGeral.email);
    const doAdmin = exigir(await adminGeral.rpc("minhas_permissoes"), "permissões do admin").map((p) => `${p.modulo}:${p.acao}`);
    expect(doAdmin).toContain("administracao:editar");
    expect(doAdmin).toContain("contratos:editar");
  });
});
