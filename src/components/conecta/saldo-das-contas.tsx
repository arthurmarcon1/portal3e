import { rotuloDoMes } from "@/features/alimentacoes/resumo";
import type { SaldoDaConta } from "@/features/alimentacoes/visao";
import { formatarReais } from "@/features/financeiro/painel";
import { cn } from "@/lib/utils";

/**
 * Por conta do cliente (banco, caixa, aplicação), o saldo com que o mês abriu
 * e o com que fechou. Abertura informada (planilha, extrato) é a do mês;
 * sem ela, a do fechamento do mês anterior — e a tela diz qual é qual.
 */
export function SaldoDasContas({ saldos, mes }: { saldos: SaldoDaConta[]; mes: string }) {
  const soma = (f: (s: SaldoDaConta) => number | null) =>
    saldos.some((s) => f(s) === null) ? null : Math.round(saldos.reduce((t, s) => t + (f(s) ?? 0) * 100, 0)) / 100;
  const total = {
    abertura: soma((s) => s.abertura),
    entradas: soma((s) => s.entradas),
    saidas: soma((s) => s.saidas),
    transferencias: soma((s) => s.transferencias),
    fechamento: soma((s) => s.fechamento),
  };
  const algumaCarregada = saldos.some((s) => s.abertura !== null && !s.aberturaInformada);
  const reais = (v: number | null) => (v === null ? <span className="text-texto-suave">sem saldo</span> : formatarReais(v));

  return (
    <section className="superficie">
      <h2 className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-borda px-5 py-3 text-base font-semibold">
        <span>Saldo das contas</span>
        <span className="text-sm font-normal text-texto-suave first-letter:uppercase">{rotuloDoMes(mes)}</span>
      </h2>
      {saldos.length === 0 ? (
        <p className="px-5 py-6 text-sm text-texto-suave">Nenhuma conta com saldo ou movimento até este mês.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm tabular-nums">
            <thead className="text-left text-texto-suave">
              <tr>
                <th scope="col" className="px-5 py-2 font-normal">
                  Conta
                </th>
                <th scope="col" className="px-3 py-2 text-right font-normal">
                  Abertura
                </th>
                <th scope="col" className="px-3 py-2 text-right font-normal">
                  Entradas
                </th>
                <th scope="col" className="px-3 py-2 text-right font-normal">
                  Saídas
                </th>
                <th scope="col" className="px-3 py-2 text-right font-normal">
                  Transferências
                </th>
                <th scope="col" className="px-5 py-2 text-right font-normal">
                  Fechamento
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borda">
              {saldos.map((s) => (
                <tr key={s.conta_id}>
                  <th scope="row" className="px-5 py-2 text-left font-medium">
                    {s.conta}
                  </th>
                  <td className={cn("px-3 py-2 text-right", (s.abertura ?? 0) < 0 && "text-erro")}>
                    {reais(s.abertura)}
                    {s.abertura !== null && !s.aberturaInformada ? <span className="text-texto-suave"> *</span> : null}
                  </td>
                  <td className="px-3 py-2 text-right">{formatarReais(s.entradas)}</td>
                  <td className="px-3 py-2 text-right">{formatarReais(s.saidas)}</td>
                  <td className="px-3 py-2 text-right">{s.transferencias === 0 ? "—" : sinal(s.transferencias)}</td>
                  <td className={cn("px-5 py-2 text-right font-medium", (s.fechamento ?? 0) < 0 && "text-erro")}>
                    {reais(s.fechamento)}
                  </td>
                </tr>
              ))}
            </tbody>
            {saldos.length > 1 ? (
              <tfoot className="border-t-2 border-borda font-medium">
                <tr>
                  <th scope="row" className="px-5 py-2 text-left">
                    Todas
                  </th>
                  <td className={cn("px-3 py-2 text-right", (total.abertura ?? 0) < 0 && "text-erro")}>{reais(total.abertura)}</td>
                  <td className="px-3 py-2 text-right">{reais(total.entradas)}</td>
                  <td className="px-3 py-2 text-right">{reais(total.saidas)}</td>
                  <td className="px-3 py-2 text-right">{total.transferencias ? sinal(total.transferencias) : "—"}</td>
                  <td className={cn("px-5 py-2 text-right", (total.fechamento ?? 0) < 0 && "text-erro")}>{reais(total.fechamento)}</td>
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      )}
      {algumaCarregada ? (
        <p className="border-t border-borda px-5 py-2 text-xs text-texto-suave">
          * Sem saldo informado neste mês: abre com o fechamento calculado do mês anterior.
        </p>
      ) : null}
    </section>
  );
}

/** Transferência com sinal: + entrou na conta, − saiu. */
function sinal(v: number): string {
  return `${v > 0 ? "+ " : "− "}${formatarReais(Math.abs(v))}`;
}
