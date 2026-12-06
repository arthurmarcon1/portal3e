import type { LancamentoDoEscopo } from "@/features/alimentacoes/resumo";
import type { PessoaDoQuadro } from "@/features/contratante/quadro";

import type { PedidoDaEmpresa } from "./pedidos";

/**
 * Contas dos gráficos do início da empresa. Puro, sem banco: tudo sai do que
 * as funções de 0033 já devolvem à empresa (lançamentos conferidos, quadro e
 * pedidos do escopo). Nada de custo nem margem da 3e (docs/06, 2026-11-27).
 */

/** Entradas e saídas do mês, lado a lado — nunca somadas (0038). */
export type ValorDoMes = { competencia: string; entradas: number; saidas: number };

/**
 * Os `quantos` meses que terminam na competência mais recente, do mais antigo
 * para o mais novo. Mês sem lançamento entra com zero — senão a barra some e
 * o eixo do tempo mente.
 */
export function lancadoPorMes(lancamentos: readonly LancamentoDoEscopo[], quantos = 6): ValorDoMes[] {
  if (lancamentos.length === 0) return [];
  const somas = new Map<string, { entradas: number; saidas: number }>();
  for (const l of lancamentos) {
    const atual = somas.get(l.competencia) ?? { entradas: 0, saidas: 0 };
    if (l.natureza === "receita") atual.entradas = centavos(atual.entradas, l.valor);
    else atual.saidas = centavos(atual.saidas, l.valor);
    somas.set(l.competencia, atual);
  }

  const ultima = [...somas.keys()].sort().at(-1)!;
  const [ano, mes] = ultima.split("-").map(Number);
  const meses: ValorDoMes[] = [];
  for (let i = quantos - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(ano, mes - 1 - i, 1));
    const competencia = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
    meses.push({ competencia, ...(somas.get(competencia) ?? { entradas: 0, saidas: 0 }) });
  }
  return meses;
}

export type Contagem = { rotulo: string; quantidade: number };

/** Pessoas distintas por função, da mais numerosa para a menos. */
export function quadroPorFuncao(quadro: readonly PessoaDoQuadro[]): Contagem[] {
  const pessoas = new Map<string, Set<string>>();
  for (const q of quadro) {
    const funcao = q.funcao?.trim() || "Sem função";
    pessoas.set(funcao, (pessoas.get(funcao) ?? new Set()).add(q.pessoa_id));
  }
  return [...pessoas]
    .map(([rotulo, ids]) => ({ rotulo, quantidade: ids.size }))
    .sort((a, b) => b.quantidade - a.quantidade || a.rotulo.localeCompare(b.rotulo, "pt-BR"));
}

export type GrupoDePedido = "andamento" | "atendidos" | "encerrados";

const GRUPO: Record<PedidoDaEmpresa["situacao"], GrupoDePedido> = {
  aberta: "andamento",
  em_analise: "andamento",
  pendente_solicitante: "andamento",
  aprovada: "atendidos",
  concluida: "atendidos",
  recusada: "encerrados",
  cancelada: "encerrados",
};

export const ROTULO_DO_GRUPO: Record<GrupoDePedido, string> = {
  andamento: "Em andamento",
  atendidos: "Atendidos",
  encerrados: "Recusados ou cancelados",
};

/** Pedidos em três grupos, sempre na mesma ordem (a legenda não pula de lugar). */
export function pedidosPorGrupo(pedidos: readonly PedidoDaEmpresa[]): { grupo: GrupoDePedido; quantidade: number }[] {
  const conta: Record<GrupoDePedido, number> = { andamento: 0, atendidos: 0, encerrados: 0 };
  for (const p of pedidos) conta[GRUPO[p.situacao]] += 1;
  return (Object.keys(conta) as GrupoDePedido[]).map((grupo) => ({ grupo, quantidade: conta[grupo] }));
}

// Centavos inteiros, como em alimentacoes/resumo.ts.
function centavos(a: number, b: number): number {
  return Math.round(a * 100 + b * 100) / 100;
}
