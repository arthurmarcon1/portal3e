import { describe, expect, it } from "vitest";

import { normalizarFormaDePagamento } from "@/features/alimentacoes/forma-de-pagamento";

import {
  chavesDeImportacao,
  classificarLancamentos,
  comparavel,
  comSubconta,
  completarComOLivro,
  formaDaPlanilha,
  totaisDaPlanilha,
  type LancamentoLido,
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

describe("classificação e o que o livro usa além do plano", () => {
  const plano = unificarPlano(
    [
      ["5.Suplementação (BC)", "5.1.Ração"],
      ["6.Aquisição de Animais (BC)", "6.1.Vacas"],
      ["7.Frete A-B", "7.1.Frete A-B"],
      ["01.Bovinos (BC)", "01.1.Vacas"],
    ].map(([conta, subconta], i) => ({ linha: i + 1, conta, subconta })),
  );
  const l = (parcial: Partial<LancamentoLido>): LancamentoLido => ({
    linha: 1,
    data: "2026-01-10",
    fornecedor: "F",
    referente: "r",
    conta: "5.Suplementação (BC)",
    subconta: "5.1.Ração",
    caixa: "BANCO X",
    forma: "",
    entrada: null,
    saida: 10,
    ...parcial,
  });

  it("acrescenta subconta e conta nova usadas no livro, e lista", () => {
    const { plano: completo, vindas } = completarComOLivro(plano, [
      l({ subconta: "5.4.Feno" }),
      l({ subconta: "5.4.Feno", saida: 20 }),
      l({ conta: "18.Despesas Financeiras (BC)", subconta: "18.9.Despesas Bancárias" }),
    ]);
    expect(vindas).toEqual([
      { conta: "Suplementação", subconta: "Feno", contaNova: false, natureza: "despesa", lancamentos: 2 },
      { conta: "Despesas Financeiras", subconta: "Despesas Bancárias", contaNova: true, natureza: "despesa", lancamentos: 1 },
    ]);
    expect(completo.chavePorTexto.get(chaveDoTexto("5.Suplementação (BC)", "5.4.Feno"))).toBe("d_suplementacao.feno");
    expect(plano.contas.find((c) => c.chave === "d_suplementacao")!.subcontas).toHaveLength(1); // não muda o original
  });

  it("frete entre propriedades vai para a subconta decidida; sem conta fica de fora; Caixa vira transferência", () => {
    const { plano: comFrete, chave } = comSubconta(plano, "d_aquisicao_de_animais", "Frete entre propriedades");
    const c = classificarLancamentos(
      [
        l({}),
        l({ conta: "7.Frete A-B", subconta: "7.1.Frete A-B", saida: 50 }),
        l({ conta: "", subconta: "", referente: "Aplicação automática", saida: 1000 }),
        l({ conta: "", subconta: "", referente: "Caixa", entrada: 1500, saida: null, caixa: "CAIXA" }),
        l({ conta: "", subconta: "", referente: "pregos", saida: 26.4 }),
        l({ conta: "01.Bovinos (BC)", subconta: "01.1.Vacas", entrada: null, saida: 5 }),
      ],
      comFrete,
      new Map([[comparavel("7.Frete A-B"), chave]]),
      (x) => comparavel(x.referente) === "caixa",
    );
    expect(c.movimentos.map((m) => [m.chaveDaSubconta, m.propriedade])).toEqual([
      ["d_suplementacao.racao", "BC"],
      ["d_aquisicao_de_animais.frete_entre_propriedades", ""],
    ]);
    expect(c.transferencias.map((t) => [t.sentido, t.valor])).toEqual([
      ["saida", 1000],
      ["entrada", 1500],
    ]);
    expect(c.semConta.map((x) => x.referente)).toEqual(["pregos"]);
    expect(c.problemas.map((p) => p.motivo)).toEqual(["saída numa conta de receita: 01.Bovinos (BC)"]);
  });

  it("totais da conferência em centavos, com a transferência à parte", () => {
    const t = totaisDaPlanilha([
      l({ saida: 10.1 }),
      l({ entrada: 0.2, saida: null }),
      l({ conta: "", referente: "Resgate", entrada: 100, saida: null }),
    ]);
    expect(t).toEqual({
      entradasBrutas: 10020,
      saidasBrutas: 1010,
      transferenciasEntrada: 10000,
      transferenciasSaida: 0,
      entradasLimpas: 20,
      saidasLimpas: 1010,
      resultadoLimpo: -990,
    });
  });

  it("chave de importação: conteúdo + ordem entre iguais", () => {
    const [a, b, c] = chavesDeImportacao([l({ linha: 1 }), l({ linha: 2 }), l({ linha: 3, saida: 11 })]);
    expect(a).not.toBe(b);
    expect(a.endsWith("#1")).toBe(true);
    expect(b.endsWith("#2")).toBe(true);
    expect(c.endsWith("#1")).toBe(true);
  });

  it("forma da planilha: a mesma regra do normalizador do Conecta", () => {
    for (const [texto, esperado] of [
      ["PIX", { forma: "pix", chequeNumero: null }],
      ["Dinheiro ", { forma: "dinheiro", chequeNumero: null }],
      ["cheque nº 0028", { forma: "cheque", chequeNumero: "0028" }],
      ["Cheque n° 0031", { forma: "cheque", chequeNumero: "0031" }],
    ] as const) {
      expect(formaDaPlanilha(texto)).toEqual(esperado);
      expect(normalizarFormaDePagamento(texto)).toEqual(esperado);
    }
    expect(formaDaPlanilha("NF 123")).toBeNull();
  });
});
