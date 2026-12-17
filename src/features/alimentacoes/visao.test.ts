import { describe, expect, it } from "vitest";

import type { LancamentoDoEscopo } from "./resumo";
import { anosComLancamento, linhaDoAno, mesDaBusca } from "./visao";

function lancamento(parcial: Partial<LancamentoDoEscopo>): LancamentoDoEscopo {
  return {
    lancamento_id: crypto.randomUUID(),
    contrato_id: "c",
    contrato_numero: "FAZ",
    unidade_id: "u1",
    unidade_nome: "Sede",
    rubrica: "Suplementação",
    rubrica_chave: "suplementacao",
    descricao: "ração",
    valor: 10,
    competencia: "2026-11-01",
    lancado_em: "2026-12-01T12:00:00Z",
    custo_de: "propriedade",
    responsavel: null,
    natureza: "despesa",
    subconta: "Ração",
    ...parcial,
  };
}

describe("linhaDoAno", () => {
  const lista = [
    lancamento({ competencia: "2026-03-01", natureza: "receita", rubrica: "Bovinos", valor: 1000 }),
    lancamento({ competencia: "2026-03-01", valor: 100 }),
    lancamento({ competencia: "2026-11-01", valor: 0.1 }),
    lancamento({ competencia: "2026-11-01", valor: 0.2 }),
    lancamento({ competencia: "2025-12-01", valor: 999 }),
  ];
  const linha = linhaDoAno(lista, 2026);

  it("doze meses de janeiro a dezembro, inclusive os vazios", () => {
    expect(linha.meses.map((m) => m.competencia)).toEqual(
      Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}-01`),
    );
    expect(linha.meses[0]).toEqual({ competencia: "2026-01-01", lancamentos: 0, entradas: 0, saidas: 0, resultado: 0 });
  });

  it("cada mês com entrada, saída e resultado, sem somar as duas", () => {
    expect(linha.meses[2]).toMatchObject({ lancamentos: 2, entradas: 1000, saidas: 100, resultado: 900 });
    expect(linha.meses[10]).toMatchObject({ saidas: 0.3, resultado: -0.3 });
  });

  it("o acumulado é só do ano pedido", () => {
    expect(linha.ano).toEqual({ lancamentos: 4, entradas: 1000, saidas: 100.3, resultado: 899.7 });
  });

  it("anos com lançamento, do mais recente", () => {
    expect(anosComLancamento(lista)).toEqual([2026, 2025]);
  });
});

describe("mesDaBusca", () => {
  it("aceita só competência", () => {
    expect(mesDaBusca("2026-11-01")).toBe("2026-11-01");
    expect(mesDaBusca("2026-13-01")).toBeUndefined();
    expect(mesDaBusca("2026-11-15")).toBeUndefined();
    expect(mesDaBusca("x")).toBeUndefined();
    expect(mesDaBusca(undefined)).toBeUndefined();
  });
});
