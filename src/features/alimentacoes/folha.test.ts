import { describe, expect, it } from "vitest";

import {
  custosDaEmpresaNoMes,
  daPropriedade,
  folhaDoMes,
  folhaPorMes,
  folhaPorPropriedade,
  percentualDaParte,
  temFolha,
} from "./folha";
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
    subconta: null,
    ...parcial,
  };
}

const LISTA = [
  lancamento({ valor: 6200 }),
  lancamento({ rubrica_chave: "folha_inss", valor: 1240 }),
  lancamento({ rubrica_chave: "folha_fgts", valor: 0.1 }),
  lancamento({ rubrica_chave: "folha_fgts", valor: 0.2 }),
  lancamento({ rubrica_chave: "folha_ferias", valor: 688, unidade_id: "sc", unidade_nome: "Santa Clara" }),
  lancamento({ rubrica_chave: "folha_13", valor: 517, unidade_id: "sc", unidade_nome: "Santa Clara" }),
  lancamento({ rubrica_chave: "combustivel", rubrica: "Combustível", valor: 760 }),
  lancamento({ valor: 5400, competencia: "2026-09-01" }),
  // Custo da empresa com rubrica de folha não é folha da propriedade.
  lancamento({ valor: 999, custo_de: "empresa", responsavel: "Técnico (teste)" }),
];

describe("folhaDoMes", () => {
  it("soma as cinco partes em centavos — férias e 13º separados — e deixa de fora o que não é folha", () => {
    expect(folhaDoMes(LISTA, "2026-11-01")).toEqual({
      competencia: "2026-11-01",
      partes: { folha_salarios: 6200, folha_inss: 1240, folha_fgts: 0.3, folha_ferias: 688, folha_13: 517 },
      total: 8645.3,
    });
  });
});

describe("percentualDaParte", () => {
  const folha = {
    partes: { folha_salarios: 19400, folha_inss: 3880, folha_fgts: 1552, folha_ferias: 0, folha_13: 19400 },
    total: 44232,
  };

  it("INSS e FGTS são alíquota sobre os salários, não fatia do total", () => {
    expect(percentualDaParte("folha_inss", folha)).toBe("20% dos salários");
    expect(percentualDaParte("folha_fgts", folha)).toBe("8% dos salários");
  });

  it("salários, férias e 13º são fatia da folha, e o rótulo diz isso", () => {
    expect(percentualDaParte("folha_salarios", folha)).toBe("43,9% da folha");
    expect(percentualDaParte("folha_13", folha)).toBe("43,9% da folha");
  });

  it("sem salário, não inventa alíquota", () => {
    expect(percentualDaParte("folha_inss", { partes: { ...folha.partes, folha_salarios: 0 }, total: 5000 })).toBeNull();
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

describe("temFolha", () => {
  it("acha a folha nas cinco rubricas fixas", () => {
    expect(temFolha(LISTA)).toBe(true);
  });

  it("plano próprio do cliente (Mão de obra › Salários): não acha — o cartão some, não mostra zero", () => {
    const doPlano = [
      lancamento({ rubrica: "Mão de obra", subconta: "Salários", rubrica_chave: "d_mao_de_obra.salarios", valor: 4200 }),
      lancamento({ rubrica: "Mão de obra", subconta: "Encargos Sociais", rubrica_chave: "d_mao_de_obra.encargos_sociais", valor: 900 }),
    ];
    expect(temFolha(doPlano)).toBe(false);
  });

  it("folha lançada como custo da empresa não conta como folha da propriedade", () => {
    expect(temFolha([lancamento({ rubrica_chave: "folha_salarios", custo_de: "empresa" })])).toBe(false);
  });
});
