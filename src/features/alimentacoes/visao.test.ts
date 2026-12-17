import { describe, expect, it } from "vitest";

import type { LancamentoDoEscopo } from "./resumo";
import {
  anosComLancamento,
  daSubconta,
  linhaDoAno,
  mesDaBusca,
  porConta,
  porSubconta,
  propriedadeContraPropriedade,
  SEM_PROPRIEDADE,
  saldosDoMes,
  SEM_SUBCONTA,
  type MovimentoDaConta,
} from "./visao";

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

describe("saldosDoMes", () => {
  const m = (p: Partial<MovimentoDaConta>): MovimentoDaConta => ({
    conta_id: "banco",
    conta: "Banco",
    competencia: "2026-01-01",
    saldo_abertura: null,
    entradas: 0,
    saidas: 0,
    transferencias_entrada: 0,
    transferencias_saida: 0,
    ...p,
  });
  const linhas = [
    m({ competencia: "2026-01-01", saldo_abertura: 1000, entradas: 500, saidas: 200.1, transferencias_saida: 300 }),
    // fevereiro sem saldo informado: abre com o fechamento de janeiro
    m({ competencia: "2026-02-01", saidas: 99.9 }),
    m({ competencia: "2026-03-01", saldo_abertura: 2000 }),
    m({ conta_id: "aplic", conta: "Aplicação", competencia: "2026-01-01", saldo_abertura: 0, transferencias_entrada: 300 }),
    m({ conta_id: "caixa", conta: "Caixa", competencia: "2026-02-01", saidas: 10 }),
  ];

  it("fechamento = abertura + entradas − saídas ± transferências", () => {
    const [aplic, banco] = saldosDoMes(linhas, "2026-01-01");
    expect(banco).toMatchObject({ abertura: 1000, aberturaInformada: true, transferencias: -300, fechamento: 999.9 });
    expect(aplic).toMatchObject({ abertura: 0, transferencias: 300, fechamento: 300 });
  });

  it("mês sem saldo informado abre com o fechamento do anterior", () => {
    const banco = saldosDoMes(linhas, "2026-02-01").find((s) => s.conta_id === "banco");
    expect(banco).toMatchObject({ abertura: 999.9, aberturaInformada: false, fechamento: 900 });
  });

  it("conta parada no mês aparece com o saldo que tinha", () => {
    const aplic = saldosDoMes(linhas, "2026-02-01").find((s) => s.conta_id === "aplic");
    expect(aplic).toMatchObject({ abertura: 300, entradas: 0, fechamento: 300 });
  });

  it("sem saldo nenhum até o mês, abertura e fechamento ficam nulos — nunca zero inventado", () => {
    const caixa = saldosDoMes(linhas, "2026-02-01").find((s) => s.conta_id === "caixa");
    expect(caixa).toMatchObject({ abertura: null, fechamento: null, saidas: 10 });
  });

  it("o saldo informado vale mais que o carregado", () => {
    expect(saldosDoMes(linhas, "2026-03-01").find((s) => s.conta_id === "banco")).toMatchObject({ abertura: 2000, aberturaInformada: true });
  });

  it("mês antes de tudo: nada", () => {
    expect(saldosDoMes(linhas, "2025-12-01")).toEqual([]);
  });
});

describe("abrir a conta até o lançamento", () => {
  const lista = [
    lancamento({ rubrica: "Suplementação", rubrica_chave: "sup", subconta: "Ração", valor: 100, descricao: "b" }),
    lancamento({ rubrica: "Suplementação", rubrica_chave: "sup", subconta: "Ração", valor: 0.1, descricao: "a" }),
    lancamento({ rubrica: "Suplementação", rubrica_chave: "sup", subconta: "Sal mineral", valor: 50 }),
    lancamento({ rubrica: "Impostos", rubrica_chave: "imp", subconta: null, valor: 300 }),
  ];

  it("por conta, pela chave, da maior para a menor", () => {
    expect(porConta(lista)).toEqual([
      { chave: "imp", nome: "Impostos", total: 300, lancamentos: 1 },
      { chave: "sup", nome: "Suplementação", total: 150.1, lancamentos: 3 },
    ]);
  });

  it("as subcontas de uma conta; quem lança direto na conta tem nome próprio", () => {
    expect(porSubconta(lista, "sup")).toEqual([
      { subconta: "Ração", total: 100.1, lancamentos: 2 },
      { subconta: "Sal mineral", total: 50, lancamentos: 1 },
    ]);
    expect(porSubconta(lista, "imp")).toEqual([{ subconta: SEM_SUBCONTA, total: 300, lancamentos: 1 }]);
  });

  it("os lançamentos da subconta, do maior para o menor", () => {
    expect(daSubconta(lista, "sup", "Ração").map((l) => l.valor)).toEqual([100, 0.1]);
    expect(daSubconta(lista, "imp", SEM_SUBCONTA)).toHaveLength(1);
    expect(daSubconta(lista, "sup", "Outra")).toEqual([]);
  });
});

describe("propriedadeContraPropriedade", () => {
  const lista = [
    lancamento({ unidade_id: "sgf", unidade_nome: "SGF-INV", rubrica: "Mão de obra", rubrica_chave: "mo", valor: 100 }),
    lancamento({ unidade_id: "bc", unidade_nome: "BC", rubrica: "Mão de obra", rubrica_chave: "mo", valor: 300.1 }),
    lancamento({ unidade_id: "bc", unidade_nome: "BC", rubrica: "Pastagens", rubrica_chave: "pa", valor: 50 }),
    lancamento({ unidade_id: null, unidade_nome: null, rubrica: "Aquisição de Animais", rubrica_chave: "aa", valor: 20 }),
  ];
  const r = propriedadeContraPropriedade(lista);

  it("uma coluna por propriedade, em ordem de nome; sem propriedade por último", () => {
    expect(r.colunas).toEqual([
      { id: "bc", nome: "BC" },
      { id: "sgf", nome: "SGF-INV" },
      { id: SEM_PROPRIEDADE, nome: "Sem propriedade" },
    ]);
  });

  it("a mesma conta nas colunas, a maior primeiro; o que não houve fica de fora", () => {
    expect(r.linhas[0]).toEqual({ chave: "mo", nome: "Mão de obra", valores: { bc: 300.1, sgf: 100 }, total: 400.1 });
    expect(r.linhas.map((l) => l.chave)).toEqual(["mo", "pa", "aa"]);
  });

  it("totais por coluna somam o total, sem ratear o que não tem propriedade", () => {
    expect(r.totais).toEqual({ bc: 350.1, sgf: 100, [SEM_PROPRIEDADE]: 20 });
    expect(r.total).toBe(470.1);
  });
});
