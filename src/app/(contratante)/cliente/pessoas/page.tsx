import type { Metadata } from "next";

import { TelaQuadro } from "@/components/tela-quadro";
import { quadroDoContratante } from "@/features/contratante/queries";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";

export const metadata: Metadata = { title: "Funcionários · Portal 3e" };

/**
 * Quadro alocado, visto pelo contratante (F5.1). Só os campos de docs/02 —
 * e não porque a tela escolhe: é tudo o que `quadro_do_contratante` devolve.
 */
export default paginaProtegida(
  { tipo: "contratante", modulo: "pessoas", acao: "ver" },
  async function PaginaPessoasCliente() {
    const quadro = await quadroDoContratante();
    return (
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        <h1 className="mb-1 text-xl">Funcionários</h1>
        <p className="mb-5 text-sm text-texto-suave">Quem está alocado hoje nos seus contratos e unidades.</p>
        <TelaQuadro dados={quadro} />
      </main>
    );
  },
);
