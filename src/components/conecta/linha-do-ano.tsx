import Link from "next/link";

import { classeDoResultado } from "@/components/conecta/balanco-do-mes";
import { rotuloCurtoDoMes, rotuloDoMes, type LancamentoDoEscopo } from "@/features/alimentacoes/resumo";
import { anosComLancamento, linhaDoAno } from "@/features/alimentacoes/visao";
import { formatarReais } from "@/features/financeiro/painel";
import { cn } from "@/lib/utils";

const inteiro = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/**
 * O ano do cliente em uma linha: doze meses lado a lado, cada um com entrada,
 * saída e resultado, e o acumulado no fim. Na pecuária a receita vem em
 * poucos meses e o custo em todos — um mês sozinho engana; é aqui que se vê
 * se o ano fecha.
 *
 * Os valores vão sem centavos para caberem doze colunas; o valor exato está
 * no `title` de cada célula e no detalhe do mês, que abre ao clicar.
 */
export function LinhaDoAno({
  lancamentos,
  mes,
  ano: anoPedido,
  link,
}: {
  /** O movimento do contrato (sem o custo da empresa para atender). */
  lancamentos: readonly LancamentoDoEscopo[];
  /** O mês escolhido; o ano mostrado é o dele. Sem mês, nenhum fica marcado e vale `ano`. */
  mes?: string;
  /** O ano mostrado quando não há mês escolhido (a visão de entrada é o ano). */
  ano?: number;
  /** O endereço da própria tela com outro `?mes=`. */
  link: (mes: string) => string;
}) {
  const ano = mes ? Number(mes.slice(0, 4)) : (anoPedido ?? new Date().getFullYear());
  const { meses, ano: total } = linhaDoAno(lancamentos, ano);
  const anos = anosComLancamento(lancamentos);

  const valor = (v: number, vazio: boolean) =>
    vazio ? <span className="text-texto-suave">—</span> : <span title={formatarReais(v)}>{inteiro.format(v)}</span>;

  return (
    <section className="superficie">
      <h2 className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-borda px-5 py-3 text-base font-semibold">
        <span>O ano de {ano}</span>
        <span className="flex flex-wrap items-center gap-2 text-sm font-normal text-texto-suave">
          em R$, sem centavos · clique no mês para abrir
          {anos.length > 1
            ? anos
                .filter((a) => a !== ano)
                .map((a) => (
                  <Link key={a} href={link(ultimoMesComLancamento(lancamentos, a))} className="underline hover:text-texto">
                    ver {a}
                  </Link>
                ))
            : null}
        </span>
      </h2>
      {/* Celular: um mês por linha — doze colunas não cabem, e rolar de lado
          esconde o mês escolhido. */}
      <table className="w-full text-sm tabular-nums md:hidden">
        <thead>
          <tr className="text-texto-suave">
            <th scope="col" className="px-3 py-2 text-left font-normal">
              Mês
            </th>
            <th scope="col" className="px-2 py-2 text-right font-normal">
              Entradas
            </th>
            <th scope="col" className="px-2 py-2 text-right font-normal">
              Saídas
            </th>
            <th scope="col" className="px-3 py-2 text-right font-normal">
              Resultado
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-borda">
          {meses.map((m) => (
            <tr key={m.competencia} className={cn(m.competencia === mes && "bg-fundo-alt font-medium")}>
              <th scope="row" className="px-1 py-0 text-left font-normal">
                <Link
                  href={link(m.competencia)}
                  aria-label={rotuloDoMes(m.competencia)}
                  aria-current={m.competencia === mes ? "true" : undefined}
                  className="inline-flex min-h-11 items-center rounded-md px-2 underline-offset-2 hover:underline"
                >
                  {rotuloCurtoDoMes(m.competencia).slice(0, 3)}
                </Link>
              </th>
              <td className="px-2 py-2 text-right">{valor(m.entradas, m.lancamentos === 0)}</td>
              <td className="px-2 py-2 text-right">{valor(m.saidas, m.lancamentos === 0)}</td>
              <td className={cn("px-3 py-2 text-right", classeDoResultado(m.resultado))}>{valor(m.resultado, m.lancamentos === 0)}</td>
            </tr>
          ))}
          <tr className="border-t-2 border-borda font-medium">
            <th scope="row" className="px-3 py-2 text-left">
              Ano
            </th>
            <td className="px-2 py-2 text-right">{valor(total.entradas, total.lancamentos === 0)}</td>
            <td className="px-2 py-2 text-right">{valor(total.saidas, total.lancamentos === 0)}</td>
            <td className={cn("px-3 py-2 text-right", classeDoResultado(total.resultado))}>
              {valor(total.resultado, total.lancamentos === 0)}
            </td>
          </tr>
        </tbody>
      </table>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[960px] text-sm tabular-nums">
          <thead>
            <tr className="text-texto-suave">
              <th scope="col" className="sticky left-0 bg-fundo px-3 py-2 text-left font-normal">
                <span className="sr-only">Linha</span>
              </th>
              {meses.map((m) => (
                <th key={m.competencia} scope="col" className="px-1 py-1 text-right font-normal">
                  <Link
                    href={link(m.competencia)}
                    aria-label={rotuloDoMes(m.competencia)}
                    aria-current={m.competencia === mes ? "true" : undefined}
                    className={cn(
                      "inline-flex min-h-11 w-full items-center justify-end rounded-md px-1",
                      m.competencia === mes ? "bg-fundo-alt font-medium text-texto" : "hover:bg-fundo-hover hover:text-texto",
                    )}
                  >
                    {rotuloCurtoDoMes(m.competencia).slice(0, 3)}
                  </Link>
                </th>
              ))}
              <th scope="col" className="border-l border-borda whitespace-nowrap px-3 py-2 text-right font-medium text-texto">
                Ano
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borda">
            <tr>
              <th scope="row" className="sticky left-0 bg-fundo px-3 py-2 text-left font-normal">
                Entradas
              </th>
              {meses.map((m) => (
                <td key={m.competencia} className={cn("px-2 py-2 text-right", m.competencia === mes && "bg-fundo-alt")}>
                  {valor(m.entradas, m.lancamentos === 0)}
                </td>
              ))}
              <td className="border-l border-borda whitespace-nowrap px-3 py-2 text-right">{valor(total.entradas, total.lancamentos === 0)}</td>
            </tr>
            <tr>
              <th scope="row" className="sticky left-0 bg-fundo px-3 py-2 text-left font-normal">
                Saídas
              </th>
              {meses.map((m) => (
                <td key={m.competencia} className={cn("px-2 py-2 text-right", m.competencia === mes && "bg-fundo-alt")}>
                  {valor(m.saidas, m.lancamentos === 0)}
                </td>
              ))}
              <td className="border-l border-borda whitespace-nowrap px-3 py-2 text-right">{valor(total.saidas, total.lancamentos === 0)}</td>
            </tr>
            <tr className="font-medium">
              <th scope="row" className="sticky left-0 bg-fundo px-3 py-2 text-left">
                Resultado
              </th>
              {meses.map((m) => (
                <td
                  key={m.competencia}
                  className={cn("px-2 py-2 text-right", m.competencia === mes && "bg-fundo-alt", classeDoResultado(m.resultado))}
                >
                  {valor(m.resultado, m.lancamentos === 0)}
                </td>
              ))}
              <td className={cn("border-l border-borda whitespace-nowrap px-3 py-2 text-right", classeDoResultado(total.resultado))}>
                {valor(total.resultado, total.lancamentos === 0)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ultimoMesComLancamento(lancamentos: readonly LancamentoDoEscopo[], ano: number): string {
  return (
    lancamentos
      .map((l) => l.competencia)
      .filter((c) => c.startsWith(`${ano}-`))
      .sort()
      .at(-1) ?? `${ano}-12-01`
  );
}
