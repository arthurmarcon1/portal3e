import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";

import { lancamentoParaCorrigir } from "@/features/alimentacoes/fechamento";
import { cadastrosDoContrato, historicoDosFornecedores, rubricasDoContrato } from "@/features/alimentacoes/queries";
import { rotuloDoMes } from "@/features/alimentacoes/resumo";
import { formatarData } from "@/features/documentos/formato";
import { idValido } from "@/features/documentos/entrega";
import { formatarReais } from "@/features/financeiro/painel";
import { temPermissao } from "@/lib/auth/sessao";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";

import { FormularioCorrecao } from "./formulario-correcao";

export const metadata: Metadata = { title: "Corrigir lançamento · Portal 3e" };

/**
 * Corrigir a classificação de um lançamento conferido (0049): rubrica,
 * fornecedor e conta. Valor, data e descrição aparecem, mas não mudam.
 * `?volta=` é a lista de pendências de onde a pessoa veio.
 */
export default paginaProtegida(
  { tipo: "interno", modulo: "alimentacoes", acao: "ver" },
  async function PaginaCorrigirLancamento({
    params,
    searchParams,
  }: {
    params: Promise<{ id: string }>;
    searchParams: Promise<{ volta?: string }>;
  }) {
    const [{ id }, { volta }] = await Promise.all([params, searchParams]);
    if (!idValido(id)) notFound();
    const lancamento = await lancamentoParaCorrigir(id);
    if (!lancamento) notFound();
    // Só caminho interno da própria tela de fechamento: nada de redirecionar para fora.
    const voltar =
      volta?.startsWith("/admin/alimentacoes/fechamento") || volta?.startsWith("/admin/alimentacoes/movimento")
        ? volta
        : "/admin/alimentacoes/fechamento";

    const [podeEditar, rubricas, cadastros, historico] = await Promise.all([
      temPermissao("alimentacoes", "editar"),
      rubricasDoContrato(lancamento.contrato_id),
      cadastrosDoContrato(lancamento.contrato_id),
      historicoDosFornecedores(lancamento.contrato_id),
    ]);
    // Correção não troca entrada por saída: só rubricas da mesma natureza.
    const mesmaNatureza = rubricas.filter((r) => !lancamento.natureza || r.natureza === lancamento.natureza);

    return (
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <Link href={voltar} className="mb-4 inline-flex min-h-11 items-center gap-1 text-sm text-texto-suave hover:text-texto">
          <ChevronLeft aria-hidden strokeWidth={1.5} className="size-4" />
          Fechamento do mês
        </Link>
        <h1 className="text-xl font-semibold">Corrigir lançamento</h1>
        <dl className="superficie mt-4 grid gap-3 p-5 text-sm sm:grid-cols-2">
          <Item rotulo="Descrição">{lancamento.descricao}</Item>
          <Item rotulo="Valor">
            <span className="tabular-nums">{formatarReais(lancamento.valor)}</span>
            {lancamento.natureza ? <span className="text-texto-suave"> · {lancamento.natureza === "receita" ? "entrada" : "saída"}</span> : null}
          </Item>
          <Item rotulo="Competência">
            <span className="first-letter:uppercase">{rotuloDoMes(lancamento.competencia)}</span>
            {lancamento.data ? <span className="text-texto-suave"> · dia {formatarData(lancamento.data)}</span> : null}
          </Item>
          <Item rotulo="Contrato e propriedade">
            {lancamento.contrato_numero}
            {lancamento.unidade ? ` · ${lancamento.unidade}` : ""}
          </Item>
        </dl>
        <p className="mt-2 text-xs text-texto-suave">Valor, data e descrição não mudam na correção. Cada correção fica na auditoria, com o antes e o depois.</p>

        <section className="superficie mt-6 p-5">
          {lancamento.tipo !== "movimento" ? (
            <p className="text-sm text-texto-suave">Transferência entre contas não tem rubrica nem fornecedor para corrigir.</p>
          ) : podeEditar ? (
            <FormularioCorrecao
              id={lancamento.id}
              rubricaId={lancamento.rubrica_id}
              fornecedor={lancamento.fornecedor}
              contaBancariaId={lancamento.conta_bancaria_id}
              rubricas={mesmaNatureza}
              fornecedores={cadastros.fornecedores}
              contas={cadastros.contas}
              historico={historico}
              voltar={voltar}
            />
          ) : (
            <p className="text-sm text-texto-suave">Você não tem permissão para corrigir lançamentos. Peça a quem confere as alimentações.</p>
          )}
        </section>
      </main>
    );
  },
);

function Item({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-texto-suave">{rotulo}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}
