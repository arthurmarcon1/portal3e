import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Lock } from "lucide-react";

import { AbrirConta } from "@/components/conecta/abrir-conta";
import { CartoesDoBalanco } from "@/components/conecta/balanco-do-mes";
import { LinhaDoAno } from "@/components/conecta/linha-do-ano";
import { linksDaVisao } from "@/components/conecta/link-da-visao";
import { PropriedadeContraPropriedade } from "@/components/conecta/propriedade-contra-propriedade";
import { SaldoDasContas } from "@/components/conecta/saldo-das-contas";
import { contasDoContrato, mesesFechados } from "@/features/alimentacoes/contas";
import { lancamentosDoEscopo } from "@/features/alimentacoes/do-escopo";
import { daPropriedade } from "@/features/alimentacoes/folha";
import { competencias, doMes, entradas, rotuloDoMes, saidas } from "@/features/alimentacoes/resumo";
import { mesDaBusca, saldosDoMes } from "@/features/alimentacoes/visao";
import { idValido } from "@/features/documentos/entrega";
import { formatarData } from "@/features/documentos/formato";
import { propriedadesDaEmpresa } from "@/features/empresa/queries";
import { temPermissao } from "@/lib/auth/sessao";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";

export const metadata: Metadata = { title: "Cliente · Portal 3e" };

type Busca = { mes?: string; conta?: string; subconta?: string; todas?: string; comparar?: string };

/**
 * Um cliente da empresa, para fechar o mês dele: o ano inteiro no topo, o mês
 * escolhido embaixo. O recorte é do banco — `lancamentos_conecta_do_escopo()`
 * só devolve contrato do escopo (0033); contrato fora dele chega vazio e dá
 * 404, como contrato que não existe.
 *
 * O custo da empresa para atender (0037) fica fora, como no início: aqui é o
 * movimento do cliente.
 */
export default paginaProtegida(
  { tipo: "empresa", modulo: "alimentacoes", acao: "ver" },
  async function PaginaClienteDaEmpresa({
    params,
    searchParams,
  }: {
    params: Promise<{ id: string }>;
    searchParams: Promise<Busca>;
  }) {
    const [{ id }, busca] = await Promise.all([params, searchParams]);
    if (!idValido(id)) notFound();
    const [todos, propriedades, contas, fechados] = await Promise.all([
      lancamentosDoEscopo(),
      (await temPermissao("contratos", "ver")) ? propriedadesDaEmpresa() : [],
      contasDoContrato(id),
      mesesFechados(id),
    ]);
    const lancamentos = daPropriedade(todos.filter((l) => l.contrato_id === id));
    const doContrato = propriedades.filter((p) => p.contrato_id === id);
    if (lancamentos.length === 0 && doContrato.length === 0) notFound();

    const meses = competencias(lancamentos);
    const pedido = mesDaBusca(busca.mes);
    // Mês pedido vale mesmo sem lançamento (clicar num mês vazio da linha do
    // ano mostra o vazio); sem pedido, o mais recente COM lançamento.
    const mes = pedido ?? meses[0];
    const doMesAtual = mes ? doMes(lancamentos, mes) : [];
    const base = `/empresa/contratos/${id}`;
    const aberta = { conta: busca.conta, subconta: busca.subconta, todas: busca.todas };
    const comparar = busca.comparar === "ano" ? "ano" : undefined;
    const { doMes: link, daConta, daComparacao } = linksDaVisao(base, mes, aberta, comparar);
    const cliente = doContrato[0]?.cliente;
    const numero = doContrato[0]?.contrato_numero ?? lancamentos[0]?.contrato_numero;

    return (
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        <Link href="/empresa" className="mb-4 inline-flex min-h-11 items-center gap-1 text-sm text-texto-suave hover:text-texto">
          <ChevronLeft aria-hidden strokeWidth={1.5} className="size-4" />
          Início
        </Link>
        <h1 className="text-2xl font-semibold">{cliente ?? "Cliente"}</h1>
        <p className="mt-1 text-sm text-texto-suave">
          Contrato {numero}
          {doContrato.length ? ` · ${doContrato.map((p) => p.nome).join(", ")}` : ""}
        </p>

        {!mes ? (
          <p className="superficie mt-6 px-4 py-8 text-center text-texto-suave">
            Nenhum lançamento conferido neste contrato ainda.
          </p>
        ) : (
          <>
            <div className="mt-6">
              <LinhaDoAno lancamentos={lancamentos} mes={mes} link={link} />
            </div>
            {contas.length ? (
              <div className="mt-4">
                <SaldoDasContas saldos={saldosDoMes(contas, mes)} mes={mes} />
              </div>
            ) : null}

            <div className="mt-8 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="text-lg first-letter:uppercase">{rotuloDoMes(mes)}</h2>
              {fechados.has(mes) ? (
                <span className="inline-flex items-center gap-1 text-sm text-texto-suave">
                  <Lock aria-hidden strokeWidth={1.5} className="size-3.5" />
                  Mês fechado em {formatarData(fechados.get(mes)!)}
                </span>
              ) : (
                <span className="text-sm text-texto-suave">Mês em aberto</span>
              )}
            </div>
            <div className="mt-3 grid gap-4 sm:grid-cols-3">
              <CartoesDoBalanco
                lancamentos={doMesAtual}
                mes={mes}
                href={`/empresa/lancamentos?mes=${mes}${doContrato.length === 1 ? `&propriedade=${doContrato[0].id}` : ""}`}
              />
            </div>
            <div id="contas" className="mt-8 grid scroll-mt-4 gap-8 lg:grid-cols-2">
              <AbrirConta
                lancamentos={saidas(doMesAtual)}
                titulo="Para onde foi"
                vazio="Nenhuma saída no mês."
                natureza="despesa"
                aberta={aberta}
                link={daConta}
              />
              <AbrirConta
                lancamentos={entradas(doMesAtual)}
                titulo="De onde veio"
                vazio="Nenhuma entrada no mês."
                natureza="receita"
                aberta={aberta}
                link={daConta}
              />
            </div>
            <div className="mt-8">
              <PropriedadeContraPropriedade
                lancamentos={lancamentos}
                mes={mes}
                periodo={comparar ?? "mes"}
                hrefPeriodo={daComparacao}
                hrefConta={(chave) => daConta({ conta: chave, subconta: null, todas: null })}
              />
            </div>
          </>
        )}
      </main>
    );
  },
);
