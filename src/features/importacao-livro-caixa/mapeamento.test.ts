import path from "node:path";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { lerAbasTipadas } from "@/lib/planilha";

import { chavesDeImportacao, lerAbaMensal } from "./livro-caixa";
import {
  acharCabecalho,
  adivinharColunas,
  adivinharUnidade,
  lerData,
  lerNomeDeConta,
  lerValor,
  prepararImportacao,
  relatorioEmCsv,
  sugerirMapeamento,
  type AbaBruta,
  type CelulaBruta,
  type EstadoDoBanco,
  type Mapeamento,
} from "./mapeamento";

// Dados sintéticos, no formato do modelo — nenhum valor real entra no repositório.

const CABECALHO = ["DATA", "FORNECEDOR / CLIENTE", "REFERENTE A", "CONTA", "SUB CONTA", "CAIXA", "CHEQUE", "ENTRADA", "SAÍDA"];
const SALDOS: CelulaBruta[][] = [
  ["DATA", "REFERENTE A", "BANCO/CAIXA", "VALOR", null, "DATA", "REFERENTE A", "BANCO/CAIXA", "VALOR"],
  ["2026-01-01", "SALDO INICIAL", "BANCO PRINCIPAL", 1000, null, "2026-01-31", "SALDO FINAL", "BANCO PRINCIPAL", 8110],
  ["2026-01-01", "SALDO INICIAL", "APLICAÇÕES", 0, null, "2026-01-31", "SALDO FINAL", "APLICAÇÕES", 5000],
  [],
  [],
];

function abaDoMes(nome: string, lancamentos: CelulaBruta[][], saldos = SALDOS): AbaBruta {
  return { nome, linhas: [...saldos, [], CABECALHO, ...lancamentos] };
}

const PLANO: AbaBruta = {
  nome: "PLANO DE CONTAS",
  linhas: [
    ["CONTA", "SUB CONTA"],
    [],
    ["1.Pessoal (JA)", "1.1.Salários"],
    [null, "1.2.Encargos Sociais"],
    [],
    ["2.Manutenção (JA)", "2.1.Elevador"],
    [null, "2.2.Hidráulica"],
    [],
    ["01.Receitas (JA)", "01.1.Taxa Ordinária"],
    [],
    ["Substitua pelo plano de contas do cliente."],
  ],
};

const JAN = abaDoMes("Jan", [
  ["2026-01-05", "Condôminos", "Taxa 01/2026", "01.Receitas (JA)", "01.1.Taxa Ordinária", "BANCO PRINCIPAL", "boleto", 12000, null],
  ["2026-01-08", "Elevadores Sul", "Contrato mensal", "2.Manutenção (JA)", "2.1.Elevador", "BANCO PRINCIPAL", "pix", null, 890],
  ["2026-01-10", "Banco", "Aplicação no fundo de reserva", null, null, "BANCO PRINCIPAL", "bankline", null, 5000],
  ["2026-01-10", "Banco", "Aplicação no fundo de reserva", null, null, "APLICAÇÕES", "bankline", 5000, null],
  ["2026-01-12", "Ana Souza Lima", "Salário 12/2025", "1.Pessoal (JA)", "1.1.Salários", "BANCO PRINCIPAL", "pix", null, 2000],
  ["2026-01-15", "Loja X", "Compra sem conta", null, null, "BANCO PRINCIPAL", "cartão de crédito", null, 1000],
  ["2026-01-20", "Erro", "Duas colunas", "2.Manutenção (JA)", "2.2.Hidráulica", "BANCO PRINCIPAL", null, 10, 20],
  [null, "Sem data", "x", "2.Manutenção (JA)", "2.2.Hidráulica", "BANCO PRINCIPAL", null, null, 30],
  ["2026-01-22", "Estorno", "Entrada em despesa", "2.Manutenção (JA)", "2.2.Hidráulica", "BANCO PRINCIPAL", null, 15, null],
  [],
  ["↑ exemplos"],
]);

const UNIDADE = "11111111-1111-4111-8111-111111111111";
const BANCO_VAZIO: EstadoDoBanco = { rubricas: [], fornecedores: [], contas: [], chaves: [], mesesFechados: [], unidades: [UNIDADE] };

const MAPA: Mapeamento = {
  versao: 1,
  abasIgnoradas: ["como preencher", "modelo"],
  colunas: {
    data: "data",
    fornecedor: "fornecedor cliente",
    descricao: "referente a",
    conta: "conta",
    subconta: "sub conta",
    banco: "caixa",
    forma: "cheque",
    entrada: "entrada",
    saida: "saida",
  },
  valor: "duas_colunas",
  propriedade: "sufixo",
  unidades: { ja: UNIDADE },
};

