import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { PorRubrica } from "@/components/conecta/balanco-do-mes";
import { daPropriedade } from "@/features/alimentacoes/folha";
import {
  balanco,
  competencias,
  doMes,
  entradas,
  paginar,
  rotuloCurtoDoMes,
  rotuloDoMes,
  saidas,
  type LancamentoDoEscopo,
} from "@/features/alimentacoes/resumo";
import { formatarData } from "@/features/documentos/formato";
import { formatarReais } from "@/features/financeiro/painel";
import { cn } from "@/lib/utils";

/**
 * Lançamentos conferidos do Conecta, do jeito que quem é de fora lê: um mês
 * por vez, entradas, saídas e resultado (nunca somados — 0038), para onde foi
 * e de onde veio (por rubrica) e a lista. Serve à empresa e
 * ao produtor — o recorte de quem vê o quê já veio do banco (0033).
 *
 * Filtros pela URL (`?mes=2026-11-01&propriedade=<id>&pagina=2`), sem
 * JavaScript. Um mês por vez, escolhido nos botões de mês, e a lista em
 * páginas de 25: um ano de livro caixa passa de 950 lançamentos.
 *
 * O "Custo para atender" (custo da empresa, 0037) fica fora de tudo aqui —
 * totais, resultado, rubricas, lista e contagem —, como na tela inicial: é
 * o movimento da propriedade, não o custo da empresa (docs/06). Ele tem o
 * cartão próprio em /empresa. O produtor nem recebe essas linhas do banco.
 */
export function PainelDeLancamentos({
  lancamentos,
  base,
  mes,
  propriedade,
  propriedades,
  pagina,
}: {
  lancamentos: LancamentoDoEscopo[];
  /** Caminho da própria tela, para montar os links dos filtros. */
  base: string;
  mes: string | undefined;
  propriedade: string | undefined;
  /** Opções de propriedade; com uma só, o filtro nem aparece. */
  propriedades: { id: string; nome: string }[];
  /** `?pagina=` da URL, a partir de 1. */
  pagina?: number;
}) {
  const movimento = daPropriedade(lancamentos);
  const daUnidade = propriedade ? movimento.filter((l) => l.unidade_id === propriedade) : movimento;
  const meses = competencias(daUnidade);
  const atual = mes && meses.includes(mes) ? mes : meses[0];
  const doMesAtual = atual ? doMes(daUnidade, atual) : [];
  const lista = paginar(doMesAtual, pagina);
  const b = balanco(doMesAtual);
  const indice = atual ? meses.indexOf(atual) : -1;
  const anterior = indice >= 0 ? meses[indice + 1] : undefined;
  const seguinte = indice > 0 ? meses[indice - 1] : undefined;

  // Trocar de mês ou de propriedade volta para a página 1.
  const link = (troca: { mes?: string; propriedade?: string | null; pagina?: number }) => {
    const p = new URLSearchParams();
    const m = troca.mes ?? atual;
    const prop = troca.propriedade === undefined ? propriedade : troca.propriedade;
    if (m) p.set("mes", m);
    if (prop) p.set("propriedade", prop);
    if (troca.pagina && troca.pagina > 1) p.set("pagina", String(troca.pagina));
    const q = p.toString();
    return q ? `${base}?${q}` : base;
  };

  return (
    <div className="grid gap-4">
      {propriedades.length > 1 ? (
        <nav aria-label="Propriedade" className="flex flex-wrap gap-2">
          <Filtro href={link({ propriedade: null })} ativo={!propriedade}>
            Todas
          </Filtro>
          {propriedades.map((p) => (
            <Filtro key={p.id} href={link({ propriedade: p.id })} ativo={propriedade === p.id}>
              {p.nome}
            </Filtro>
          ))}
        </nav>
      ) : null}

      {meses.length > 1 ? (
        <nav aria-label="Mês" className="flex flex-wrap gap-2">
          {[...meses].reverse().map((m) => (
            <Filtro key={m} href={link({ mes: m })} ativo={m === atual} rotulo={rotuloDoMes(m)}>
              {rotuloCurtoDoMes(m)}
            </Filtro>
          ))}
        </nav>
      ) : null}

      {!atual ? (
        <p className="superficie px-4 py-8 text-center text-texto-suave">
          Nenhum lançamento conferido ainda. Os lançamentos aparecem aqui depois que a equipe confere o
          que foi enviado.
        </p>
      ) : (
        <>
          <div className="superficie flex items-center justify-between gap-3 p-4">
            <SetaMes href={anterior ? link({ mes: anterior }) : undefined} rotulo="Mês anterior" icone="anterior" />
            <div className="text-center">
              <p className="text-sm text-texto-suave first-letter:uppercase">{rotuloDoMes(atual)}</p>
              <p
                className={cn(
                  "text-[28px] font-semibold leading-tight tracking-tight tabular-nums",
                  b.resultado < 0 && "text-erro",
                )}
              >
                {formatarReais(b.resultado)}
              </p>
              <p className="text-sm text-texto-suave tabular-nums">
                resultado: {formatarReais(b.entradas)} de entradas − {formatarReais(b.saidas)} de saídas
              </p>
              <p className="text-sm text-texto-suave">
                {doMesAtual.length === 1 ? "1 lançamento" : `${doMesAtual.length} lançamentos`}
              </p>
            </div>
            <SetaMes href={seguinte ? link({ mes: seguinte }) : undefined} rotulo="Mês seguinte" icone="seguinte" />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <PorRubrica lancamentos={saidas(doMesAtual)} titulo="Saídas" vazio="Nenhuma saída no mês." comoSecao={false} />
            <PorRubrica lancamentos={entradas(doMesAtual)} titulo="Entradas" vazio="Nenhuma entrada no mês." comoSecao={false} />
          </div>

          <section className="superficie">
            <h2 className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-borda px-5 py-3 text-base font-semibold">
              <span>Lançamentos do mês</span>
              {lista.paginas > 1 ? (
                <span className="text-sm font-normal text-texto-suave tabular-nums">
                  {lista.de}–{lista.ate} de {doMesAtual.length}
                </span>
              ) : null}
            </h2>
            <ul className="divide-y divide-borda">
              {lista.itens.map((l) => (
                <li key={l.lancamento_id} className="flex items-start justify-between gap-3 px-5 py-3">
                  <span className="min-w-0">
                    <span className="block font-medium">{l.descricao}</span>
                    <span className="block text-sm text-texto-suave">
                      {l.rubrica}
                      {l.unidade_nome ? ` · ${l.unidade_nome}` : ""} · lançado em {formatarData(l.lancado_em)}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {l.natureza === "receita" ? "+ " : "− "}
                    {formatarReais(l.valor)}
                    <span className="sr-only">{l.natureza === "receita" ? " (entrada)" : " (saída)"}</span>
                  </span>
                </li>
              ))}
            </ul>
            {lista.paginas > 1 ? (
              <nav aria-label="Páginas da lista" className="flex items-center justify-between gap-3 border-t border-borda px-5 py-3">
                <Pagina href={lista.pagina > 1 ? link({ pagina: lista.pagina - 1 }) : undefined} icone="anterior">
                  Anterior
                </Pagina>
                <span className="text-sm text-texto-suave tabular-nums">
                  Página {lista.pagina} de {lista.paginas}
                </span>
                <Pagina href={lista.pagina < lista.paginas ? link({ pagina: lista.pagina + 1 }) : undefined} icone="seguinte">
                  Próxima
                </Pagina>
              </nav>
            ) : null}
          </section>
        </>
      )}
    </div>
  );
}

