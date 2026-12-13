import type { Metadata } from "next";

import { PainelDeLancamentos } from "@/components/conecta/painel-de-lancamentos";
import { lancamentosDoEscopo } from "@/features/alimentacoes/do-escopo";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";

export const metadata: Metadata = { title: "Lançamentos · Portal 3e" };

type Busca = { mes?: string; propriedade?: string; pagina?: string };

/**
 * Lançamentos do produtor: o que as propriedades dele movimentaram, já
 * conferido pela equipe. Só as unidades do escopo — o recorte é da função
 * `lancamentos_conecta_do_escopo()` (0033/0034), não desta tela.
 */
export default paginaProtegida(
  { tipo: "contratante", modulo: "alimentacoes", acao: "ver" },
  async function PaginaLancamentosCliente({ searchParams }: { searchParams: Promise<Busca> }) {
    const [busca, lancamentos] = await Promise.all([searchParams, lancamentosDoEscopo()]);

    // As propriedades do filtro saem dos próprios lançamentos: o produtor só
    // escolhe entre o que tem movimento.
    const propriedades = [
      ...new Map(
        lancamentos.flatMap((l) => (l.unidade_id && l.unidade_nome ? [[l.unidade_id, l.unidade_nome] as const] : [])),
      ),
    ]
      .map(([id, nome]) => ({ id, nome }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

    return (
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6">
        <h1 className="text-xl">Lançamentos</h1>
        <p className="mb-5 mt-1 text-sm text-texto-suave">
          O que as suas propriedades movimentaram, já conferido pela equipe.
        </p>
        <PainelDeLancamentos
          lancamentos={lancamentos}
          base="/cliente/lancamentos"
          mes={busca.mes}
          propriedade={busca.propriedade}
          pagina={Number(busca.pagina) || 1}
          propriedades={propriedades}
        />
      </main>
    );
  },
);
