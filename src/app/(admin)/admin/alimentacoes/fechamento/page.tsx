import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, ChevronLeft, ChevronRight } from "lucide-react";

import { rotuloCurtoDoMes, rotuloDoMes } from "@/features/alimentacoes/resumo";
import { contratosComLancamento, mesesDoContrato, pendenciasDoMes } from "@/features/alimentacoes/fechamento";
import { agruparPendencias, ondeResolver, quantasCoisas } from "@/features/alimentacoes/pendencias";
import { mesDaBusca } from "@/features/alimentacoes/visao";
import { idValido } from "@/features/documentos/entrega";
import { formatarReais } from "@/features/financeiro/painel";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";
import { cn } from "@/lib/utils";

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
    const pendencias = contrato && mes ? await pendenciasDoMes(contrato.id, mes) : [];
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
              </section>
            ) : null}
          </>
        )}
      </main>
    );
  },
);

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
