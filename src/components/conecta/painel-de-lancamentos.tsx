import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import {
  competencias,
  doMes,
  rotuloDoMes,
  total,
  totaisPorRubrica,
  type LancamentoDoEscopo,
} from "@/features/alimentacoes/resumo";
import { formatarData } from "@/features/documentos/formato";
import { formatarReais } from "@/features/financeiro/painel";
import { cn } from "@/lib/utils";

/**
 * Lançamentos conferidos do Conecta, do jeito que quem é de fora lê: um mês
 * por vez, o total, para onde foi (por rubrica) e a lista. Serve à empresa e
 * ao produtor — o recorte de quem vê o quê já veio do banco (0033).
 *
 * Filtros pela URL (`?mes=2026-11-01&propriedade=<id>`), sem JavaScript.
 */
export function PainelDeLancamentos({
  lancamentos,
  base,
  mes,
  propriedade,
  propriedades,
}: {
  lancamentos: LancamentoDoEscopo[];
  /** Caminho da própria tela, para montar os links dos filtros. */
  base: string;
  mes: string | undefined;
  propriedade: string | undefined;
  /** Opções de propriedade; com uma só, o filtro nem aparece. */
  propriedades: { id: string; nome: string }[];
}) {
  const daPropriedade = propriedade ? lancamentos.filter((l) => l.unidade_id === propriedade) : lancamentos;
  const meses = competencias(daPropriedade);
  const atual = mes && meses.includes(mes) ? mes : meses[0];
  const doMesAtual = atual ? doMes(daPropriedade, atual) : [];
  const indice = atual ? meses.indexOf(atual) : -1;
  const anterior = indice >= 0 ? meses[indice + 1] : undefined;
  const seguinte = indice > 0 ? meses[indice - 1] : undefined;

  const link = (troca: { mes?: string; propriedade?: string | null }) => {
    const p = new URLSearchParams();
    const m = troca.mes ?? atual;
    const prop = troca.propriedade === undefined ? propriedade : troca.propriedade;
    if (m) p.set("mes", m);
    if (prop) p.set("propriedade", prop);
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
              <p className="text-[28px] font-semibold leading-tight tracking-tight tabular-nums">
                {formatarReais(total(doMesAtual))}
              </p>
              <p className="text-sm text-texto-suave">
                {doMesAtual.length === 1 ? "1 lançamento" : `${doMesAtual.length} lançamentos`}
              </p>
            </div>
            <SetaMes href={seguinte ? link({ mes: seguinte }) : undefined} rotulo="Mês seguinte" icone="seguinte" />
          </div>

          <section className="superficie p-5">
            <h2 className="text-base font-semibold">Por rubrica</h2>
            <ul className="mt-3 grid gap-3">
              {totaisPorRubrica(doMesAtual).map((r) => {
                const totalDoMes = total(doMesAtual);
                const pct = totalDoMes > 0 ? Math.floor((r.total / totalDoMes) * 100) : 0;
                return (
                  <li key={r.rubrica} className="grid gap-1">
                    <span className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="font-medium">{r.rubrica}</span>
                      <span className="tabular-nums">{formatarReais(r.total)}</span>
                    </span>
                    <span
                      role="img"
                      aria-label={`${r.rubrica}: ${pct}% do mês`}
                      className="block h-2 overflow-hidden rounded-sm border border-borda bg-fundo-alt"
                    >
                      <span className="block h-full bg-texto-suave" style={{ width: `${pct}%` }} />
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="superficie">
            <h2 className="border-b border-borda px-5 py-3 text-base font-semibold">Lançamentos do mês</h2>
            <ul className="divide-y divide-borda">
              {doMesAtual.map((l) => (
                <li key={l.lancamento_id} className="flex items-start justify-between gap-3 px-5 py-3">
                  <span className="min-w-0">
                    <span className="block font-medium">{l.descricao}</span>
                    <span className="block text-sm text-texto-suave">
                      {l.rubrica}
                      {l.unidade_nome ? ` · ${l.unidade_nome}` : ""} · lançado em {formatarData(l.lancado_em)}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums">{formatarReais(l.valor)}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

function Filtro({ href, ativo, children }: { href: string; ativo: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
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
