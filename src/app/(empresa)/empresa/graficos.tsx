import Link from "next/link";
import { BarChart3, ClipboardList, PieChart, Users } from "lucide-react";

import { CabecalhoDeCard } from "@/components/cabecalho-de-card";
import { Rosca, type Fatia } from "@/components/rosca";
import {
  entradas,
  principaisEOutras,
  rotuloDoMes,
  saidas,
  totaisPorRubrica,
  type LancamentoDoEscopo,
} from "@/features/alimentacoes/resumo";
import { ROTULO_DO_GRUPO, type Contagem, type GrupoDePedido, type ValorDoMes } from "@/features/empresa/painel";
import { formatarReais } from "@/features/financeiro/painel";
import { cn } from "@/lib/utils";

/**
 * Os gráficos do início da empresa, no desenho dos cartões do admin. Nada
 * aqui consulta o banco: tudo chega pronto de `features/empresa/painel.ts`.
 *
 * Regras de docs/04: número escrito junto de toda marca, sem gradiente, sem
 * animação, cor nunca sozinha (toda cor tem legenda com rótulo e valor).
 * Cores com 3:1 sobre o branco.
 */

/** Entrada em verde, saída em laranja — sempre com a legenda escrita ao lado. 5.0 e 5.2 no branco. */
const COR_ENTRADA = "#15803d";
const COR_SAIDA = "#c2410c";
/**
 * Categóricas das roscas, na ordem em que as fatias aparecem; o resto vira
 * "Outras". NÃO reusam as cores do cartão da folha (azuis, ciano, âmbar,
 * violeta — folha-de-pagamento.tsx), que fica na mesma página: azul ali é
 * "Salários", e não pode ser outra coisa aqui (teste de 2026-12-06).
 * Saídas: verde-água, rosa, marrom, fúcsia, vermelho, grafite, ferrugem e
 * oliva — todas acima de 5:1 no branco. Oito: são as 8 maiores rubricas, o
 * resto vira "Outras" (plano com 32 contas, roadmap Bica).
 */
const CORES = ["#0f766e", "#be185d", "#78350f", "#a21caf", "#b91c1c", "#1f2937", "#9a3412", "#4d7c0f"];
/** Entradas (venda de gado, de grãos): verdes — 5.0, 7.7 e 7.4 no branco. */
const CORES_ENTRADA = ["#15803d", "#065f46", "#3f6212"];
const COR_OUTRAS = "#6b7280";
const CORES_PEDIDO: Record<GrupoDePedido, string> = {
  andamento: "#b45309",
  atendidos: "#15803d",
  encerrados: "#6b7280",
};

const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const mesCurto = (iso: string) => MESES_CURTOS[Number(iso.slice(5, 7)) - 1];