describe("cabeçalho e adivinhação", () => {
  it("acha a linha dos lançamentos, não a dos saldos", () => {
    const cab = acharCabecalho(JAN.linhas)!;
    expect(cab.linha).toBe(6);
    expect(cab.colunas.map((c) => c.chave)).toEqual(["data", "fornecedor cliente", "referente a", "conta", "sub conta", "caixa", "cheque", "entrada", "saida"]);
  });

  it("adivinha os nove campos do modelo pelo nome", () => {
    expect(adivinharColunas(acharCabecalho(JAN.linhas)!.colunas)).toEqual(MAPA.colunas);
  });

  it("outro jeito de escrever: histórico, valor com sinal, banco, unidade", () => {
    const cab = acharCabecalho([["Data", "Histórico", "Categoria", "Banco", "Valor (R$)", "Unidade"]])!;
    expect(adivinharColunas(cab.colunas)).toEqual({
      data: "data",
      descricao: "historico",
      conta: "categoria",
      banco: "banco",
      valor: "valor r",
      propriedade: "unidade",
    });
  });

  it("sem três campos conhecidos, não há cabeçalho", () => {
    expect(acharCabecalho([["a", "b"], ["Data", "x", "y"]])).toBeNull();
  });

  it("sigla → unidade pelas iniciais ou por uma palavra do nome", () => {
    const unidades = [
      { id: "a", nome: "Bica Campo" },
      { id: "b", nome: "Fazenda São Gabriel" },
    ];
    expect(adivinharUnidade("BC", unidades)).toBe("a");
    expect(adivinharUnidade("Gabriel", unidades)).toBe("b");
    expect(adivinharUnidade("ZZ", unidades)).toBeNull();
  });
});

describe("células", () => {
  it.each([
    ["1.234,56", 1234.56],
    ["R$ 1234,56", 1234.56],
    ["-50", -50],
    ["(50,00)", -50],
    ["1234.56", 1234.56],
    ["1.234", 1234],
    ["abc", null],
    [12, 12],
  ] as const)("valor %s", (c, esperado) => {
    expect(lerValor(c)).toBe(esperado);
  });

  it.each([
    ["05/01/2026", "2026-01-05"],
    ["2026-01-05", "2026-01-05"],
    ["5/1/26", "2026-01-05"],
    ["31/02/2026", null],
    [46027, "2026-01-05"],
    ["texto", null],
  ] as const)("data %s", (c, esperado) => {
    expect(lerData(c)).toBe(esperado);
  });

  it("conta com código, sufixo e sem código", () => {
    expect(lerNomeDeConta("1.Pessoal (JA)", true)).toEqual({ codigo: "1", nome: "Pessoal", sigla: "JA" });
    expect(lerNomeDeConta("1.1.Salários", false)).toEqual({ codigo: "1.1", nome: "Salários", sigla: null });
    expect(lerNomeDeConta("13º salário", false)).toEqual({ codigo: null, nome: "13º salário", sigla: null });
    expect(lerNomeDeConta("Pessoal (JA)", false)).toEqual({ codigo: null, nome: "Pessoal (JA)", sigla: null });
  });
});

