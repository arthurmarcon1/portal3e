import type { Metadata } from "next";

import { PainelDeLancamentos } from "@/components/conecta/painel-de-lancamentos";
import { lancamentosDoEscopo } from "@/features/alimentacoes/do-escopo";
import { propriedadesDaEmpresa } from "@/features/empresa/queries";
import { temPermissao } from "@/lib/auth/sessao";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";

export const metadata: Metadata = { title: "Lançamentos · Portal 3e" };

type Busca = { mes?: string; propriedade?: string; pagina?: string };

export default paginaProtegida(
  { tipo: "empresa", modulo: "alimentacoes", acao: "ver" },
  async function PaginaLancamentosEmpresa({ searchParams }: { searchParams: Promise<Busca> }) {
    const busca = await searchParams;
    const [lancamentos, propriedades] = await Promise.all([
      lancamentosDoEscopo(),
      (await temPermissao("contratos", "ver")) ? propriedadesDaEmpresa() : [],
    ]);

    return (
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6">
        <h1 className="text-2xl font-semibold">Lançamentos</h1>
        <p className="mb-5 mt-1 text-sm text-texto-suave">
          O que cada propriedade movimentou, já conferido pela equipe. O custo da empresa para atender fica no cartão próprio da tela inicial.
        </p>
        <PainelDeLancamentos
          lancamentos={lancamentos}
          base="/empresa/lancamentos"
          mes={busca.mes}
          propriedade={busca.propriedade}
          pagina={Number(busca.pagina) || 1}
          propriedades={propriedades.map((p) => ({ id: p.id, nome: p.nome }))}
        />
      </main>
    );
  },
);
