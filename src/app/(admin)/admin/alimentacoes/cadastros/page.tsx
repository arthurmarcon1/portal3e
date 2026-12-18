import type { Metadata } from "next";

import { FiltrosNaUrl } from "@/components/filtros-na-url";
import { Abas, linkDaLista } from "@/components/navegacao-de-lista";
import { filtroDeCliente } from "@/features/movimento/filtros";
import { cadastrosDoCliente, contratosDoConecta } from "@/features/movimento/queries";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";
import { temPermissao } from "@/lib/auth/sessao";

import { ContasDoCliente, FornecedoresDoCliente, PlanoDoCliente } from "./cadastros";

export const metadata: Metadata = { title: "Cadastros do cliente · Portal 3e" };

const BASE = "/admin/alimentacoes/cadastros";
type Busca = { contrato?: string; ver?: string };

/** Contas bancárias, plano de contas e fornecedores de um cliente (0054). Nada se apaga: desativa. */
export default paginaProtegida(
  { tipo: "interno", modulo: "alimentacoes", acao: "ver" },
  async function PaginaCadastros({ searchParams }: { searchParams: Promise<Busca> }) {
    const busca = await searchParams;
    const contratos = await contratosDoConecta();
    const contrato = contratos.find((c) => c.id === busca.contrato) ?? contratos[0];
    const ver = busca.ver === "plano" || busca.ver === "fornecedores" ? busca.ver : "contas";
    const [podeEditar, cadastros] = await Promise.all([
      temPermissao("alimentacoes", "editar"),
      contrato ? cadastrosDoCliente(contrato.id) : { contas: [], plano: [], fornecedores: [] },
    ]);
    const aba = (v: string) => linkDaLista(BASE, { contrato: contrato?.id, ver: v });
    const ativos = <T,>(itens: T[], ativo: (i: T) => boolean) => itens.filter(ativo).length;

    return (
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <h1 className="mb-1 text-xl font-semibold">Cadastros do cliente</h1>
        <p className="mb-5 text-sm text-texto-suave">Vale para todos os contratos do cliente. O que já foi usado não se apaga: desative, e ele some das listas.</p>
        {!contrato ? (
          <p className="superficie px-4 py-12 text-center font-medium">Nenhum contrato ativo no seu escopo.</p>
        ) : (
          <>
            <FiltrosNaUrl base={BASE} fixos={{ ver: busca.ver }} listas={[filtroDeCliente(contratos, contrato.id)]} />
            <Abas
              rotulo="Cadastro"
              abas={[
                { href: aba("contas"), texto: "Contas bancárias", ativa: ver === "contas", contagem: ativos(cadastros.contas, (c) => c.ativo) },
                { href: aba("plano"), texto: "Plano de contas", ativa: ver === "plano", contagem: ativos(cadastros.plano, (c) => c.ativa) },
                { href: aba("fornecedores"), texto: "Fornecedores", ativa: ver === "fornecedores", contagem: ativos(cadastros.fornecedores, (c) => c.ativo) },
              ]}
            />
            {ver === "contas" ? (
              <ContasDoCliente key={contrato.id} contrato={contrato.id} contas={cadastros.contas} podeEditar={podeEditar} />
            ) : ver === "plano" ? (
              <PlanoDoCliente key={contrato.id} contrato={contrato.id} plano={cadastros.plano} podeEditar={podeEditar} />
            ) : (
              <FornecedoresDoCliente key={contrato.id} contrato={contrato.id} fornecedores={cadastros.fornecedores} podeEditar={podeEditar} />
            )}
          </>
        )}
      </main>
    );
  },
);
