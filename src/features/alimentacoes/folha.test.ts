import { describe, expect, it } from "vitest";

import { custosDaEmpresaNoMes, daPropriedade, folhaDoMes, folhaPorMes, folhaPorPropriedade } from "./folha";
import type { LancamentoDoEscopo } from "./resumo";

function lancamento(parcial: Partial<LancamentoDoEscopo>): LancamentoDoEscopo {
  return {
    lancamento_id: crypto.randomUUID(),
    contrato_id: "c",
    contrato_numero: "C",
    unidade_id: "bv",
    unidade_nome: "Boa Vista",
    rubrica: "Folha — salários",
    rubrica_chave: "folha_salarios",
    descricao: "folha",
    valor: 100,
    competencia: "2026-11-01",
    lancado_em: "2026-11-05T12:00:00Z",
    custo_de: "propriedade",
    responsavel: null,
    natureza: "despesa",
    ...parcial,
  };
}

const LISTA = [
  lancamento({ valor: 6200 }),
  lancamento({ rubrica_chave: "folha_inss", valor: 1240 }),
  lancamento({ rubrica_chave: "folha_fgts", valor: 0.1 }),
  lancamento({ rubrica_chave: "folha_fgts", valor: 0.2 }),
  lancamento({ rubrica_chave: "folha_ferias_13", valor: 1205, unidade_id: "sc", unidade_nome: "Santa Clara" }),
  lancamento({ rubrica_chave: "combustivel", rubrica: "Combustível", valor: 760 }),
  lancamento({ valor: 5400, competencia: "2026-09-01" }),
  // Custo da empresa com rubrica de folha não é folha da propriedade.
  lancamento({ valor: 999, custo_de: "empresa", responsavel: "Técnico (teste)" }),
];

describe("folhaDoMes", () => {
  it("soma as quatro partes em centavos e deixa de fora o que não é folha", () => {
    expect(folhaDoMes(LISTA, "2026-11-01")).toEqual({
      competencia: "2026-11-01",
      partes: { folha_salarios: 6200, folha_inss: 1240, folha_fgts: 0.3, folha_ferias_13: 1205 },
      total: 8645.3,
    });
  });
});

describe("folhaPorMes", () => {
  it("só os meses com folha, até o mês pedido", () => {
    const meses = folhaPorMes(LISTA, "2026-11-01", 3);
    expect(meses.map((m) => [m.competencia, m.total])).toEqual([
      ["2026-09-01", 5400],
      ["2026-11-01", 8645.3],
    ]);
    // Depois do mês pedido não entra; o mês pedido entra mesmo sem folha.
    expect(folhaPorMes(LISTA, "2026-10-01").map((m) => [m.competencia, m.total])).toEqual([
      ["2026-09-01", 5400],
      ["2026-10-01", 0],
    ]);
  });

  it("guarda os mais recentes quando passa do limite", () => {
    expect(folhaPorMes(LISTA, "2026-11-01", 1).map((m) => m.competencia)).toEqual(["2026-11-01"]);
  });
});

describe("folhaPorPropriedade", () => {
  it("uma linha por propriedade, da maior para a menor", () => {
    expect(folhaPorPropriedade(LISTA, "2026-11-01").map((p) => [p.unidade_nome, p.total])).toEqual([
      ["Boa Vista", 7440.3],
      ["Santa Clara", 1205],
    ]);
  });
});

describe("custo da empresa", () => {
  it("fica fora do movimento da propriedade e entra no cartão próprio, por quem teve", () => {
    expect(daPropriedade(LISTA)).toHaveLength(LISTA.length - 1);
    const custos = custosDaEmpresaNoMes(LISTA, "2026-11-01");
    expect(custos.total).toBe(999);
    expect(custos.porPessoa).toEqual([{ rotulo: "Técnico (teste)", total: 999, lancamentos: 1 }]);
    expect(custos.porPropriedade).toEqual([{ rotulo: "Boa Vista", total: 999, lancamentos: 1 }]);
  });

  it("sem quem teve, aparece como não informado", () => {
    const custos = custosDaEmpresaNoMes([lancamento({ custo_de: "empresa", valor: 50 })], "2026-11-01");
    expect(custos.porPessoa).toEqual([{ rotulo: "Não informado", total: 50, lancamentos: 1 }]);
  });
});