describe("prepararImportacao — o modelo, com propriedade no sufixo", () => {
  const p = prepararImportacao([PLANO, JAN], MAPA, BANCO_VAZIO);
  const situacao = (linha: number) => p.linhas.find((l) => l.linha === linha)?.situacao;

  it("conta os lançamentos, as somas e as transferências", () => {
    expect(p.resumo.lancamentos).toBe(6);
    expect(p.resumo.classificados).toBe(3);
    expect(p.resumo.entradas).toBe(1_200_000);
    expect(p.resumo.saidas).toBe(89_000 + 200_000 + 100_000);
    expect(p.resumo.transferencias).toBe(2);
    expect(p.resumo.valorTransferido).toBe(500_000);
    expect(p.resumo.pendentes).toBe(1);
  });

  it("linha sem conta que não é transferência entra pendente, com o sentido", () => {
    expect(situacao(13)).toBe("pendente");
    const pendente = p.dados.lancamentos.find((l) => l.rubrica === null && l.tipo === "movimento")!;
    expect(pendente).toMatchObject({ sentido: "saida", valor: 1000, conta: "BANCO PRINCIPAL", forma: "cartao" });
  });

  it("transferência: a saída sai de uma conta, a entrada chega na outra", () => {
    const t = p.dados.lancamentos.filter((l) => l.tipo === "transferencia");
    expect(t.map((x) => [x.sentido, x.conta, x.conta_destino])).toEqual([
      ["saida", "BANCO PRINCIPAL", null],
      ["entrada", null, "APLICAÇÕES"],
    ]);
  });

  it("lista o que não se leu, com o motivo", () => {
    expect(p.linhas.filter((l) => l.situacao === "nao_lida").map((l) => [l.linha, l.motivo])).toEqual([
      [14, "entrada e saída na mesma linha"],
      [15, "sem data"],
      [16, "entrada numa conta de despesa (Manutenção)"],
    ]);
    expect(p.resumo.naoLidas).toBe(3);
  });

  it("plano: a aba do plano unificada sem a sigla, mais o que o livro usa; texto solto fica de fora", () => {
    expect(p.dados.plano.map((c) => [c.chave, c.natureza, c.subcontas.map((s) => s.chave)])).toEqual([
      ["d_pessoal", "despesa", ["d_pessoal.salarios", "d_pessoal.encargos_sociais"]],
      ["d_manutencao", "despesa", ["d_manutencao.elevador", "d_manutencao.hidraulica"]],
      ["r_receitas", "receita", ["r_receitas.taxa_ordinaria"]],
    ]);
    expect(p.planoNaoLido).toEqual([{ linha: 11, texto: "Substitua pelo plano de contas do cliente." }]);
    expect(p.resumo.contasDoPlanoNovas).toHaveLength(8);
  });

  it("propriedade pela sigla; a mesma unidade em todo lançamento classificado", () => {
    expect(p.siglas).toEqual([{ sigla: "JA", chave: "ja", unidade: UNIDADE, linhas: 3 }]);
    expect(p.dados.lancamentos.filter((l) => l.rubrica).every((l) => l.unidade === UNIDADE)).toBe(true);
  });

  it("mão de obra anonimizada antes de gravar", () => {
    expect(p.resumo.pessoasAnonimizadas).toBe(1);
    expect(p.dados.fornecedores).toContain("Funcionário 01");
    expect(p.dados.fornecedores).not.toContain("Ana Souza Lima");
  });

  it("saldos: abertura do mês; o final vira a abertura do mês seguinte", () => {
    expect(p.dados.saldos).toEqual([
      { conta: "BANCO PRINCIPAL", competencia: "2026-01-01", saldo: 1000 },
      { conta: "APLICAÇÕES", competencia: "2026-01-01", saldo: 0 },
      { conta: "BANCO PRINCIPAL", competencia: "2026-02-01", saldo: 8110 },
      { conta: "APLICAÇÕES", competencia: "2026-02-01", saldo: 5000 },
    ]);
  });

  it("confere o saldo final com a abertura e o movimento", () => {
    // 1000 + 12000 − 890 − 5000 − 2000 − 1000 = 4110 (as linhas não lidas não contam); a planilha diz 8110.
    expect(p.avisosDeSaldo.map((a) => a.replace(/\s/g, " "))).toEqual([
      "BANCO PRINCIPAL, 01/2026: a planilha fecha em R$ 8.110,00, e a abertura mais o movimento dá R$ 4.110,00 (diferença de R$ 4.000,00).",
    ]);
  });

  it("a chave de cada linha é a do script: reimportar pela tela o que entrou pelo script não duplica", () => {
    const script = lerAbaMensal(JAN.linhas.map((l) => l.map((c) => (typeof c === "boolean" ? String(c) : c))));
    const doScript = chavesDeImportacao(script.lancamentos.filter((l) => l.fornecedor !== "Ana Souza Lima" && !(l.entrada && l.saida)));
    const daTela = p.linhas.filter((l) => l.chave && l.descricao !== "Salário 12/2025").map((l) => l.chave);
    expect(daTela).toEqual(doScript);
  });

  it("nenhuma linha some: todo lançamento da aba aparece no relatório", () => {
    expect(p.linhas.map((l) => l.linha)).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16]);
  });
});