/** "R$ 40 mil", "R$ 2,5 mil", "R$ 380". */
function reaisCurtos(valor: number): string {
  if (Math.abs(valor) >= 1000) return `R$ ${(valor / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return `R$ ${Math.round(valor).toLocaleString("pt-BR")}`;
}

/**
 * Entradas e saídas por mês, em barras deitadas: um par por mês, o valor
 * escrito ao lado de cada barra. Deitadas porque o valor cabe sempre — em
 * pé, dois rótulos por mês se atropelam no cartão de meia largura.
 */
export function LancadoPorMes({ meses, atual }: { meses: ValorDoMes[]; atual: string | undefined }) {
  const maior = Math.max(...meses.flatMap((m) => [m.entradas, m.saidas]), 0);
  const largura = (v: number) => (maior > 0 ? `${Math.max((v / maior) * 100, v > 0 ? 1 : 0)}%` : "0%");

  return (
    <section aria-labelledby="lancado-por-mes" className="superficie grid content-start gap-5 p-6">
      <CabecalhoDeCard
        id="lancado-por-mes"
        titulo="Entradas e saídas por mês"
        subtitulo="lançamentos conferidos dos seus contratos"
        icone={BarChart3}
        tom="verde"
      />
      {meses.length === 0 ? (
        <p className="py-10 text-center text-sm text-texto-suave">O gráfico aparece com o primeiro lançamento conferido.</p>
      ) : (
        <>
          <ul aria-hidden className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-texto-suave">
            <li className="flex items-center gap-2">
              <span className="size-2.5 rounded-full" style={{ backgroundColor: COR_ENTRADA }} />
              Entradas
            </li>
            <li className="flex items-center gap-2">
              <span className="size-2.5 rounded-full" style={{ backgroundColor: COR_SAIDA }} />
              Saídas
            </li>
          </ul>
          <ul className="grid gap-3">
            {meses.map((m) => (
              <li key={m.competencia} className="grid grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-x-3">
                <span className="sr-only">
                  {rotuloDoMes(m.competencia)}: entradas {formatarReais(m.entradas)}, saídas {formatarReais(m.saidas)}
                </span>
                <span
                  aria-hidden
                  className={cn("text-sm text-texto-suave", m.competencia === atual && "font-semibold text-texto")}
                >
                  {mesCurto(m.competencia)}
                </span>
                <span aria-hidden className="grid gap-1">
                  {[
                    { valor: m.entradas, cor: COR_ENTRADA },
                    { valor: m.saidas, cor: COR_SAIDA },
                  ].map((barra, i) => (
                    <span key={i} className="flex items-center gap-2">
                      <span className="h-3.5 rounded-r-[3px]" style={{ width: largura(barra.valor), backgroundColor: barra.cor }} />
                      <span
                        className={cn(
                          "shrink-0 text-xs whitespace-nowrap tabular-nums",
                          m.competencia === atual ? "font-semibold text-texto" : "text-texto-suave",
                        )}
                      >
                        {reaisCurtos(barra.valor)}
                      </span>
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/**
 * Para onde foi (saídas) ou de onde veio (entradas) o mês, por rubrica. Uma
 * rosca por natureza: venda de gado não divide pizza com combustível (0038).
 */
export function RubricasDoMes({
  lancamentos,
  mes,
  natureza,
}: {
  lancamentos: LancamentoDoEscopo[];
  mes: string | undefined;
  natureza: "receita" | "despesa";
}) {
  const ehEntrada = natureza === "receita";
  const cores = ehEntrada ? CORES_ENTRADA : CORES;
  // A folha tem cartão próprio, em partes: aqui ela entra numa fatia só.
  const rubricas = totaisPorRubrica(
    (ehEntrada ? entradas(lancamentos) : saidas(lancamentos)).map((l) =>
      l.rubrica_chave.startsWith("folha_") ? { ...l, rubrica: "Folha de pagamento" } : l,
    ),
  );
  const { principais, outras } = principaisEOutras(rubricas, cores.length);
  const fatias: Fatia[] = principais.map((r, i) => ({ chave: r.rubrica, rotulo: r.rubrica, valor: r.total, cor: cores[i] ?? COR_OUTRAS }));
  if (outras && outras.total > 0) {
    fatias.push({ chave: "outras", rotulo: `Outras (${outras.rubricas})`, valor: outras.total, cor: COR_OUTRAS });
  }
  const total = rubricas.reduce((s, r) => s + r.total, 0);
  const id = ehEntrada ? "de-onde-veio" : "para-onde-foi";

  return (
    <section aria-labelledby={id} className="superficie grid content-start gap-5 p-6">
      <CabecalhoDeCard
        id={id}
        titulo={ehEntrada ? "De onde veio" : "Para onde foi"}
        subtitulo={`${ehEntrada ? "entradas" : "saídas"} · ${mes ? rotuloDoMes(mes) : "nenhum mês ainda"}`}
        icone={PieChart}
        tom={ehEntrada ? "verde" : "ambar"}
      />
      {fatias.length === 0 ? (
        <p className="py-10 text-center text-sm text-texto-suave">
          {ehEntrada ? "Nenhuma entrada lançada no mês." : "Nenhuma saída lançada no mês."}
        </p>
      ) : (
        <>
          <Rosca
            fatias={fatias}
            centro={reaisCurtos(total)}
            legendaCentro={ehEntrada ? "entrou" : "saiu"}
            rotuloAcessivel={`${mes ? rotuloDoMes(mes) : ""}: ${fatias.map((f) => `${f.rotulo} ${formatarReais(f.valor)}`).join("; ")}`}
            formatar={formatarReais}
          />
          <Link href={mes ? `/empresa/lancamentos?mes=${mes}` : "/empresa/lancamentos"} className="border-t border-borda pt-4 text-sm font-medium hover:underline">
            Ver os lançamentos do mês
          </Link>
        </>
      )}
    </section>
  );
}

/** Quantas pessoas em cada função, em barras horizontais com o número ao lado. */
export function QuadroPorFuncao({ funcoes }: { funcoes: Contagem[] }) {
  const maior = Math.max(...funcoes.map((f) => f.quantidade), 1);
  const total = funcoes.reduce((s, f) => s + f.quantidade, 0);

  return (
    <section aria-labelledby="quadro-por-funcao" className="superficie grid content-start gap-5 p-6">
      <CabecalhoDeCard
        id="quadro-por-funcao"
        titulo="Quadro por função"
        subtitulo={total === 1 ? "1 pessoa alocada" : `${total} pessoas alocadas`}
        icone={Users}
        tom="roxo"
      />
      {funcoes.length === 0 ? (
        <p className="py-10 text-center text-sm text-texto-suave">Ninguém alocado nos seus contratos hoje.</p>
      ) : (
        <>
          <ul className="grid gap-3">
            {funcoes.map((f) => (
              <li key={f.rotulo} className="grid gap-1">
                <span className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate">{f.rotulo}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{f.quantidade}</span>
                </span>
                <span aria-hidden className="h-2.5 overflow-hidden rounded-sm bg-fundo-alt">
                  <span
                    className="block h-full rounded-sm"
                    style={{ width: `${(f.quantidade / maior) * 100}%`, backgroundColor: CORES[0] }}
                  />
                </span>
              </li>
            ))}
          </ul>
          <Link href="/empresa/quadro" className="border-t border-borda pt-4 text-sm font-medium hover:underline">
            Ver o quadro
          </Link>
        </>
      )}
    </section>
  );
}

/** Situação dos pedidos, em três grupos. */
export function PedidosPorSituacao({ grupos }: { grupos: { grupo: GrupoDePedido; quantidade: number }[] }) {
  const total = grupos.reduce((s, g) => s + g.quantidade, 0);
  const fatias: Fatia[] = grupos.map((g) => ({
    chave: g.grupo,
    rotulo: ROTULO_DO_GRUPO[g.grupo],
    valor: g.quantidade,
    cor: CORES_PEDIDO[g.grupo],
  }));

  return (
    <section aria-labelledby="pedidos-por-situacao" className="superficie grid content-start gap-5 p-6">
      <CabecalhoDeCard
        id="pedidos-por-situacao"
        titulo="Pedidos"
        subtitulo="férias, afastamentos e demais pedidos do pessoal"
        icone={ClipboardList}
        tom="ambar"
      />
      {total === 0 ? (
        <p className="py-10 text-center text-sm text-texto-suave">Nenhum pedido do pessoal dos seus contratos.</p>
      ) : (
        <>
          <Rosca
            fatias={fatias}
            centro={String(total)}
            legendaCentro={total === 1 ? "pedido" : "pedidos"}
            rotuloAcessivel={fatias.map((f) => `${f.rotulo}: ${f.valor}`).join("; ")}
          />
          <Link href="/empresa/pedidos" className="border-t border-borda pt-4 text-sm font-medium hover:underline">
            Ver os pedidos
          </Link>
        </>
      )}
    </section>
  );
}