function Pagina({ href, icone, children }: { href: string | undefined; icone: "anterior" | "seguinte"; children: React.ReactNode }) {
  const Icone = icone === "anterior" ? ChevronLeft : ChevronRight;
  const classe = "inline-flex min-h-11 items-center gap-1 rounded-md border border-borda px-3 text-sm";
  const corpo = (
    <>
      {icone === "anterior" ? <Icone aria-hidden strokeWidth={1.5} className="size-4" /> : null}
      {children}
      {icone === "seguinte" ? <Icone aria-hidden strokeWidth={1.5} className="size-4" /> : null}
    </>
  );
  if (!href) return <span className={cn(classe, "opacity-40")}>{corpo}</span>;
  return (
    <Link href={href} className={cn(classe, "hover:bg-fundo-hover")}>
      {corpo}
    </Link>
  );
}

function Filtro({
  href,
  ativo,
  rotulo,
  children,
}: {
  href: string;
  ativo: boolean;
  /** Nome por extenso para leitor de tela, quando o texto visível é abreviado. */
  rotulo?: string;
  children: React.ReactNode;
}) {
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

function SetaMes({ href, rotulo, icone }: { href: string | undefined; rotulo: string; icone: "anterior" | "seguinte" }) {
  const Icone = icone === "anterior" ? ChevronLeft : ChevronRight;
  const classe = "grid size-11 shrink-0 place-content-center rounded-md border border-borda";
  if (!href) {
    return (
      <span aria-hidden className={cn(classe, "opacity-40")}>
        <Icone strokeWidth={1.5} className="size-5" />
      </span>
    );
  }
  return (
    <Link href={href} aria-label={rotulo} className={cn(classe, "hover:bg-fundo-hover")}>
      <Icone strokeWidth={1.5} className="size-5" />
    </Link>
  );
}
