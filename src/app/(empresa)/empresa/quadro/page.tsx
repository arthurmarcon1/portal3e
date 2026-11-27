import type { Metadata } from "next";

import { TelaQuadro } from "@/components/tela-quadro";
import { quadroDaEmpresa } from "@/features/empresa/queries";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";

export const metadata: Metadata = { title: "Funcionários · Portal 3e" };

/** Quadro alocado nos contratos da empresa — os campos de `quadro_da_empresa()` e só eles. */
export default paginaProtegida(
  { tipo: "empresa", modulo: "pessoas", acao: "ver" },
  async function PaginaQuadroEmpresa() {
    const quadro = await quadroDaEmpresa();
    return (
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        <h1 className="text-2xl font-semibold">Funcionários</h1>
        <p className="mb-5 mt-1 text-sm text-texto-suave">Quem está alocado hoje nas suas propriedades.</p>
        <TelaQuadro dados={quadro} />
      </main>
    );
  },
);
