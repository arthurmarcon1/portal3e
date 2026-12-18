import { formatarData } from "@/features/documentos/formato";
import { formatarReais } from "@/features/financeiro/painel";
import type { Previsto } from "@/features/movimento/queries";
import { resumirPrevistos, situacaoDoPrevisto } from "@/features/movimento/resumo";
import { cn } from "@/lib/utils";

/**
 * Contas a pagar e a receber do cliente, só leitura (0053): quanto está
 * vencido sem pagamento registrado, o que vence em 30 dias e os próximos
 * itens. Quem lança e paga é a equipe, em /admin/alimentacoes/movimento.
 */
export function APagarEReceber({ previstos, hoje }: { previstos: readonly Previsto[]; hoje: string }) {
  const abertos = previstos.filter((p) => p.status === "previsto");
  if (abertos.length === 0) return null;
  const r = resumirPrevistos(previstos, hoje);
  const proximos = abertos.slice(0, 8);

  return (
    <section aria-labelledby="a-pagar" className="superficie overflow-hidden">
      <div className="border-b border-borda bg-fundo-alt px-4 py-3">
        <h2 id="a-pagar" className="text-base font-semibold">
          A pagar e a receber
        </h2>
        <p className="text-sm text-texto-suave">Previsto ainda não é lançamento: entra nos números quando for pago.</p>
      </div>
      <div className="grid gap-px bg-borda sm:grid-cols-3">
        <Numero rotulo="Pagamentos pendentes (vencidos)" valor={r.pagarVencido} classe="text-erro" fundo="bg-erro-suave" />
        <Numero rotulo="A pagar em 30 dias" valor={r.pagar30} classe="text-alerta" fundo="bg-alerta-suave" />
        <Numero rotulo="A receber em 30 dias" valor={r.receber30} classe="text-info" fundo="bg-info-suave" />
      </div>
      <ul className="divide-y divide-borda">
        {proximos.map((p) => {
          const s = situacaoDoPrevisto(p, hoje);
          return (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
              <span className="min-w-0">
                <span className="font-medium">{p.descricao}</span>
                <span className="block text-xs text-texto-suave">
                  {s === "vencido" ? "Venceu " : "Vence "}
                  {formatarData(p.vencimento)}
                  {p.fornecedor ? ` · ${p.fornecedor}` : ""}
                  {p.rubrica ? ` · ${p.rubrica}` : ""}
                </span>
              </span>
              <span className={cn("font-medium tabular-nums", s === "vencido" ? "text-erro" : p.sentido === "saida" ? "text-texto" : "text-info")}>
                {p.sentido === "saida" ? "−" : "+"} {formatarReais(p.valor)}
              </span>
            </li>
          );
        })}
      </ul>
      {abertos.length > proximos.length ? (
        <p className="border-t border-borda px-4 py-2 text-xs text-texto-suave">E mais {abertos.length - proximos.length} adiante.</p>
      ) : null}
    </section>
  );
}

function Numero({ rotulo, valor, classe, fundo }: { rotulo: string; valor: number; classe: string; fundo: string }) {
  return (
    <div className={cn("px-4 py-3", fundo)}>
      <p className="text-xs text-texto-suave">{rotulo}</p>
      <p className={cn("text-xl font-semibold tabular-nums", classe)}>{formatarReais(valor)}</p>
    </div>
  );
}
