import { Car, Wallet } from "lucide-react";

import { CabecalhoDeCard } from "@/components/cabecalho-de-card";
import {
  custosDaEmpresaNoMes,
  folhaDoMes,
  folhaPorMes,
  folhaPorPropriedade,
  PARTES_DA_FOLHA,
  percentualDaParte,
  temFolha,
  type ParteDaFolha,
} from "@/features/alimentacoes/folha";
import { rotuloDoMes, type LancamentoDoEscopo } from "@/features/alimentacoes/resumo";
import { formatarReais } from "@/features/financeiro/painel";
import { cn } from "@/lib/utils";

/**
 * Relatórios do Conecta para quem é de fora da 3e: a folha de pagamento (em
 * cinco partes) e o custo da empresa para atender cada propriedade. Servem à
 * empresa e ao produtor; o recorte já veio do banco (0033/0037).
 *
 * docs/04: número escrito junto de toda marca, cor nunca sozinha (a legenda
 * tem rótulo e valor), sem gradiente, sem animação, cores com 3:1 no branco.
 */

/**
 * Salário e os dois impostos em tons de azul (a mesma família: é o que se paga
 * pelo mês); férias em âmbar e 13º em violeta (outra natureza, e um não pode
 * parecer o outro). Todas com 3:1 ou mais no branco: 10.4, 5.2, 3.7, 3.2 e 5.7.
 */
const COR: Record<ParteDaFolha, string> = {
  folha_salarios: "#1e3a8a",
  folha_inss: "#2563eb",
  folha_fgts: "#0891b2",
  folha_ferias: "#d97706",
  folha_13: "#7c3aed",
};
const COR_CUSTO = "#14532d";

const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const mesCurto = (iso: string) => MESES_CURTOS[Number(iso.slice(5, 7)) - 1];

