import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";

/** Monta o link de uma lista mantendo os filtros; valor vazio sai da URL. */
export function linkDaLista(base: string, parametros: Record<string, string | number | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(parametros)) if (v !== undefined && v !== "") p.set(k, String(v));
  return p.size ? `${base}?${p}` : base;
}

/** Abas de uma lista, cada uma um link — com a contagem, quando ajuda a decidir. */
export function Abas({ rotulo, abas }: { rotulo: string; abas: { href: string; texto: string; ativa: boolean; contagem?: number }[] }) {
  return (
    <nav aria-label={rotulo} className="mb-4 flex gap-1 overflow-x-auto border-b border-borda-superficie">
      {abas.map((a) => (
        <Link
          key={a.texto}
          href={a.href}
          scroll={false}
          aria-current={a.ativa ? "page" : undefined}
          className={cn(
            "-mb-px inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm",
            a.ativa ? "border-acao font-medium text-acao" : "border-transparent text-texto-suave hover:text-texto",
          )}
        >
          {a.texto}
          {a.contagem !== undefined ? (
            <span className={cn("rounded-full px-2 py-0.5 text-xs tabular-nums", a.ativa ? "bg-acao-suave" : "bg-fundo-hover")}>{a.contagem}</span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}

export function Paginacao({ pagina, porPagina, total, link }: { pagina: number; porPagina: number; total: number; link: (p: number) => string }) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  if (paginas === 1) return null;
  const classe = "inline-flex min-h-11 items-center gap-1 rounded-md border border-borda-superficie bg-fundo px-3 hover:bg-fundo-hover";
  return (
    <nav aria-label="Páginas" className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
      <span className="text-texto-suave tabular-nums">
        {(pagina - 1) * porPagina + 1}–{Math.min(pagina * porPagina, total)} de {total}
      </span>
      <span className="flex gap-2">
        {pagina > 1 ? (
          <Link href={link(pagina - 1)} className={classe}>
            <ChevronLeft aria-hidden strokeWidth={1.5} className="size-4" /> Anterior
          </Link>
        ) : null}
        {pagina < paginas ? (
          <Link href={link(pagina + 1)} className={classe}>
            Próxima <ChevronRight aria-hidden strokeWidth={1.5} className="size-4" />
          </Link>
        ) : null}
      </span>
    </nav>
  );
}

/** `?pagina=` que veio da URL: inteiro de 1 em diante. */
export function paginaDaBusca(valor: string | undefined): number {
  const n = Number(valor);
  return Number.isInteger(n) && n >= 1 && n <= 100_000 ? n : 1;
}
