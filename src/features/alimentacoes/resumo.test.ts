import { describe, expect, it } from "vitest";

import {
  balanco,
  competencias,
  doMes,
  mesMaisRecente,
  rotuloDoMes,
  total,
  totaisPorMes,
  totaisPorRubrica,
  type LancamentoDoEscopo,
} from "./resumo";

function lancamento(parcial: Partial<LancamentoDoEscopo>): LancamentoDoEscopo {
  return {
    lancamento_id: crypto.randomUUID(),
    contrato_id: "c",
    contrato_numero: "SA",
    unidade_id: "u",
    unidade_nome: "Estância Aurora",
    rubrica: "Combustível",
    rubrica_chave: "combustivel",
    descricao: "gasolina",
    valor: 10,
    competencia: "2026-11-01",
    lancado_em: "2026-11-20T12:00:00Z",
    custo_de: "propriedade",
    responsavel: null,
    natureza: "despesa",
    subconta: null,
    ...parcial,
  };
}

const LISTA = [
  lancamento({ rubrica: "Combustível", valor: 0.1 }),
  lancamento({ rubrica: "Combustível", valor: 0.2 }),
  lancamento({ rubrica: "Venda de gado", rubrica_chave: "venda_gado", natureza: "receita", valor: 5000 }),
  lancamento({ rubrica: "Insumos e materiais", valor: 320.5, competencia: "2026-10-01" }),
];

describe("resumo dos lançamentos do Conecta", () => {
  it("soma por rubrica em centavos, da maior para a menor", () => {
    expect(totaisPorRubrica(LISTA)).toEqual([
      { rubrica: "Venda de gado", total: 5000, lancamentos: 1 },
      { rubrica: "Insumos e materiais", total: 320.5, lancamentos: 1 },
      { rubrica: "Combustível", total: 0.3, lancamentos: 2 },
    ]);
  });

  it("soma por mês, do mais recente para o mais antigo", () => {
    expect(totaisPorMes(LISTA)).toEqual([
      { competencia: "2026-11-01", total: 5000.3 },
      { competencia: "2026-10-01", total: 320.5 },
    ]);
    expect(competencias(LISTA)).toEqual(["2026-11-01", "2026-10-01"]);
  });

  it("recorta o mês; sem mês, devolve tudo", () => {
    expect(doMes(LISTA, "2026-10-01")).toHaveLength(1);
    expect(doMes(LISTA, null)).toHaveLength(4);
    expect(total(doMes(LISTA, "2026-11-01"))).toBe(5000.3);
    expect(total([])).toBe(0);
  });

  it("entrada e saída não se somam: o resultado é a diferença, e a natureza vem da rubrica", () => {
    expect(balanco(doMes(LISTA, "2026-11-01"))).toEqual({ entradas: 5000, saidas: 0.3, resultado: 4999.7 });
    expect(balanco(doMes(LISTA, "2026-10-01"))).toEqual({ entradas: 0, saidas: 320.5, resultado: -320.5 });
  });

  it("escreve o mês por extenso", () => {
    expect(rotuloDoMes("2026-11-01")).toBe("novembro de 2026");
  });
});

describe("mês padrão", () => {
  it("é o mais recente COM lançamento — planilha que vai até novembro não abre em dezembro zerada", () => {
    const ls = [
      lancamento({ competencia: "2026-01-01" }),
      lancamento({ competencia: "2026-11-01" }),
      lancamento({ competencia: "2026-06-01" }),
    ];
    expect(mesMaisRecente(ls)).toBe("2026-11-01");
  });

  it("sem lançamento, nenhum mês", () => {
    expect(mesMaisRecente([])).toBeUndefined();
  });
});