describe("prepararImportacao — estado do banco", () => {
  it("reimportar: o que já tem a chave fica como já importado; mês fechado fica de fora", () => {
    const primeira = prepararImportacao([PLANO, JAN], MAPA, BANCO_VAZIO);
    const chaves = primeira.dados.lancamentos.slice(0, 2).map((l) => l.chave);
    const segunda = prepararImportacao([PLANO, JAN], MAPA, { ...BANCO_VAZIO, chaves });
    expect(segunda.resumo.jaImportadas).toBe(2);
    expect(segunda.resumo.lancamentos).toBe(4);

    const fechado = prepararImportacao([PLANO, JAN], MAPA, { ...BANCO_VAZIO, mesesFechados: ["2026-01-01"] });
    expect(fechado.resumo.lancamentos).toBe(0);
    expect(fechado.resumo.mesFechado).toBe(6);
    expect(fechado.dados.saldos.map((s) => s.competencia)).toEqual(["2026-02-01", "2026-02-01"]);
  });

  it("a natureza do banco vence: conta de receita no banco recusa saída", () => {
    const banco = { ...BANCO_VAZIO, rubricas: [{ chave: "r_manutencao", natureza: "receita" as const, pai: null }] };
    const p = prepararImportacao([JAN], MAPA, banco);
    expect(p.linhas.find((l) => l.linha === 9)).toMatchObject({ situacao: "nao_lida", motivo: "saída numa conta de receita (Manutenção)" });
  });

  it("cadastro que já existe não conta como novo", () => {
    const p = prepararImportacao([PLANO, JAN], MAPA, { ...BANCO_VAZIO, fornecedores: ["condôminos"], contas: ["banco principal"] });
    expect(p.resumo.fornecedoresNovos).not.toContain("Condôminos");
    expect(p.resumo.contasBancariasNovas).toEqual(["APLICAÇÕES"]);
  });

  it("sigla sem unidade escolhida: a linha não entra, e a sigla aparece para escolher", () => {
    const p = prepararImportacao([PLANO, JAN], { ...MAPA, unidades: {} }, BANCO_VAZIO);
    expect(p.siglas[0]).toMatchObject({ sigla: "JA", unidade: null });
    expect(p.linhas.find((l) => l.linha === 8)).toMatchObject({ situacao: "nao_lida", motivo: 'propriedade "JA" sem unidade escolhida' });
  });
});

describe("prepararImportacao — valor com sinal e propriedade em coluna", () => {
  const aba: AbaBruta = {
    nome: "Extrato",
    linhas: [
      ["Data", "Histórico", "Categoria", "Banco", "Valor", "Unidade"],
      ["03/02/2026", "Venda de grãos", "Vendas", "Sicredi", "15.000,00", "Norte"],
      ["04/02/2026", "Diesel", "Combustível", "Sicredi", "-1.200,50", "Sul"],
      ["05/02/2026", "Transferência para a poupança", null, "Sicredi", "-300", null],
      ["05/02/2026", "Transferência da conta", null, "Poupança", "300", null],
      ["06/02/2026", "Pagamento sem conta", null, "Sicredi", "-80", "Norte"],
    ],
  };
  const NORTE = "22222222-2222-4222-8222-222222222222";
  const SUL = "33333333-3333-4333-8333-333333333333";
  const mapa: Mapeamento = {
    versao: 1,
    abasIgnoradas: [],
    colunas: { data: "data", descricao: "historico", conta: "categoria", banco: "banco", valor: "valor", propriedade: "unidade" },
    valor: "coluna_com_sinal",
    propriedade: "coluna",
    unidades: { norte: NORTE, sul: SUL },
  };
  const p = prepararImportacao([aba], mapa, { ...BANCO_VAZIO, unidades: [NORTE, SUL] });

  it("positivo é entrada, negativo é saída", () => {
    expect(p.resumo.entradas).toBe(1_500_000);
    expect(p.resumo.saidas).toBe(120_050 + 8_000);
  });

  it("natureza pelo lado dos lançamentos quando não há plano", () => {
    expect(p.dados.plano.map((c) => [c.chave, c.natureza])).toEqual([
      ["r_vendas", "receita"],
      ["d_combustivel", "despesa"],
    ]);
  });

  it("propriedade pela coluna; o pendente também leva a unidade", () => {
    const porDescricao = Object.fromEntries(p.dados.lancamentos.map((l) => [l.descricao, l.unidade]));
    expect(porDescricao["Venda de grãos"]).toBe(NORTE);
    expect(porDescricao.Diesel).toBe(SUL);
    expect(porDescricao["Pagamento sem conta"]).toBe(NORTE);
  });

  it("transferência pela palavra", () => {
    expect(p.resumo.transferencias).toBe(2);
  });
});

describe("prepararImportacao — par espelhado sem conta e propriedade única", () => {
  it("mesmo dia, mesmo valor, contas diferentes: é transferência mesmo sem a palavra", () => {
    const aba = abaDoMes("Mar", [
      ["2026-03-02", null, "Movimentação", null, null, "BANCO PRINCIPAL", null, null, 700],
      ["2026-03-02", null, "Movimentação", null, null, "CAIXA", null, 700, null],
    ], []);
    const p = prepararImportacao([aba], { ...MAPA, propriedade: "unica", unidades: { "*": UNIDADE } }, BANCO_VAZIO);
    expect(p.resumo.transferencias).toBe(2);
    expect(p.resumo.pendentes).toBe(0);
  });

  it("propriedade única: o contrato precisa dela escolhida", () => {
    expect(() => prepararImportacao([JAN], { ...MAPA, propriedade: "unica", unidades: {} }, BANCO_VAZIO)).toThrow("Escolha a propriedade do contrato.");
  });

  it("sem coluna de data, não há o que ler", () => {
    expect(() => prepararImportacao([JAN], { ...MAPA, colunas: { ...MAPA.colunas, data: undefined } }, BANCO_VAZIO)).toThrow("Escolha a coluna da data.");
  });
});

