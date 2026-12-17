import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { BarraProgresso } from "@/components/barra-progresso";
import { RUBRICAS_NO_GRAFICO, total, type LancamentoDoEscopo } from "@/features/alimentacoes/resumo";
import { daSubconta, porConta, porSubconta } from "@/features/alimentacoes/visao";
import { formatarReais } from "@/features/financeiro/painel";

/** O que está aberto, pela URL: `?conta=<chave>&subconta=<nome>` ou `?todas=despesa`. */
export type Aberta = { conta?: string; subconta?: string; todas?: string };

/** Monta o endereço da própria tela trocando o que está aberto (`null` fecha). */
export type LinkDaConta = (troca: { conta?: string | null; subconta?: string | null; todas?: string | null }) => string;

/**
 * "Para onde foi" (ou "De onde veio") que abre: a conta mostra as subcontas
 * dela; a subconta, os lançamentos. O plano da Bica tem 32 contas e mais de
 * 300 subcontas — a profundidade é o valor do dado, e a lista de 8 contas
 * com "Outras" a esconde. "Outras" também abre: mostra todas as contas.
 *
 * Tudo pela URL, sem JavaScript; voltar é o link do caminho ou o do navegador.
 */
export function AbrirConta({
  lancamentos,
  titulo,
  vazio,
  natureza,
  aberta,
  link,
}: {
  /** Os lançamentos do mês, de UMA natureza. */
  lancamentos: readonly LancamentoDoEscopo[];
  titulo: string;
  vazio: string;
  natureza: "despesa" | "receita";
  aberta: Aberta;
  link: LinkDaConta;
}) {
  const soma = total(lancamentos);
  const contas = porConta(lancamentos);
  const conta = contas.find((c) => c.chave === aberta.conta);
  const subcontas = conta ? porSubconta(lancamentos, conta.chave) : [];
  const subconta = conta && subcontas.find((s) => s.subconta === aberta.subconta);

  let corpo: React.ReactNode;
  if (contas.length === 0) {
    corpo = <p className="text-sm text-texto-suave">{vazio}</p>;
  } else if (conta && subconta) {
    const itens = daSubconta(lancamentos, conta.chave, subconta.subconta);
    corpo = (
      <ul className="-mx-5 divide-y divide-borda">
        {itens.map((l) => (
          <li key={l.lancamento_id} className="flex items-start justify-between gap-3 px-5 py-2.5 text-sm">
            <span className="min-w-0">
              <span className="block">{l.descricao}</span>
              {l.unidade_nome ? <span className="block text-texto-suave">{l.unidade_nome}</span> : null}
            </span>
            <span className="shrink-0 tabular-nums">{formatarReais(l.valor)}</span>
          </li>
        ))}
      </ul>
    );
  } else if (conta) {
    corpo = (
      <Lista
        itens={subcontas.map((s) => ({
          chave: s.subconta,
          nome: s.subconta,
          total: s.total,
          nota: s.lancamentos === 1 ? "1 lançamento" : `${s.lancamentos} lançamentos`,
          href: link({ conta: conta.chave, subconta: s.subconta, todas: null }),
        }))}
        soma={conta.total}
        titulo={conta.nome}
      />
    );
  } else {
    const todas = aberta.todas === natureza;
    const mostradas = todas || contas.length <= RUBRICAS_NO_GRAFICO + 1 ? contas : contas.slice(0, RUBRICAS_NO_GRAFICO);
    const resto = contas.slice(mostradas.length);
    corpo = (
      <>
        <Lista
          itens={mostradas.map((c) => ({
            chave: c.chave,
            nome: c.nome,
            total: c.total,
            href: link({ conta: c.chave, subconta: null, todas: null }),
          }))}
          soma={soma}
          titulo={titulo}
        />
        {resto.length ? (
          <Link
            href={link({ todas: natureza, conta: null, subconta: null })}
            className="mt-3 flex min-h-11 items-center justify-between gap-3 rounded-md text-sm hover:bg-fundo-hover"
          >
            <span className="font-medium">Outras ({resto.length} contas) — ver todas</span>
            <span className="tabular-nums">{formatarReais(total(lancamentos.filter((l) => resto.some((r) => r.chave === l.rubrica_chave))))}</span>
          </Link>
        ) : null}
        {todas && contas.length > RUBRICAS_NO_GRAFICO + 1 ? (
          <Link href={link({ todas: null })} className="mt-3 inline-flex min-h-11 items-center text-sm text-texto-suave underline hover:text-texto">
            Mostrar só as {RUBRICAS_NO_GRAFICO} maiores
          </Link>
        ) : null}
      </>
    );
  }

  return (
    <section>
      <h2 className="flex items-baseline justify-between gap-3 text-lg">
        <span>{titulo}</span>
        <span className="text-sm text-texto-suave tabular-nums">{formatarReais(soma)}</span>
      </h2>
      <div className="superficie mt-3 p-5">
        {conta ? (
          <nav aria-label={`Caminho em ${titulo}`} className="mb-4 flex flex-wrap items-center gap-1 text-sm">
            <Link href={link({ conta: null, subconta: null })} className="inline-flex min-h-11 items-center text-texto-suave underline hover:text-texto">
              Todas as contas
            </Link>
            <ChevronRight aria-hidden strokeWidth={1.5} className="size-4 text-texto-suave" />
            {subconta ? (
              <>
                <Link href={link({ conta: conta.chave, subconta: null })} className="inline-flex min-h-11 items-center text-texto-suave underline hover:text-texto">
                  {conta.nome}
                </Link>
                <ChevronRight aria-hidden strokeWidth={1.5} className="size-4 text-texto-suave" />
                <span aria-current="page" className="font-medium">
                  {subconta.subconta} · <span className="tabular-nums">{formatarReais(subconta.total)}</span>
                </span>
              </>
            ) : (
              <span aria-current="page" className="font-medium">
                {conta.nome} · <span className="tabular-nums">{formatarReais(conta.total)}</span>
              </span>
            )}
          </nav>
        ) : null}
        {corpo}
      </div>
    </section>
  );
}

function Lista({
  itens,
  soma,
  titulo,
}: {
  itens: { chave: string; nome: string; total: number; nota?: string; href: string }[];
  soma: number;
  titulo: string;
}) {
  return (
    <ul className="-mx-2 grid gap-1">
      {itens.map((i) => (
        <li key={i.chave}>
          <Link href={i.href} className="grid min-h-11 gap-1 rounded-md px-2 py-1.5 hover:bg-fundo-hover">
            <span className="flex items-baseline justify-between gap-3 text-sm">
              <span className="flex items-center gap-1 font-medium">
                {i.nome}
                <ChevronRight aria-hidden strokeWidth={1.5} className="size-4 text-texto-suave" />
              </span>
              <span className="tabular-nums">{formatarReais(i.total)}</span>
            </span>
            <BarraProgresso parte={i.total} total={soma} rotulo={`${i.nome}: parte de ${titulo.toLowerCase()}`} />
            {i.nota ? <span className="text-xs text-texto-suave">{i.nota}</span> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
