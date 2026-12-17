import { describe, expect, it } from "vitest";

import type { LancamentoDoEscopo } from "@/features/alimentacoes/resumo";
import type { MovimentoDaConta } from "@/features/alimentacoes/visao";

import {
  contratoEmDestaque,
  emMil,
  emPalavras,
  fraseDoResultado,
  mesesQueNaoFecham,
  oAnoEmTresNumeros,
  transferidoNoAno,
} from "./entrada";

function lancamento(parcial: Partial<LancamentoDoEscopo>): LancamentoDoEscopo {
  return {
    lancamento_id: crypto.randomUUID(),
    contrato_id: "real",
    contrato_numero: "FAZ",
    unidade_id: "u1",
    unidade_nome: "Sede",
    rubrica: "Mão de obra",
    rubrica_chave: "mao_de_obra",
    descricao: "x",
    valor: 10,
    competencia: "2026-11-01",
    lancado_em: "2026-12-01T12:00:00Z",
    custo_de: "propriedade",
    responsavel: null,
    natureza: "despesa",
    subconta: null,
    ...parcial,
  };
}

const conta = (p: Partial<MovimentoDaConta>): MovimentoDaConta => ({
  conta_id: "banco",
  conta: "Banco",
  competencia: "2026-09-01",
  saldo_abertura: null,
  entradas: 0,
  saidas: 0,
  transferencias_entrada: 0,
  transferencias_saida: 0,
  ...p,
});

describe("contratoEmDestaque", () => {
  it("o contrato de verdade com mais lançamentos; demonstração nunca", () => {
    const lista = [
      ...Array.from({ length: 5 }, () => lancamento({ contrato_id: "demo" })),
      ...Array.from({ length: 3 }, () => lancamento({ contrato_id: "real" })),
      lancamento({ contrato_id: "outro" }),
    ];
    expect(contratoEmDestaque(lista, new Set(["demo"]))).toBe("real");
    expect(contratoEmDestaque([lancamento({ contrato_id: "demo" })], new Set(["demo"]))).toBeNull();
  });
});

describe("números em palavras", () => {
  it.each([
    [1_437_679, "R$ 1,4 milhão"],
    [2_500_000, "R$ 2,5 milhões"],
    [286_100, "R$ 286 mil"],
    [-5_091.16, "R$ 5 mil"],
    [388, "R$ 388"],
  ])("%s → %s", (v, texto) => expect(emPalavras(v)).toBe(texto));

  it("barra em mil", () => {
    expect([emMil(338_082), emMil(4.44), emMil(0)]).toEqual(["338", "<1", "0"]);
  });
});

describe("fraseDoResultado", () => {
  it("até 2% das entradas, empatou", () => {
    expect(fraseDoResultado(1_437_679, -5_091)).toBe("O ano praticamente empatou: saiu R$ 5 mil a mais, 0,4% do que entrou.");
  });
  it("acima disso, diz o lado", () => {
    expect(fraseDoResultado(100_000, -30_000)).toMatch(/^Saiu R\$ 30 mil a mais .* vermelho\.$/);
    expect(fraseDoResultado(100_000, 30_000)).toMatch(/^Entrou R\$ 30 mil a mais .* sobra\.$/);
  });
});

describe("oAnoEmTresNumeros", () => {
  it("cada número com a frase, e as maiores contas na frase das saídas", () => {
    const lista = [
      lancamento({ natureza: "receita", rubrica: "Bovinos", rubrica_chave: "bov", valor: 1000 }),
      lancamento({ rubrica: "Pastoreio", rubrica_chave: "pas", valor: 600 }),
      lancamento({ rubrica: "Mão de obra", rubrica_chave: "mao", valor: 300 }),
      lancamento({ competencia: "2025-11-01", valor: 999 }),
    ];
    const [entrou, saiu, resultado] = oAnoEmTresNumeros(lista, 2026, "Bica");
    expect(entrou).toMatchObject({ valor: 1000 });
    expect(entrou.frase).toContain("a maior parte de bovinos");
    expect(saiu).toMatchObject({ valor: 900 });
    expect(saiu.frase).toBe("Tudo o que foi pago no ano; o que mais pesou foi pastoreio e mão de obra.");
    expect(resultado.valor).toBe(100);
  });
});

describe("achados", () => {
  it("transferido no ano conta só o lado de onde saiu", () => {
    const linhas = [
      conta({ transferencias_saida: 1000 }),
      conta({ conta_id: "apl", transferencias_entrada: 1000 }),
      conta({ competencia: "2025-09-01", transferencias_saida: 50 }),
    ];
    expect(transferidoNoAno(linhas, 2026)).toBe(1000);
  });

  it("o mês cujo calculado não chega ao extrato do mês seguinte", () => {
    const linhas = [
      conta({ saldo_abertura: 100, saidas: 20 }),
      conta({ competencia: "2026-10-01", saldo_abertura: 79.5 }),
      conta({ competencia: "2026-11-01", saldo_abertura: 79.5 }),
    ];
    expect(mesesQueNaoFecham(linhas)).toEqual([
      { competencia: "2026-09-01", conta: "Banco", calculado: 80, informado: 79.5, diferenca: 0.5 },
    ]);
  });
});
