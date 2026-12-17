import Link from "next/link";

import { classeDoResultado } from "@/components/conecta/balanco-do-mes";
import { entradas, rotuloDoMes, saidas, type LancamentoDoEscopo } from "@/features/alimentacoes/resumo";
import { propriedadeContraPropriedade, type LinhaDaComparacao } from "@/features/alimentacoes/visao";
import { formatarReais } from "@/features/financeiro/painel";
import { cn } from "@/lib/utils";

/**
 * As propriedades do contrato lado a lado, com as mesmas contas: qual delas
 * pesa mais em cada conta, no mês ou no ano. Entradas, saídas e o resultado
 * de cada uma. O lançamento sem propriedade (frete entre as duas) fica na
 * coluna própria — ratear seria inventar regra.
 */
export function PropriedadeContraPropriedade({
  lancamentos,
  mes,
  periodo,
  hrefPeriodo,
  hrefConta,
}: {
  /** O movimento do contrato, todos os meses (o recorte do período é daqui). */
  lancamentos: readonly LancamentoDoEscopo[];
  mes: string;
  periodo: "mes" | "ano";
  hrefPeriodo: (p: "mes" | "ano") => string;
  /** Abre a conta no mês (só no período do mês). */
  hrefConta: (chave: string) => string;
}) {
  const ano = mes.slice(0, 4);
  const doPeriodo = lancamentos.filter((l) => (periodo === "mes" ? l.competencia === mes : l.competencia.startsWith(`${ano}-`)));
  const sai = propriedadeContraPropriedade(saidas(doPeriodo));
  const entra = propriedadeContraPropriedade(entradas(doPeriodo));
  // As mesmas colunas nas duas partes, mesmo que uma propriedade só tenha saída.
  const colunas = [...new Map([...sai.colunas, ...entra.colunas].map((c) => [c.id, c])).values()].sort((a, b) =>
    a.id === "" ? 1 : b.id === "" ? -1 : a.nome.localeCompare(b.nome, "pt-BR"),
  );
  if (colunas.filter((c) => c.id !== "").length < 2) return null;

  const celula = (linha: LinhaDaComparacao, id: string) => {
    const v = linha.valores[id];
    if (!v) return <span className="text-texto-suave">—</span>;
    const parte = linha.total ? Math.round((v / linha.total) * 100) : 0;
    const maior = Math.max(...colunas.map((c) => linha.valores[c.id] ?? 0)) === v;
    return (
      <>
        <span className={cn(maior && colunas.length > 1 && "font-medium")}>{formatarReais(v)}</span>
        <span className="block text-xs text-texto-suave">{parte}%</span>
      </>
    );
  };

  const parte = (titulo: string, r: ReturnType<typeof propriedadeContraPropriedade>) => (
    <tbody className="divide-y divide-borda">
      <tr className="bg-fundo-alt">
        <th scope="rowgroup" colSpan={colunas.length + 2} className="px-5 py-2 text-left font-semibold">
          {titulo}
        </th>
      </tr>
      {r.linhas.length === 0 ? (
        <tr>
          <td colSpan={colunas.length + 2} className="px-5 py-3 text-texto-suave">
            Nada no período.
          </td>
        </tr>
      ) : (
        r.linhas.map((l) => (
          <tr key={l.chave}>
            <th scope="row" className="px-5 py-2 text-left font-normal">
              {periodo === "mes" ? (
                <Link href={hrefConta(l.chave)} className="underline-offset-2 hover:underline">
                  {l.nome}
                </Link>
              ) : (
                l.nome
              )}
            </th>
            {colunas.map((c) => (
              <td key={c.id} className="px-3 py-2 text-right align-top">
                {celula(l, c.id)}
              </td>
            ))}
            <td className="px-5 py-2 text-right align-top">{formatarReais(l.total)}</td>
          </tr>
        ))
      )}
      <tr className="font-medium">
        <th scope="row" className="px-5 py-2 text-left">
          Total de {titulo.toLowerCase()}
        </th>
        {colunas.map((c) => (
          <td key={c.id} className="px-3 py-2 text-right">
            {formatarReais(r.totais[c.id] ?? 0)}
          </td>
        ))}
        <td className="px-5 py-2 text-right">{formatarReais(r.total)}</td>
      </tr>
    </tbody>
  );

  const resultado = (id: string) => Math.round(((entra.totais[id] ?? 0) - (sai.totais[id] ?? 0)) * 100) / 100;
  const resultadoTotal = Math.round((entra.total - sai.total) * 100) / 100;

  return (
    <section id="propriedades" className="superficie scroll-mt-4">
      <h2 className="flex flex-wrap items-center justify-between gap-3 border-b border-borda px-5 py-3 text-base font-semibold">
        <span>
          {colunas
            .filter((c) => c.id !== "")
            .map((c) => c.nome)
            .join(" contra ")}
        </span>
        <nav aria-label="Período da comparação" className="flex gap-2 text-sm font-normal">
          {(["mes", "ano"] as const).map((p) => (
            <Link
              key={p}
              href={hrefPeriodo(p)}
              aria-current={periodo === p ? "true" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center rounded-md border px-3",
                periodo === p ? "border-texto font-medium" : "border-borda text-texto-suave hover:text-texto",
              )}
            >
              {p === "mes" ? rotuloDoMes(mes) : `Ano de ${ano}`}
            </Link>
          ))}
        </nav>
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm tabular-nums">
          <thead className="text-texto-suave">
            <tr>
              <th scope="col" className="px-5 py-2 text-left font-normal">
                Conta
              </th>
              {colunas.map((c) => (
                <th key={c.id} scope="col" className="px-3 py-2 text-right font-medium text-texto">
                  {c.nome}
                </th>
              ))}
              <th scope="col" className="px-5 py-2 text-right font-normal">
                Total
              </th>
            </tr>
          </thead>
          {parte("Saídas", sai)}
          {parte("Entradas", entra)}
          <tfoot className="border-t-2 border-borda font-semibold">
            <tr>
              <th scope="row" className="px-5 py-3 text-left">
                Resultado
              </th>
              {colunas.map((c) => (
                <td key={c.id} className={cn("px-3 py-3 text-right", classeDoResultado(resultado(c.id)))}>
                  {formatarReais(resultado(c.id))}
                </td>
              ))}
              <td className={cn("px-5 py-3 text-right", classeDoResultado(resultadoTotal))}>{formatarReais(resultadoTotal)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="border-t border-borda px-5 py-2 text-xs text-texto-suave">
        A porcentagem é a parte da propriedade naquela conta; em destaque, a que pesa mais.
      </p>
    </section>
  );
}
