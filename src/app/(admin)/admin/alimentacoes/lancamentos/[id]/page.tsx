import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Lock } from "lucide-react";

import { BotaoExcluir, FormularioDoLancamento } from "@/components/movimento/acoes-do-lancamento";
import { mesesFechados } from "@/features/alimentacoes/contas";
import { rotuloDoMes } from "@/features/alimentacoes/resumo";
import { idValido } from "@/features/documentos/entrega";
import { formatarData, formatarDataHora } from "@/features/documentos/formato";
import { formatarReais } from "@/features/financeiro/painel";
import { carregarOpcoesDoContrato, lancamentoCompleto } from "@/features/movimento/queries";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";
import { temPermissao } from "@/lib/auth/sessao";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Lançamento · Portal 3e" };

const ORIGEM: Record<string, string> = {
  manual: "Lançado na tela",
  importacao: "Veio da planilha",
  alimentacao: "Veio do produtor",
};
const LISTA = "/admin/alimentacoes/lancamentos";

/**
 * Um lançamento: ver, editar e excluir (0054). Mês fechado trava tudo.
 * `?volta=` é a tela de onde a pessoa veio, com os filtros dela.
 */
export default paginaProtegida(
  { tipo: "interno", modulo: "alimentacoes", acao: "ver" },
  async function PaginaDoLancamento({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ volta?: string }> }) {
    const [{ id }, { volta }] = await Promise.all([params, searchParams]);
    if (!idValido(id)) notFound();
    const l = await lancamentoCompleto(id);
    if (!l) notFound();
    // Só telas do próprio módulo: nada de redirecionar para fora.
    const voltar = volta && /^\/admin\/alimentacoes\/(lancamentos|fechamento|movimento)(\?|$)/.test(volta) ? volta : LISTA;
    const [podeEditar, opcoes, fechados] = await Promise.all([
      temPermissao("alimentacoes", "editar"),
      carregarOpcoesDoContrato(l.contrato_id),
      mesesFechados(l.contrato_id),
    ]);
    const fechado = fechados.has(l.competencia);

    return (
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <Link href={voltar} className="mb-3 inline-flex min-h-11 items-center gap-1 text-sm text-texto-suave hover:text-texto">
          <ChevronLeft aria-hidden strokeWidth={1.5} className="size-4" />
          {voltar.startsWith("/admin/alimentacoes/fechamento") ? "Fechamento do mês" : voltar.startsWith("/admin/alimentacoes/movimento") ? "A pagar e a receber" : "Lançamentos"}
        </Link>
        <div className="superficie mb-4 flex flex-wrap items-start justify-between gap-4 p-5">
          <div className="min-w-0 flex-1 basis-60">
            <h1 className="text-lg font-semibold break-words">{l.descricao}</h1>
            <p className="mt-1 text-sm text-texto-suave">
              {l.cliente} · {l.data ? formatarData(l.data) : rotuloDoMes(l.competencia)}
            </p>
            <p className="mt-1 text-xs text-texto-suave">
              {ORIGEM[l.origem] ?? l.origem}, por {l.criado_por} em {formatarDataHora(l.criado_em)}
              {l.alimentacao_id ? (
                <>
                  {" · "}
                  <Link href={`/admin/alimentacoes/${l.alimentacao_id}`} className="text-acao hover:underline">
                    ver o original
                  </Link>
                </>
              ) : null}
            </p>
          </div>
          <div className="text-right">
            <p className={cn("text-xl font-semibold tabular-nums", l.sentido === "entrada" && "text-info")}>{formatarReais(l.valor)}</p>
            <p className="text-sm text-texto-suave">{l.tipo === "transferencia" ? "transferência" : l.sentido === "entrada" ? "entrada" : "saída"}</p>
          </div>
        </div>

        {fechado ? (
          <div className="superficie flex items-start gap-3 p-5 text-sm">
            <Lock aria-hidden strokeWidth={1.5} className="mt-0.5 size-4 shrink-0" />
            <p>
              O mês de {rotuloDoMes(l.competencia)} está fechado, e o lançamento não muda.{" "}
              <Link href={`/admin/alimentacoes/fechamento?contrato=${l.contrato_id}&mes=${l.competencia}`} className="font-medium text-acao hover:underline">
                Ir para o fechamento
              </Link>
            </p>
          </div>
        ) : podeEditar ? (
          <section aria-labelledby="editar" className="superficie p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 id="editar" className="text-base font-semibold">
                Editar
              </h2>
              <BotaoExcluir lancamento={l} voltar={voltar} />
            </div>
            <FormularioDoLancamento lancamento={l} opcoes={opcoes} voltar={voltar} />
          </section>
        ) : (
          <p className="superficie p-5 text-sm text-texto-suave">Você pode ver, mas não editar lançamentos. Peça ao Admin geral.</p>
        )}
      </main>
    );
  },
);
