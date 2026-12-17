import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, ChevronLeft, ChevronRight, Lock } from "lucide-react";

import { rotuloCurtoDoMes, rotuloDoMes } from "@/features/alimentacoes/resumo";
import {
  contratosComLancamento,
  fechamentosDoMes,
  mesesDoContrato,
  pendenciasDoMes,
  saldosParaFechar,
  type FechamentoDoMes,
} from "@/features/alimentacoes/fechamento";
import { agruparPendencias, ondeResolver, quantasCoisas } from "@/features/alimentacoes/pendencias";
import { mesDaBusca } from "@/features/alimentacoes/visao";
import { idValido } from "@/features/documentos/entrega";
import { formatarDataHora } from "@/features/documentos/formato";
import { formatarReais } from "@/features/financeiro/painel";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";
import { temPermissao } from "@/lib/auth/sessao";
import { cn } from "@/lib/utils";

import { FormularioFechamento } from "./formulario-fechamento";
import { FormularioReabertura } from "./formulario-reabertura";

export const metadata: Metadata = { title: "Fechamento do mês · Portal 3e" };

type Busca = { contrato?: string; mes?: string };

/**
 * O que falta para fechar o mês de um cliente (pedido de 2026-12-17): a lista
 * de trabalho de quem fecha. Cada pendência leva direto para onde se resolve
 * — a conferência da alimentação, ou a correção do lançamento — e volta.
 * Equipe interna (decisão do Arthur, 2026-12-17); a empresa não confere.
 */