describe("sugerirMapeamento", () => {
  const cab = acharCabecalho(JAN.linhas);
  const abas = [
    { nome: "COMO PREENCHER", cabecalho: null, amostra: [] },
    { nome: "MODELO", cabecalho: cab, amostra: JAN.linhas.slice(0, 12) },
    { nome: "Jan", cabecalho: cab, amostra: JAN.linhas.slice(0, 12) },
  ];

  it("sem salvo: adivinha colunas, sufixo e ignora instruções e a aba-modelo", () => {
    const { mapeamento } = sugerirMapeamento(abas, [{ id: UNIDADE, nome: "Edifício Jardim América" }]);
    expect(mapeamento.colunas).toEqual(MAPA.colunas);
    expect(mapeamento.valor).toBe("duas_colunas");
    expect(mapeamento.propriedade).toBe("sufixo");
    expect(mapeamento.abasIgnoradas).toEqual(["como preencher", "modelo"]);
  });

  it("com salvo: vale o salvo, e a coluna que sumiu é avisada e adivinhada", () => {
    const salvo: Mapeamento = { ...MAPA, colunas: { ...MAPA.colunas, banco: "banco antigo" } };
    const { mapeamento, colunasPerdidas } = sugerirMapeamento(abas, [{ id: UNIDADE, nome: "X" }], salvo);
    expect(colunasPerdidas).toEqual(['Banco / caixa ("banco antigo")']);
    expect(mapeamento.colunas.banco).toBe("caixa");
    expect(mapeamento.unidades).toEqual({ ja: UNIDADE });
  });
});

describe("o modelo para baixar", () => {
  it("abre, e com as abas de instrução e o MODELO ignorados não importa os exemplos", async () => {
    const arquivo = path.join(process.cwd(), "src/features/importacao-livro-caixa/modelo/Modelo_Livro_Caixa_Portal3e.xlsx");
    const abas = await lerAbasTipadas(new File([readFileSync(arquivo)], "Modelo_Livro_Caixa_Portal3e.xlsx"));
    expect(abas.map((a) => a.nome)).toEqual(["COMO PREENCHER", "PLANO DE CONTAS", "MODELO"]);
    const modelo = abas.find((a) => a.nome === "MODELO")!;
    expect(acharCabecalho(modelo.linhas)?.linha).toBe(6);
    const p = prepararImportacao(abas, MAPA, BANCO_VAZIO);
    expect(p.resumo.lancamentos).toBe(0);
    expect(p.dados.plano.map((c) => c.chave)).toEqual(["d_pessoal", "d_manutencao", "r_receitas"]);
  });

  it("uma aba de mês copiada do MODELO entra, e as duas linhas de aplicação são transferência", async () => {
    const arquivo = path.join(process.cwd(), "src/features/importacao-livro-caixa/modelo/Modelo_Livro_Caixa_Portal3e.xlsx");
    const abas = await lerAbasTipadas(new File([readFileSync(arquivo)], "modelo.xlsx"));
    const jan = { ...abas.find((a) => a.nome === "MODELO")!, nome: "Jan" };
    const p = prepararImportacao([...abas, jan], MAPA, BANCO_VAZIO);
    expect(p.resumo.lancamentos).toBe(4);
    expect(p.resumo.transferencias).toBe(2);
    expect(p.resumo.entradas).toBe(1_200_000);
    expect(p.resumo.saidas).toBe(89_000);
  });
});

describe("relatório exportável", () => {
  it("CSV com ponto e vírgula, vírgula decimal e BOM", () => {
    const csv = relatorioEmCsv([
      { aba: "Jan", linha: 8, data: "2026-01-05", descricao: 'Taxa "ordinária"; jan', conta: "01.Receitas", valor: 12000, situacao: "entra", motivo: null, chave: "x" },
    ]);
    expect(csv.startsWith("﻿Aba;Linha;Data")).toBe(true);
    expect(csv).toContain('Jan;8;05/01/2026;"Taxa ""ordinária""; jan";01.Receitas;12000,00;Entra;');
  });
});
