"use client";

import { Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { AvisoErro } from "@/components/aviso-erro";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fecharMes } from "@/features/alimentacoes/actions";
import { diferenca, lerReais, motivosParaNaoFechar } from "@/features/alimentacoes/fechar";
import { formatarReais } from "@/features/financeiro/painel";
import { cn } from "@/lib/utils";

export type ContaParaFechar = {
  conta_id: string;
  conta: string;
  abertura: number | null;
  entradas: number;
  saidas: number;
  transferencias: number;
  calculado: number | null;
  seguinte: number | null;
};

const comoTexto = (v: number | null) => (v === null ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/**
 * Saldo inicial + entradas − saídas ± transferências = calculado, ao lado do
 * extrato digitado, com a diferença em destaque (0050). O extrato vem
 * preenchido com a abertura do mês seguinte, quando ela foi importada — é
 * sugestão: quem fecha confere com o extrato do banco.
 */
export function FormularioFechamento({
  contratoId,
  competencia,
  rotuloDoMes,
  pendencias,
  contas,
  podeFechar,
}: {
  contratoId: string;
  competencia: string;
  rotuloDoMes: string;
  pendencias: number;
  contas: ContaParaFechar[];
  podeFechar: boolean;
}) {
  const router = useRouter();
  const [extratos, setExtratos] = useState<Record<string, string>>(() =>
    Object.fromEntries(contas.map((c) => [c.conta_id, comoTexto(c.seguinte)])),
  );
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const lidos = contas.map((c) => ({ ...c, extrato: lerReais(extratos[c.conta_id] ?? "") }));
  const motivos = motivosParaNaoFechar(pendencias, lidos);

  async function fechar() {
    setErro(null);
    setEnviando(true);
    const r = await fecharMes({
      contrato_id: contratoId,
      competencia,
      extratos: lidos.map((c) => ({ conta_bancaria_id: c.conta_id, saldo: c.extrato })),
    });
    setEnviando(false);
    if (!r.ok) return setErro(r.erro);
    toast.success(`Mês de ${rotuloDoMes} fechado.`);
    router.refresh();
  }

  return (
    <div className="grid gap-3">
      <AvisoErro mensagem={erro} />
      {contas.length === 0 ? (
        <p className="superficie px-5 py-4 text-sm text-texto-suave">
          Este cliente não tem conta bancária cadastrada: o fechamento confere só as pendências.
        </p>
      ) : (
        <div className="superficie overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm [&_td:not(:first-child)]:whitespace-nowrap">
            <thead className="text-left text-xs text-texto-suave">
              <tr className="border-b border-borda">
                <th className="px-4 py-2 font-medium">Conta</th>
                <th className="px-2 py-2 text-right font-medium">Saldo inicial</th>
                <th className="px-2 py-2 text-right font-medium">+ Entradas</th>
                <th className="px-2 py-2 text-right font-medium">− Saídas</th>
                <th className="px-2 py-2 text-right font-medium">± Transf.</th>
                <th className="px-2 py-2 text-right font-medium">= Calculado</th>
                <th className="px-2 py-2 text-right font-medium">Extrato</th>
                <th className="px-4 py-2 text-right font-medium">Diferença</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borda tabular-nums">
              {lidos.map((c) => {
                const dif = c.calculado !== null && c.extrato !== null ? diferenca(c.calculado, c.extrato) : null;
                return (
                  <tr key={c.conta_id}>
                    <td className="px-4 py-2 font-medium">{c.conta}</td>
                    <td className="px-2 py-2 text-right">{c.abertura === null ? "—" : formatarReais(c.abertura)}</td>
                    <td className="px-2 py-2 text-right">{formatarReais(c.entradas)}</td>
                    <td className="px-2 py-2 text-right">{formatarReais(c.saidas)}</td>
                    <td className="px-2 py-2 text-right">{formatarReais(c.transferencias)}</td>
                    <td className="px-2 py-2 text-right font-medium">{c.calculado === null ? "—" : formatarReais(c.calculado)}</td>
                    <td className="px-2 py-1.5 text-right">
                      <Input
                        aria-label={`Saldo do extrato — ${c.conta}`}
                        inputMode="decimal"
                        autoComplete="off"
                        className="ml-auto min-h-11 w-32 text-right tabular-nums"
                        value={extratos[c.conta_id] ?? ""}
                        onChange={(e) => setExtratos((x) => ({ ...x, [c.conta_id]: e.target.value }))}
                        disabled={!podeFechar}
                      />
                    </td>
                    <td
                      className={cn(
                        "px-4 py-2 text-right",
                        dif === null ? "text-texto-suave" : dif === 0 ? "text-sucesso" : "font-semibold text-erro",
                      )}
                    >
                      {dif === null ? "—" : dif === 0 ? "Bate" : formatarReais(dif / 100)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {contas.some((c) => c.seguinte !== null) ? (
        <p className="text-xs text-texto-suave">
          O extrato veio preenchido com a abertura do mês seguinte, quando ela foi importada. Confira com o extrato do banco.
        </p>
      ) : null}

      {motivos.length > 0 ? (
        <ul className="grid gap-1 text-sm text-texto-suave">
          {motivos.map((m) => (
            <li key={m}>· {m}</li>
          ))}
        </ul>
      ) : null}
      {podeFechar ? (
        <div>
          <Button type="button" className="min-h-11" disabled={motivos.length > 0 || enviando} onClick={fechar}>
            <Lock aria-hidden strokeWidth={1.5} className="size-4" />
            {enviando ? "Fechando…" : `Fechar ${rotuloDoMes}`}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-texto-suave">Fechar o mês exige a permissão de editar alimentações.</p>
      )}
    </div>
  );
}