export default paginaProtegida(
  { tipo: "interno", modulo: "alimentacoes", acao: "ver" },
  async function PaginaFechamento({ searchParams }: { searchParams: Promise<Busca> }) {
    const busca = await searchParams;
    const contratos = await contratosComLancamento();
    const contrato = contratos.find((c) => c.id === busca.contrato && idValido(busca.contrato)) ?? contratos[0];
    const meses = contrato ? await mesesDoContrato(contrato.id) : [];
    const pedido = mesDaBusca(busca.mes);
    const mes = pedido && meses.includes(pedido) ? pedido : meses[0];
    const [pendencias, saldos, fechamentos, podeFechar, podeReabrir] =
      contrato && mes
        ? await Promise.all([
            pendenciasDoMes(contrato.id, mes),
            saldosParaFechar(contrato.id, mes),
            fechamentosDoMes(contrato.id, mes),
            temPermissao("alimentacoes", "editar"),
            Promise.all([temPermissao("alimentacoes", "editar"), temPermissao("administracao", "editar")]).then(([a, b]) => a && b),
          ])
        : [[], [], [], false, false];
    const vigente = fechamentos.find((f) => f.reabertoEm === null);
    const reabertos = fechamentos.filter((f) => f.reabertoEm !== null);
    const grupos = agruparPendencias(pendencias);
    const aqui = `/admin/alimentacoes/fechamento?contrato=${contrato?.id ?? ""}${mes ? `&mes=${mes}` : ""}`;

    return (
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <Link href="/admin/alimentacoes" className="mb-4 inline-flex min-h-11 items-center gap-1 text-sm text-texto-suave hover:text-texto">
          <ChevronLeft aria-hidden strokeWidth={1.5} className="size-4" />
          Alimentações
        </Link>
        <h1 className="text-xl font-semibold">Fechamento do mês</h1>
        <p className="mt-1 text-sm text-texto-suave">O que falta para fechar o mês de um cliente, com o caminho para resolver cada coisa.</p>

        {!contrato ? (
          <p className="superficie mt-6 px-4 py-8 text-center text-texto-suave">Nenhum contrato com lançamento no Conecta.</p>
        ) : (
          <>
            {contratos.length > 1 ? (
              <nav aria-label="Contrato" className="mt-5 flex flex-wrap gap-2">
                {contratos.map((c) => (
                  <Filtro key={c.id} href={`/admin/alimentacoes/fechamento?contrato=${c.id}`} ativo={c.id === contrato.id}>
                    {c.cliente} · {c.numero}
                  </Filtro>
                ))}
              </nav>
            ) : null}
            {meses.length > 1 ? (
              <nav aria-label="Mês" className="mt-3 flex flex-wrap gap-2">
                {[...meses].reverse().map((m) => (
                  <Filtro key={m} href={`/admin/alimentacoes/fechamento?contrato=${contrato.id}&mes=${m}`} ativo={m === mes} rotulo={rotuloDoMes(m)}>
                    {rotuloCurtoDoMes(m)}
                  </Filtro>
                ))}
              </nav>
            ) : null}

            {mes ? (
              <section className="mt-6">
                <h2 className="text-lg first-letter:uppercase">
                  {rotuloDoMes(mes)} · {contrato.cliente}
                </h2>
                {grupos.length === 0 ? (
                  <p className="superficie mt-3 flex items-center gap-2 px-5 py-6 text-sm">
                    <CheckCircle2 aria-hidden strokeWidth={1.5} className="size-5 text-sucesso" />
                    Nada pendente: todo lançamento tem subconta, conta e fornecedor, e não há alimentação na fila.
                  </p>
                ) : (
                  <>
                    <p className="mt-1 text-sm text-texto-suave">
                      {quantasCoisas(pendencias) === 1 ? "1 item impede" : `${quantasCoisas(pendencias)} itens impedem`} o fechamento.
                    </p>
                    <div className="mt-3 grid gap-4">
                      {grupos.map((g) => (
                        <section key={g.tipo} className="superficie">
                          <h3 className="border-b border-borda px-5 py-3">
                            <span className="flex items-baseline justify-between gap-3 font-semibold">
                              {g.titulo}
                              <span className="text-sm font-normal text-texto-suave tabular-nums">{g.itens.length}</span>
                            </span>
                            <span className="block text-sm font-normal text-texto-suave">{g.explicacao}</span>
                          </h3>
                          <ul className="divide-y divide-borda">
                            {g.itens.map((p) => (
                              <li key={`${p.tipo}:${p.id}`}>
                                <Link href={ondeResolver(p, aqui)} className="flex min-h-11 items-center justify-between gap-3 px-5 py-2.5 hover:bg-fundo-hover">
                                  <span className="min-w-0">
                                    <span className="block truncate text-sm">{p.descricao}</span>
                                    {p.rubrica || p.unidade ? (
                                      <span className="block text-xs text-texto-suave">{[p.rubrica, p.unidade].filter(Boolean).join(" · ")}</span>
                                    ) : null}
                                  </span>
                                  <span className="flex shrink-0 items-center gap-2 text-sm tabular-nums">
                                    {p.valor !== null ? formatarReais(p.valor) : null}
                                    <span className="text-acao">{p.tipo === "alimentacao_pendente" ? "Conferir" : "Corrigir"}</span>
                                    <ChevronRight aria-hidden strokeWidth={1.5} className="size-4 text-texto-suave" />
                                  </span>
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </section>
                      ))}
                    </div>
                  </>
                )}

                <section className="mt-8">
                  <h3 className="flex items-center gap-2 text-base font-semibold">
                    {vigente ? <Lock aria-hidden strokeWidth={1.5} className="size-4" /> : null}
                    {vigente ? "Mês fechado" : "Saldos e fechamento"}
                  </h3>
                  {vigente ? (
                    <div className="mt-3 grid gap-3">
                      <p className="text-sm">
                        Fechado por <span className="font-medium">{vigente.fechadoPor}</span> em {formatarDataHora(vigente.fechadoEm)}. Os
                        lançamentos deste mês não mudam até alguém reabrir.
                      </p>
                      <SaldosDoFechamento fechamento={vigente} />
                      {podeReabrir ? (
                        <FormularioReabertura contratoId={contrato.id} competencia={mes} rotuloDoMes={rotuloDoMes(mes)} />
                      ) : (
                        <p className="text-sm text-texto-suave">Só o Admin geral reabre um mês fechado.</p>
                      )}
                    </div>
                  ) : (
                    <div className="mt-3">
                      <FormularioFechamento
                        contratoId={contrato.id}
                        competencia={mes}
                        rotuloDoMes={rotuloDoMes(mes)}
                        pendencias={quantasCoisas(pendencias)}
                        podeFechar={podeFechar}
                        contas={saldos.map((s) => ({
                          conta_id: s.conta_id,
                          conta: s.conta,
                          abertura: s.abertura,
                          entradas: s.entradas,
                          saidas: s.saidas,
                          transferencias: s.transferencias,
                          calculado: s.calculado,
                          seguinte: s.seguinte,
                        }))}
                      />
                    </div>
                  )}
                  {reabertos.length > 0 ? (
                    <div className="mt-6">
                      <h4 className="text-sm font-semibold">Fechamentos anteriores deste mês</h4>
                      <ul className="mt-2 grid gap-2 text-sm">
                        {reabertos.map((f) => (
                          <li key={f.id} className="superficie px-4 py-3">
                            Fechado por {f.fechadoPor} em {formatarDataHora(f.fechadoEm)}; reaberto por {f.reabertoPor} em{" "}
                            {formatarDataHora(f.reabertoEm)}.
                            <span className="mt-1 block text-texto-suave">Motivo: {f.motivo}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </section>
              </section>
            ) : null}
          </>
        )}
      </main>
    );
  },
);

function SaldosDoFechamento({ fechamento }: { fechamento: FechamentoDoMes }) {
  if (fechamento.saldos.length === 0) return null;
  return (
    <div className="superficie overflow-x-auto">
      <table className="w-full min-w-[480px] text-sm">
        <thead className="text-left text-xs text-texto-suave">
          <tr className="border-b border-borda">
            <th className="px-4 py-2 font-medium">Conta</th>
            <th className="px-3 py-2 text-right font-medium">Calculado</th>
            <th className="px-4 py-2 text-right font-medium">Extrato</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-borda tabular-nums">
          {fechamento.saldos.map((s) => (
            <tr key={s.conta}>
              <td className="px-4 py-2 font-medium">{s.conta}</td>
              <td className="px-3 py-2 text-right">{formatarReais(s.calculado)}</td>
              <td className="px-4 py-2 text-right">{formatarReais(s.extrato)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Filtro({ href, ativo, rotulo, children }: { href: string; ativo: boolean; rotulo?: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-label={rotulo}
      aria-current={ativo ? "true" : undefined}
      className={cn(
        "inline-flex min-h-11 items-center rounded-md border px-3 text-sm",
        ativo ? "border-texto bg-fundo font-medium" : "border-borda text-texto-suave hover:text-texto",
      )}
    >
      {children}
    </Link>
  );
}
