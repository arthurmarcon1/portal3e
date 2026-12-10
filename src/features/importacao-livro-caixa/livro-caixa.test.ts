import { describe, expect, it } from "vitest";

import {
  chaveDoTexto,
  fornecedoresDistintos,
  lerAbaMensal,
  lerConta,
  lerSubconta,
  unificarPlano,
} from "./livro-caixa";

// Dados sintéticos, no formato da planilha — nenhum valor real entra no repositório.

describe("lerConta / lerSubconta", () => {
  it.each([
    ["1.Mão de obra (BC)", { codigo: "1", nome: "Mão de obra", propriedade: "BC" }],
    ["18. Juros e Financiamentos (SGF-INV)", { codigo: "18", nome: "Juros e Financiamentos", propriedade: "SGF-INV" }],
    ["01.Bovinos (BC)", { codigo: "01", nome: "Bovinos", propriedade: "BC" }],
    ["38.Frete A-B", { codigo: "38", nome: "Frete A-B", propriedade: null }],
  ])("%s", (bruto, esperado) => {
    expect(lerConta(bruto)).toEqual(esperado);
  });

  it("subconta com ponto ou espaço depois do código", () => {
    expect(lerSubconta("1.1.Salários")).toEqual({ codigo: "1.1", nome: "Salários" });
    expect(lerSubconta("39.1 Impostos e Taxas")).toEqual({ codigo: "39.1", nome: "Impostos e Taxas" });
    expect(lerSubconta("sem código")).toBeNull();
  });
});

describe("unificarPlano", () => {
  const linhas = [
    ["CONTA", "SUB CONTA"],
    ["1.Mão de obra (BC)", "1.1.Salários"],
    [null, "1.2.Férias"],
    [null, "1.3.Comissões"],
    ["2.Pró Labore (BC)", "2.1.Retirada"],
    ["3.Mão de obra (SGF)", "3.1.Salários"],
    [null, "3.2.Ferias"], // sem acento do outro lado: a mesma subconta
    ["4.Frete A-B", "4.1.Frete A-B"],
    ["01.Bovinos (BC)", "01.1.Terneiros"],
    [null, "01.2.Vacas"],
    ["02.Bovinos (SGF)", "02.1.Terneiros"],
    ["10.Agricultura (BC)", "10.1.Arroz"], // "10" sem zero, mas já na seção de receitas
    ["texto solto", null],
  ].map(([conta, subconta], i) => ({ linha: i + 1, conta, subconta }));

  const plano = unificarPlano(linhas);

  it("une as contas de mesmo nome dos dois lados, sem o sufixo da propriedade", () => {
    expect(plano.contas.map((c) => [c.chave, c.nome, c.natureza])).toEqual([
      ["d_mao_de_obra", "Mão de obra", "despesa"],
      ["d_pro_labore", "Pró Labore", "despesa"],
      ["r_bovinos", "Bovinos", "receita"],
      ["r_agricultura", "Agricultura", "receita"],
    ]);
    expect(plano.contasNaPlanilha).toBe(7);
  });

  it("subcontas são a união, comparando sem acento", () => {
    const mao = plano.contas.find((c) => c.chave === "d_mao_de_obra")!;
    expect(mao.subcontas.map((s) => s.nome)).toEqual(["Salários", "Férias", "Comissões"]);
  });

  it("lista o que só existe de um lado, para conferir", () => {
    expect(plano.contasDeUmLado).toEqual([
      { conta: "Pró Labore", natureza: "despesa", lado: "BC" },
      { conta: "Agricultura", natureza: "receita", lado: "BC" },
    ]);
    expect(plano.subcontasDeUmLado).toEqual([
      { conta: "Mão de obra", subconta: "Comissões", lado: "BC" },
      { conta: "Bovinos", subconta: "Vacas", lado: "BC" },
    ]);
  });

  it("conta sem propriedade no nome fica de fora, listada", () => {
    expect(plano.descartadas).toEqual([{ conta: "4.Frete A-B", subcontas: ["4.1.Frete A-B"] }]);
  });

  it("o que não se lê volta, não some", () => {
    expect(plano.ilegiveis).toEqual([{ linha: 13, conta: "texto solto", subconta: "" }]);
  });

  it("acha a subconta unificada pelo texto da planilha, dos dois lados", () => {
    expect(plano.chavePorTexto.get(chaveDoTexto("3.Mão de obra (SGF)", "3.2.Ferias"))).toBe("d_mao_de_obra.ferias");
    expect(plano.chavePorTexto.get(chaveDoTexto("1.Mão de obra (BC)", "1.2.Férias"))).toBe("d_mao_de_obra.ferias");
  });
});

describe("lerAbaMensal", () => {
  const d = (dia: number) => new Date(Date.UTC(2026, 0, dia));
  const aba = [
    ["DATA", "SALDOS", "BANCO/CAIXA", "VALOR"],
    [d(1), "SALDO INICIAL", "BANCO X", 1000.5],
    [d(1), "SALDO INICIAL", "CAIXA", 20],
    [],
    ["DATA", "FORNECEDOR/CLIENTE", "REFERENTE A", "CONTA", "SUB CONTA", "CAIXA", "N.º CHEQUE / NF", "ENTRADA", "SAÍDA"],
    [d(2), "Fornecedor A ", "ração", "5.Suplementação (BC)", "5.3.Ração", "BANCO X", "Pix", null, 150],
    [d(3), "Comprador B", "venda", "01.Bovinos (BC)", "01.2.Vacas", "BANCO X", null, 9000, null],
    [null, "subtotal", null, null, null, null, null, 9000, 150],
    [d(4), "fornecedor a", "sem valor", "5.Suplementação (BC)", "5.3.Ração", "BANCO X", null, null, null],
  ];

  const lida = lerAbaMensal(aba);

  it("acha o cabeçalho onde ele estiver", () => {
    expect(lida.linhaDoCabecalho).toBe(5);
  });

  it("acima do cabeçalho, os saldos iniciais por conta", () => {
    expect(lida.saldosIniciais).toEqual([
      { linha: 2, data: "2026-01-01", conta: "BANCO X", valor: 1000.5 },
      { linha: 3, data: "2026-01-01", conta: "CAIXA", valor: 20 },
    ]);
  });

  it("linha sem data não é lançamento; linha com data e sem valor volta como estranha", () => {
    expect(lida.lancamentos.map((l) => [l.linha, l.data, l.entrada, l.saida])).toEqual([
      [6, "2026-01-02", null, 150],
      [7, "2026-01-03", 9000, null],
    ]);
    expect(lida.estranhas).toEqual([{ linha: 9, motivo: "data sem entrada nem saída" }]);
    expect(lida.lancamentos[0]).toMatchObject({ fornecedor: "Fornecedor A", forma: "Pix", caixa: "BANCO X" });
  });

  it("fornecedores distintos sem diferença de caixa e espaço", () => {
    expect(fornecedoresDistintos([{ fornecedor: "Fornecedor A " }, { fornecedor: "fornecedor a" }, { fornecedor: "" }, { fornecedor: "B" }])).toEqual([
      "B",
      "Fornecedor A",
    ]);
  });
});
