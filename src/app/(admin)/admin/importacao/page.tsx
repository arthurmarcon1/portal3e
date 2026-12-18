import type { Metadata } from "next";

import { clientesParaImportar, mapeamentosSalvos } from "@/features/importacao-livro-caixa/queries";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";

import { TelaImportacaoDeLancamentos } from "./tela-importacao";

export const metadata: Metadata = { title: "Importar lançamentos · Portal 3e" };

/**
 * Importação do livro caixa de um cliente (0052): é por aqui que todo cliente
 * novo entra. O script `npm run livro-caixa:importar` continua valendo para
 * carga grande e para quando a tela falhar.
 */
export default paginaProtegida(
  { tipo: "interno", modulo: "importacao", acao: "criar" },
  async function PaginaImportacao() {
    const [clientes, mapeamentos] = await Promise.all([clientesParaImportar(), mapeamentosSalvos()]);

    return (
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <h1 className="mb-1 text-xl font-semibold">Importar lançamentos</h1>
        <p className="mb-6 max-w-3xl text-sm text-texto-suave">
          O livro caixa do cliente, em planilha, vira lançamentos do Conecta. Você confere o que o Portal leu e
          vê a conta inteira antes de gravar. Importar a mesma planilha de novo não duplica nada.
        </p>

        <TelaImportacaoDeLancamentos clientes={clientes} mapeamentos={mapeamentos} />
      </main>
    );
  },
);
