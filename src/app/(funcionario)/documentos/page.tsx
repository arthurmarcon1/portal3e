import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { BadgeStatus } from "@/components/badge-status";
import { formatarDataHora } from "@/features/documentos/formato";
import { documentosDoFuncionario, hojeEmBrasilia, pendencias } from "@/features/documentos/funcionario";
import { linhaDoPrazo, ROTULO_RESPOSTA, tituloParaFuncionario } from "@/features/funcionario/textos";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Documentos · Portal 3e" };

/**
 * Todos os documentos da pessoa, em duas listas: o que espera resposta, com
 * o prazo, e o resto. A RLS entrega só os dela; os sensíveis aparecem porque
 * são dela (docs/02, "o próprio funcionário sempre vê").
 */
export default paginaProtegida({ tipo: "funcionario" }, async function PaginaDocumentos() {
  const documentos = await documentosDoFuncionario();
  const abertas = pendencias(documentos);
  const outros = documentos.filter((d) => !abertas.includes(d));
  const hoje = hojeEmBrasilia();

  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 py-5">
      <h1 className="text-xl">Documentos</h1>

      {documentos.length === 0 ? (
        <p className="mt-2 text-texto-suave">
          Nenhum documento ainda. Quando a 3e publicar um espelho, um holerite ou um comunicado para você, ele
          aparece aqui.
        </p>
      ) : null}

      {abertas.length > 0 ? (
        <section aria-labelledby="esperando" className="mt-4">
          <h2 id="esperando" className="mb-2 font-medium">
            {abertas.length === 1 ? "1 esperando sua resposta" : `${abertas.length} esperando sua resposta`}
          </h2>
          <Lista>
            {abertas.map((d) => {
              const prazo = d.prazo_ciencia ? linhaDoPrazo(d.prazo_ciencia, hoje) : null;
              return (
                <Item key={d.id} href={`/documentos/${d.id}`} titulo={tituloParaFuncionario(d.titulo)}>
                  <span className="block text-sm text-texto-suave">{d.tipo_nome}</span>
                  {prazo ? (
                    <span className={cn("block text-sm", prazo.vencido ? "text-erro" : "text-alerta")}>{prazo.texto}</span>
                  ) : null}
                </Item>
              );
            })}
          </Lista>
        </section>
      ) : null}

      {outros.length > 0 ? (
        <section aria-labelledby="outros" className="mt-6">
          <h2 id="outros" className="mb-2 font-medium">
            {abertas.length > 0 ? "Os outros" : "Todos os seus documentos"}
          </h2>
          <Lista>
            {outros.map((d) => (
              <Item
                key={d.id}
                href={`/documentos/${d.id}`}
                titulo={tituloParaFuncionario(d.titulo)}
                selo={d.resposta ? <BadgeStatus status={d.resposta.tipo} rotulo={ROTULO_RESPOSTA[d.resposta.tipo]} /> : null}
              >
                <span className="block text-sm text-texto-suave">
                  {d.tipo_nome}
                  {d.publicado_em ? ` · ${formatarDataHora(d.publicado_em).slice(0, 10)}` : ""}
                </span>
              </Item>
            ))}
          </Lista>
        </section>
      ) : null}
    </main>
  );
});

function Lista({ children }: { children: React.ReactNode }) {
  return <ul className="divide-y divide-borda rounded-lg border border-borda">{children}</ul>;
}

function Item({
  href,
  titulo,
  selo,
  children,
}: {
  href: string;
  titulo: string;
  selo?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <li>
      <Link href={href} className="flex min-h-14 items-center justify-between gap-3 px-3 py-2">
        <span className="min-w-0">
          <span className="line-clamp-2 block">{titulo}</span>
          {children}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {selo}
          <ChevronRight aria-hidden strokeWidth={1.5} className="size-5 text-texto-suave" />
        </span>
      </Link>
    </li>
  );
}
