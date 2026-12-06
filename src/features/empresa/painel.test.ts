import { describe, expect, it } from "vitest";

import type { LancamentoDoEscopo } from "@/features/alimentacoes/resumo";
import type { PessoaDoQuadro } from "@/features/contratante/quadro";

import { lancadoPorMes, pedidosPorGrupo, quadroPorFuncao } from "./painel";
import type { PedidoDaEmpresa } from "./pedidos";

const lancamento = (competencia: string, valor: number, natureza: LancamentoDoEscopo["natureza"] = "despesa"): LancamentoDoEscopo => ({
  lancamento_id: crypto.randomUUID(),
  contrato_id: "c",
  contrato_numero: "C",
  unidade_id: null,
  unidade_nome: null,
  rubrica: "Combustível",
  rubrica_chave: "combustivel",
  descricao: "",
  valor,
  competencia,
  lancado_em: "2026-12-01T00:00:00Z",
  custo_de: "propriedade",
  responsavel: null,
  natureza,
});

describe("lancadoPorMes", () => {
  it("termina na competência mais recente, preenche mês vazio com zero e soma em centavos", () => {
    const meses = lancadoPorMes(
      [lancamento("2026-12-01", 0.1), lancamento("2026-12-01", 0.2), lancamento("2026-10-01", 320)],
      4,
    );
    expect(meses).toEqual([
      { competencia: "2026-09-01", entradas: 0, saidas: 0 },
      { competencia: "2026-10-01", entradas: 0, saidas: 320 },
      { competencia: "2026-11-01", entradas: 0, saidas: 0 },
      { competencia: "2026-12-01", entradas: 0, saidas: 0.3 },
    ]);
  });

  it("separa entrada de saída pela natureza da rubrica", () => {
    expect(lancadoPorMes([lancamento("2026-12-01", 5000, "receita"), lancamento("2026-12-01", 760)], 1)).toEqual([
      { competencia: "2026-12-01", entradas: 5000, saidas: 760 },
    ]);
  });

  it("atravessa a virada do ano", () => {
    expect(lancadoPorMes([lancamento("2027-01-01", 10)], 2).map((m) => m.competencia)).toEqual([
      "2026-12-01",
      "2027-01-01",
    ]);
  });

  it("sem lançamento, sem meses", () => {
    expect(lancadoPorMes([])).toEqual([]);
  });
});

describe("quadroPorFuncao", () => {
  const pessoa = (pessoa_id: string, funcao: string) => ({ pessoa_id, funcao }) as PessoaDoQuadro;

  it("conta pessoa distinta por função, da maior para a menor", () => {
    expect(
      quadroPorFuncao([pessoa("a", "Visitador"), pessoa("b", "Visitador"), pessoa("a", "Visitador"), pessoa("c", "Atendente")]),
    ).toEqual([
      { rotulo: "Visitador", quantidade: 2 },
      { rotulo: "Atendente", quantidade: 1 },
    ]);
  });
});

describe("pedidosPorGrupo", () => {
  const pedido = (situacao: PedidoDaEmpresa["situacao"]) => ({ situacao }) as PedidoDaEmpresa;

  it("agrupa toda situação, na ordem fixa", () => {
    expect(
      pedidosPorGrupo([pedido("aberta"), pedido("em_analise"), pedido("concluida"), pedido("aprovada"), pedido("cancelada")]),
    ).toEqual([
      { grupo: "andamento", quantidade: 2 },
      { grupo: "atendidos", quantidade: 2 },
      { grupo: "encerrados", quantidade: 1 },
    ]);
  });
});
