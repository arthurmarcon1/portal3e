/**
 * A primeira tela da empresa (pedido de 2026-12-18): quem abre o Portal
 * sozinho, por um link, precisa ver o cliente de verdade, o ano inteiro e
 * uma frase ao lado de cada número. Nada aqui calcula valor novo: escolhe o
 * que mostrar e diz o que é. Os valores dos achados saem dos dados, nunca
 * do código — o repositório não leva número da planilha do cliente.
 */

import { balanco, type LancamentoDoEscopo } from "@/features/alimentacoes/resumo";
import { porConta, saldosDoMes, type MovimentoDaConta } from "@/features/alimentacoes/visao";
import { formatarReais } from "@/features/financeiro/painel";

/**
 * O cliente em destaque: o contrato que não é de demonstração e tem mais
 * lançamentos. Sem nenhum, `null` — a tela não inventa destaque.
 */
export function contratoEmDestaque(
  movimento: readonly LancamentoDoEscopo[],
  contratosDeDemonstracao: ReadonlySet<string>,
): string | null {
  const contagem = new Map<string, number>();
  for (const l of movimento) {
    if (contratosDeDemonstracao.has(l.contrato_id)) continue;
    contagem.set(l.contrato_id, (contagem.get(l.contrato_id) ?? 0) + 1);
  }
  let melhor: string | null = null;
  for (const [contrato, n] of contagem) if (melhor === null || n > contagem.get(melhor)!) melhor = contrato;
  return melhor;
}

/** "1,4 milhão", "286 mil", "388" — o tamanho do número em palavras, sem centavos. */
export function emPalavras(valor: number): string {
  const v = Math.abs(valor);
  if (v >= 1_000_000) {
    const milhoes = (v / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
    return `R$ ${milhoes} ${v >= 2_000_000 ? "milhões" : "milhão"}`;
  }
  if (v >= 1_000) return `R$ ${Math.round(v / 1_000).toLocaleString("pt-BR")} mil`;
  return `R$ ${Math.round(v).toLocaleString("pt-BR")}`;
}

/** Valor da barra do gráfico, em mil, sem unidade (a legenda diz "em R$ mil"). */
export function emMil(valor: number): string {
  if (valor === 0) return "0";
  const mil = valor / 1_000;
  return Math.abs(mil) < 1 ? "<1" : Math.round(mil).toLocaleString("pt-BR");
}

export type NumeroComFrase = { rotulo: string; valor: number; frase: string };

/**
 * Entradas, saídas e resultado do ano, cada um com a frase que diz o que é.
 * O resultado diz se é bom ou ruim pelo tamanho em relação ao que entrou:
 * até 2% para um lado ou outro, o ano empatou.
 */
export function oAnoEmTresNumeros(lancamentos: readonly LancamentoDoEscopo[], ano: number, cliente: string): NumeroComFrase[] {
  const doAno = lancamentos.filter((l) => l.competencia.startsWith(`${ano}-`));
  const b = balanco(doAno);
  const maiores = porConta(doAno.filter((l) => l.natureza === "despesa"))
    .slice(0, 3)
    .map((c) => c.nome.toLocaleLowerCase("pt-BR"));
  const deOndeVeio = porConta(doAno.filter((l) => l.natureza === "receita"))[0]?.nome.toLocaleLowerCase("pt-BR");

  return [
    {
      rotulo: `Entrou em ${ano}`,
      valor: b.entradas,
      frase:
        `Todo o dinheiro que entrou nas contas da ${cliente} no ano` +
        (deOndeVeio ? `, a maior parte de ${deOndeVeio}` : "") +
        ". Dinheiro que só passou de uma conta para outra não conta aqui.",
    },
    {
      rotulo: `Saiu em ${ano}`,
      valor: b.saidas,
      frase:
        "Tudo o que foi pago no ano" +
        (maiores.length ? `; o que mais pesou foi ${juntar(maiores)}` : "") +
        ".",
    },
    { rotulo: "Resultado do ano", valor: b.resultado, frase: fraseDoResultado(b.entradas, b.resultado) },
  ];
}

export function fraseDoResultado(entradas: number, resultado: number): string {
  if (entradas <= 0) return resultado < 0 ? "Só houve saída no período: ainda não entrou nada." : "Ainda não há movimento no período.";
  const parte = Math.abs(resultado) / entradas;
  const porcento = (parte * 100).toLocaleString("pt-BR", { maximumFractionDigits: parte < 0.1 ? 1 : 0 });
  if (parte <= 0.02) {
    return `O ano praticamente empatou: ${resultado < 0 ? "saiu" : "entrou"} ${emPalavras(resultado)} a mais, ${porcento}% do que entrou.`;
  }
  return resultado < 0
    ? `Saiu ${emPalavras(resultado)} a mais do que entrou (${porcento}% das entradas): o ano fechou no vermelho.`
    : `Entrou ${emPalavras(resultado)} a mais do que saiu (${porcento}% das entradas): o ano deu sobra.`;
}

function juntar(itens: string[]): string {
  return itens.length <= 1 ? (itens[0] ?? "") : `${itens.slice(0, -1).join(", ")} e ${itens.at(-1)}`;
}

// ---------------------------------------------------------------------
// Os achados
// ---------------------------------------------------------------------

/** Quanto passou de uma conta para outra no ano (contado uma vez, pelo lado de onde saiu). */
export function transferidoNoAno(contas: readonly MovimentoDaConta[], ano: number): number {
  const soma = contas
    .filter((c) => c.competencia.startsWith(`${ano}-`))
    .reduce((t, c) => t + Number(c.transferencias_saida), 0);
  return Math.round(soma * 100) / 100;
}

export type MesQueNaoFecha = { competencia: string; conta: string; calculado: number; informado: number; diferenca: number };

/**
 * Mês em que o saldo calculado de uma conta não chega à abertura informada
 * do mês seguinte (o extrato): é o que impede o fechamento (0050). A mesma
 * conta da tela de saldos, `saldosDoMes()`.
 */
export function mesesQueNaoFecham(contas: readonly MovimentoDaConta[]): MesQueNaoFecha[] {
  const meses = [...new Set(contas.map((c) => c.competencia))].sort();
  const achados: MesQueNaoFecha[] = [];
  for (const mes of meses) {
    const seguinte = proximoMes(mes);
    for (const s of saldosDoMes(contas, mes)) {
      const informada = contas.find((c) => c.conta_id === s.conta_id && c.competencia === seguinte && c.saldo_abertura !== null);
      if (!informada || s.fechamento === null) continue;
      const diferenca = Math.round(s.fechamento * 100 - Number(informada.saldo_abertura) * 100) / 100;
      if (diferenca !== 0) {
        achados.push({ competencia: mes, conta: s.conta, calculado: s.fechamento, informado: Number(informada.saldo_abertura), diferenca });
      }
    }
  }
  return achados;
}

function proximoMes(competencia: string): string {
  const [a, m] = competencia.split("-").map(Number);
  return m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, "0")}-01`;
}

/** Diferença escrita para gente: "R$ 388,00 a mais no calculado". */
export function fraseDaDiferenca(m: MesQueNaoFecha): string {
  return `${formatarReais(Math.abs(m.diferenca))} ${m.diferenca > 0 ? "a mais" : "a menos"} do que o extrato`;
}
