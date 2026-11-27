import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

import { configuracaoDeTelas } from "@/features/acessos/queries";
import { temPermissao } from "@/lib/auth/sessao";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";

import { TelaTelas } from "./tela-telas";

export const metadata: Metadata = { title: "Telas por contrato · Portal 3e" };

export default paginaProtegida(
  { tipo: "interno", modulo: "administracao", acao: "ver" },
  async function PaginaTelas() {
    const [configuracao, podeEditar] = await Promise.all([
      configuracaoDeTelas(),
      temPermissao("administracao", "editar"),
    ]);

    return (
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <Link
          href="/admin/acessos"
          className="mb-4 inline-flex items-center gap-1 text-sm text-texto-suave hover:text-texto"
        >
          <ChevronLeft aria-hidden strokeWidth={1.5} className="size-4" />
          Acessos
        </Link>

        <h1 className="mb-1 text-xl font-semibold">Telas por contrato</h1>
        <p className="mb-5 max-w-2xl text-sm text-texto-suave">
          O perfil diz o que cada pessoa pode fazer; aqui o contrato diz o que mostra à empresa, ao cliente e ao
          funcionário. Esconder vale na hora e tira também o acesso ao dado, não só o botão. Toda alteração vai para a
          auditoria com o estado anterior e o novo.
        </p>

        <TelaTelas configuracao={configuracao} podeEditar={podeEditar} />
      </main>
    );
  },
);
