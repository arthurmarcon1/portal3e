import Link from "next/link";

import { rotuloDoMes } from "@/features/alimentacoes/resumo";
import type { MesDoAno } from "@/features/alimentacoes/visao";
import { emMil } from "@/features/empresa/entrada";
import { formatarReais } from "@/features/financeiro/painel";
import { cn } from "@/lib/utils";

/** As mesmas cores de "Entradas e saídas por mês" (graficos.tsx): 5.0 e 5.2 no branco. */
const COR_ENTRADA = "#15803d";
const COR_SAIDA = "#c2410c";
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const ALTURA = 176;

/**
 * O ano inteiro em barras, grande: para cada mês o que entrou (verde) ao lado
 * do que saiu (laranja), com o valor escrito sobre a barra (docs/04: número
 * junto de toda marca) e o resultado do mês embaixo. Clicar no mês abre o
 * mês. É a mesma conta de `linhaDoAno()`; só o desenho muda. No celular,
 * duas linhas de seis meses — doze colunas não cabem sem rolar a tela.
 */
export function AnoEmBarras({ meses, link }: { meses: MesDoAno[]; link: (competencia: string) => string }) {
  const maior = Math.max(...meses.flatMap((m) => [m.entradas, m.saidas]), 0);
  const altura = (v: number) => (maior > 0 && v > 0 ? Math.max(Math.round((v / maior) * ALTURA), 2) : 0);

  return (
    <div className="min-w-0">
      <ul aria-hidden className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-texto-suave">
        <li className="flex items-center gap-2">
          <span className="size-2.5 rounded-sm" style={{ backgroundColor: COR_ENTRADA }} />
          Entrou
        </li>
        <li className="flex items-center gap-2">
          <span className="size-2.5 rounded-sm" style={{ backgroundColor: COR_SAIDA }} />
          Saiu
        </li>
        <li>valores em R$ mil</li>
      </ul>
      <ol className="grid grid-cols-6 gap-x-1 gap-y-5 md:grid-cols-12">
        {meses.map((m, i) => {
          const vazio = m.lancamentos === 0;
          const descricao = vazio
            ? `${rotuloDoMes(m.competencia)}: sem lançamento`
            : `${rotuloDoMes(m.competencia)}: entrou ${formatarReais(m.entradas)}, saiu ${formatarReais(m.saidas)}, resultado ${formatarReais(m.resultado)}`;
          const corpo = (
            <>
              <span className="sr-only">{descricao}</span>
              <span aria-hidden className="flex items-end justify-center gap-1" style={{ height: ALTURA + 18 }}>
                {vazio ? (
                  <span className="self-center text-xs text-texto-suave">sem lançamento</span>
                ) : (
                  [
                    [m.entradas, COR_ENTRADA],
                    [m.saidas, COR_SAIDA],
                  ].map(([v, cor], j) => (
                    <span key={j} className="flex w-5 flex-col items-center justify-end sm:w-7">
                      <span className="mb-0.5 text-[10px] leading-none tabular-nums text-texto-suave sm:text-[11px]">{emMil(v as number)}</span>
                      <span className="w-full rounded-t-sm" style={{ height: altura(v as number), backgroundColor: cor as string }} />
                    </span>
                  ))
                )}
              </span>
              <span aria-hidden className="mt-1 block border-t border-borda pt-1 text-center text-sm font-medium">
                {MESES[i]}
              </span>
              <span
                aria-hidden
                className={cn(
                  "block text-center text-xs tabular-nums",
                  vazio ? "text-texto-suave" : m.resultado < 0 ? "text-erro" : "text-sucesso",
                )}
              >
                {vazio ? "—" : `${m.resultado < 0 ? "−" : "+"}${emMil(Math.abs(m.resultado))}`}
              </span>
            </>
          );
          return (
            <li key={m.competencia}>
              {vazio ? (
                <div className="rounded-md px-0.5 py-1">{corpo}</div>
              ) : (
                <Link href={link(m.competencia)} title={descricao} className="block rounded-md px-0.5 py-1 hover:bg-fundo-hover">
                  {corpo}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-xs text-texto-suave">
        Embaixo de cada mês, o resultado: verde quando entrou mais do que saiu, vermelho quando saiu mais. Clique num mês
        para ver de onde veio e para onde foi.
      </p>
    </div>
  );
}
