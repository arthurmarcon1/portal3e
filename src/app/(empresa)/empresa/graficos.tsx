import Link from "next/link";
import { BarChart3, ClipboardList, PieChart, Users } from "lucide-react";

import { CabecalhoDeCard } from "@/components/cabecalho-de-card";
import { topoRedondo } from "@/components/conecta/folha-de-pagamento";
import { Rosca, type Fatia } from "@/components/rosca";
import { rotuloDoMes, totaisPorRubrica, type LancamentoDoEscopo } from "@/features/alimentacoes/resumo";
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

const COR_BARRA = "#2563eb";
/**
 * Categóricas, na ordem em que as fatias aparecem; o resto vira "Outras".
 * Matizes bem separados (azul, verde-água, violeta, laranja, rosa) para que
 * fatia vizinha nunca pareça a mesma cor — feedback de 2026-12-04.
 */
const CORES = ["#1d4ed8", "#0f766e", "#7c3aed", "#c2410c", "#be185d"];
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

/** Lançado por mês: uma coluna por mês, com o valor escrito em cima. */
export function LancadoPorMes({ meses, atual }: { meses: ValorDoMes[]; atual: string | undefined }) {
  const topo = topoRedondo(Math.max(...meses.map((m) => m.total), 0));
  const altura = (v: number) => (topo > 0 ? `${Math.max((v / topo) * 100, v > 0 ? 2 : 0)}%` : "0%");

  return (
    <section aria-labelledby="lancado-por-mes" className="superficie grid content-start gap-5 p-6">
      <CabecalhoDeCard
        id="lancado-por-mes"
        titulo="Lançado por mês"
        subtitulo="lançamentos conferidos dos seus contratos"
        icone={BarChart3}
        tom="verde"
      />
      {meses.length === 0 ? (
        <p className="py-10 text-center text-sm text-texto-suave">O gráfico aparece com o primeiro lançamento conferido.</p>
      ) : (
        <div>
          {/* Linhas de guia em números redondos; o respiro de cima é do valor da coluna mais alta. */}
          <div className="relative mt-6 h-48">
            {[1, 0.5, 0].map((f) => (
              <div
                key={f}
                aria-hidden
                className="absolute inset-x-0 flex items-center gap-2"
                style={{ bottom: `${f * 100}%`, transform: "translateY(50%)" }}
              >
                <span className="w-14 shrink-0 text-right text-xs text-texto-suave tabular-nums">
                  {f === 0 ? "0" : reaisCurtos(topo * f)}
                </span>
                <span className={cn("h-px flex-1", f === 0 ? "bg-borda-superficie" : "border-t border-dashed border-borda")} />
              </div>
            ))}
            <ul className="absolute inset-y-0 right-0 left-16 flex items-end justify-around gap-3">
              {meses.map((m) => (
                <li key={m.competencia} className="flex h-full flex-1 flex-col items-center justify-end">
                  <span className="sr-only">
                    {rotuloDoMes(m.competencia)}: {formatarReais(m.total)}
                  </span>
                  <span
                    aria-hidden
                    className="relative w-full max-w-14 rounded-t-[4px]"
                    style={{ height: altura(m.total), backgroundColor: COR_BARRA }}
                  >
                    {m.total > 0 ? (
                      <span
                        className={cn(
                          "absolute -top-6 left-1/2 -translate-x-1/2 text-xs whitespace-nowrap tabular-nums",
                          m.competencia === atual ? "font-semibold text-texto" : "text-texto-suave",
                        )}
                      >
                        {reaisCurtos(m.total)}
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <ul aria-hidden className="mt-2 ml-16 flex justify-around gap-3 text-xs text-texto-suave">
            {meses.map((m) => (
              <li key={m.competencia} className={cn("flex-1 text-center", m.competencia === atual && "font-semibold text-texto")}>
                {mesCurto(m.competencia)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Para onde foi o mês, por rubrica. */
export function RubricasDoMes({ lancamentos, mes }: { lancamentos: LancamentoDoEscopo[]; mes: string | undefined }) {
  // A folha tem cartão próprio, em quatro partes: aqui ela entra numa fatia só.
  const rubricas = totaisPorRubrica(
    lancamentos.map((l) => (l.rubrica_chave.startsWith("folha_") ? { ...l, rubrica: "Folha de pagamento" } : l)),
  );
  const principais = rubricas.slice(0, CORES.length);
  const resto = rubricas.slice(CORES.length).reduce((s, r) => s + r.total, 0);
  const fatias: Fatia[] = principais.map((r, i) => ({ chave: r.rubrica, rotulo: r.rubrica, valor: r.total, cor: CORES[i] }));
  if (resto > 0) fatias.push({ chave: "outras", rotulo: "Outras", valor: resto, cor: COR_OUTRAS });
  const total = rubricas.reduce((s, r) => s + r.total, 0);

  return (
    <section aria-labelledby="por-rubrica" className="superficie grid content-start gap-5 p-6">
      <CabecalhoDeCard
        id="por-rubrica"
        titulo="Por rubrica"
        subtitulo={mes ? rotuloDoMes(mes) : "nenhum mês ainda"}
        icone={PieChart}
        tom="azul"
      />
      {fatias.length === 0 ? (
        <p className="py-10 text-center text-sm text-texto-suave">A rosca aparece com o primeiro lançamento conferido.</p>
      ) : (
        <>
          <Rosca
            fatias={fatias}
            centro={reaisCurtos(total)}
            legendaCentro="no mês"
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
                    style={{ width: `${(f.quantidade / maior) * 100}%`, backgroundColor: CORES[2] }}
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