function reaisCurtos(valor: number): string {
  if (Math.abs(valor) >= 1000) return `R$ ${(valor / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return `R$ ${Math.round(valor).toLocaleString("pt-BR")}`;
}

/** Topo do eixo: o próximo 1, 2 ou 5 × 10ⁿ acima do maior valor — linhas de guia em números redondos. */
export function topoRedondo(maior: number): number {
  if (maior <= 0) return 0;
  const base = 10 ** Math.floor(Math.log10(maior));
  return ([1, 2, 5, 10].find((m) => m * base >= maior) ?? 10) * base;
}

export function FolhaDePagamento({
  lancamentos,
  mes,
  porPropriedade = false,
  className,
}: {
  lancamentos: readonly LancamentoDoEscopo[];
  mes: string;
  /** A empresa vê a quebra por propriedade; o produtor de uma fazenda só, não precisa. */
  porPropriedade?: boolean;
  className?: string;
}) {
  // Sem folha nas rubricas fixas (cliente com plano próprio): o cartão some,
  // em vez de mostrar R$ 0,00 para quem tem mão de obra lançada no plano dele.
  if (!temFolha(lancamentos)) return null;
  const doMes = folhaDoMes(lancamentos, mes);
  // Só os meses com folha (e o do cartão): nada de colunas vazias.
  const meses = folhaPorMes(lancamentos, mes);
  const propriedades = porPropriedade ? folhaPorPropriedade(lancamentos, mes) : [];
  const maior = Math.max(...meses.map((m) => m.total), 0);
  const topo = topoRedondo(maior);
  const encargos = doMes.total - doMes.partes.folha_salarios;
  // Parte zerada no mês (férias em dezembro) não vira linha "R$ 0,00" na
  // legenda; coluna da tabela só some se TODAS as propriedades estão zeradas.
  const partesDoMes = PARTES_DA_FOLHA.filter((p) => doMes.partes[p.chave] > 0);
  const colunas = PARTES_DA_FOLHA.filter((p) => propriedades.some((prop) => prop.partes[p.chave] > 0));

  return (
    <section aria-labelledby="folha-de-pagamento" className={cn("superficie grid content-start gap-6 p-6", className)}>
      <CabecalhoDeCard
        id="folha-de-pagamento"
        titulo="Folha de pagamento"
        subtitulo={`${rotuloDoMes(mes)} · salários, impostos e encargos`}
        icone={Wallet}
        tom="azul"
      />

      {doMes.total === 0 && maior === 0 ? (
        <p className="py-8 text-center text-sm text-texto-suave">
          Nenhuma folha lançada ainda. Ela aparece aqui quando a equipe conferir a primeira.
        </p>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          {/* O mês: total e as cinco partes, com valor e parte do total escritos. */}
          <div className="grid content-start gap-4">
            <div>
              <p className="text-3xl font-semibold tabular-nums">{formatarReais(doMes.total)}</p>
              <p className="mt-1 text-sm text-texto-suave tabular-nums">
                {doMes.total > 0
                  ? `${formatarReais(doMes.partes.folha_salarios)} de salários + ${formatarReais(encargos)} de impostos e encargos`
                  : `Nenhuma folha lançada em ${rotuloDoMes(mes)}.`}
              </p>
            </div>
            {doMes.total > 0 ? (
              <>
                <div aria-hidden className="flex h-3 overflow-hidden rounded-sm bg-fundo-alt">
                  {partesDoMes.map((p) => (
                    <span
                      key={p.chave}
                      className="h-full border-r-2 border-fundo last:border-r-0"
                      style={{ width: `${(doMes.partes[p.chave] / doMes.total) * 100}%`, backgroundColor: COR[p.chave] }}
                    />
                  ))}
                </div>
                <ul className="grid gap-2.5 text-sm">
                  {partesDoMes.map((p) => (
                    <li key={p.chave} className="flex items-start gap-2.5">
                      <span aria-hidden className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: COR[p.chave] }} />
                      {/* INSS e FGTS: alíquota sobre os salários; o resto, fatia da folha. */}
                      <span className="min-w-0 flex-1">
                        <span className="block text-texto-suave">{p.rotulo}</span>
                        <span className="block text-xs text-texto-suave tabular-nums">{percentualDaParte(p.chave, doMes)}</span>
                      </span>
                      <span className="w-28 shrink-0 text-right font-semibold whitespace-nowrap tabular-nums">
                        {formatarReais(doMes.partes[p.chave])}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>

          {/* Colunas empilhadas, com o total escrito em cima e linhas de guia redondas. */}
          <div className="min-w-0">
            <p className="text-sm text-texto-suave">Folha por mês</p>
            {/* O respiro de cima é do valor escrito na coluna mais alta. */}
            <div className="relative mt-8 h-52">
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
                  <li key={m.competencia} className="relative flex h-full flex-1 flex-col items-center justify-end">
                    <span className="sr-only">
                      {rotuloDoMes(m.competencia)}: {formatarReais(m.total)}
                      {m.total > 0
                        ? ` (${PARTES_DA_FOLHA.filter((p) => m.partes[p.chave] > 0)
                            .map((p) => `${p.rotulo} ${formatarReais(m.partes[p.chave])}`)
                            .join(", ")})`
                        : ""}
                    </span>
                    <span
                      aria-hidden
                      className="relative flex w-full max-w-16 flex-col-reverse rounded-t-[4px]"
                      style={{ height: topo > 0 ? `${(m.total / topo) * 100}%` : "0%" }}
                    >
                      {m.total > 0 ? (
                        <span
                          className={cn(
                            "absolute -top-6 left-1/2 -translate-x-1/2 text-xs font-semibold whitespace-nowrap tabular-nums",
                            m.competencia === mes ? "text-texto" : "text-texto-suave",
                          )}
                        >
                          {reaisCurtos(m.total)}
                        </span>
                      ) : null}
                      {/* Parte zerada fica de fora: senão a borda dela desenha um risco de 2 px. */}
                      {PARTES_DA_FOLHA.filter((p) => m.partes[p.chave] > 0).map((p) => (
                        <span
                          key={p.chave}
                          className="block w-full border-t-2 border-fundo last:rounded-t-[4px] last:border-t-0"
                          style={{ height: m.total > 0 ? `${(m.partes[p.chave] / m.total) * 100}%` : 0, backgroundColor: COR[p.chave] }}
                        />
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <ul aria-hidden className="mt-2 ml-16 flex justify-around gap-3 text-xs text-texto-suave">
              {meses.map((m) => (
                <li key={m.competencia} className={cn("flex-1 text-center", m.competencia === mes && "font-semibold text-texto")}>
                  {mesCurto(m.competencia)}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {propriedades.length > 0 ? (
        <div className="overflow-x-auto border-t border-borda pt-4">
          <table className="w-full text-sm">
            <caption className="mb-2 text-left text-sm text-texto-suave">Folha de {rotuloDoMes(mes)} por propriedade</caption>
            <thead className="text-left text-texto-suave">
              <tr>
                <th className="py-2 pr-3 font-normal">Propriedade</th>
                {colunas.map((p) => (
                  <th key={p.chave} className="px-3 py-2 text-right font-normal">
                    {p.rotulo}
                  </th>
                ))}
                <th className="py-2 pl-3 text-right font-normal">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borda tabular-nums">
              {propriedades.map((p) => (
                <tr key={p.unidade_id ?? "sem"}>
                  <td className="py-2 pr-3">{p.unidade_nome}</td>
                  {colunas.map((parte) => (
                    <td key={parte.chave} className="px-3 py-2 text-right whitespace-nowrap">
                      {formatarReais(p.partes[parte.chave])}
                    </td>
                  ))}
                  <td className="py-2 pl-3 text-right font-semibold whitespace-nowrap">{formatarReais(p.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

/** O que a empresa gastou para atender as propriedades no mês, e quem teve o custo. */
export function CustosDaEmpresa({
  lancamentos,
  mes,
  className,
}: {
  lancamentos: readonly LancamentoDoEscopo[];
  mes: string;
  className?: string;
}) {
  const custos = custosDaEmpresaNoMes(lancamentos, mes);
  const maior = Math.max(...custos.porPropriedade.map((p) => p.total), 1);

  return (
    <section aria-labelledby="custos-da-empresa" className={cn("superficie grid content-start gap-5 p-6", className)}>
      <CabecalhoDeCard
        id="custos-da-empresa"
        titulo="Custo para atender"
        subtitulo={`${rotuloDoMes(mes)} · o que a empresa gastou em visitas e viagens`}
        icone={Car}
        tom="verde"
      />
      {custos.total === 0 ? (
        <p className="py-8 text-center text-sm text-texto-suave">
          Nenhum custo da empresa em {rotuloDoMes(mes)}. Na conferência, marque &quot;Da empresa, para atender o
          cliente&quot; para ele aparecer aqui.
        </p>
      ) : (
        <>
          <div>
            <p className="text-3xl font-semibold tabular-nums">{formatarReais(custos.total)}</p>
            <p className="mt-1 text-sm text-texto-suave">
              {custos.porRubrica.map((r) => `${r.rotulo} ${formatarReais(r.total)}`).join(" · ")}
            </p>
          </div>

          <div className="grid gap-3">
            <p className="text-sm text-texto-suave">Por propriedade atendida</p>
            <ul className="grid gap-3">
              {custos.porPropriedade.map((p) => (
                <li key={p.rotulo} className="grid gap-1">
                  <span className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0">{p.rotulo}</span>
                    <span className="shrink-0 font-semibold tabular-nums">{formatarReais(p.total)}</span>
                  </span>
                  <span aria-hidden className="h-2.5 overflow-hidden rounded-sm bg-fundo-alt">
                    <span className="block h-full rounded-sm" style={{ width: `${(p.total / maior) * 100}%`, backgroundColor: COR_CUSTO }} />
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="grid gap-2 border-t border-borda pt-4">
            <p className="text-sm text-texto-suave">Quem teve o custo</p>
            <ul className="grid gap-1.5 text-sm">
              {custos.porPessoa.map((p) => (
                <li key={p.rotulo} className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0">
                    {p.rotulo}
                    <span className="text-texto-suave">
                      {" "}
                      · {p.lancamentos === 1 ? "1 lançamento" : `${p.lancamentos} lançamentos`}
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatarReais(p.total)}</span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </section>
  );
}
