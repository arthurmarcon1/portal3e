import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Lock } from "lucide-react";

import { AbrirConta } from "@/components/conecta/abrir-conta";
import { APagarEReceber } from "@/components/conecta/a-pagar-e-receber";
import { CartoesDoBalanco } from "@/components/conecta/balanco-do-mes";
import { LinhaDoAno } from "@/components/conecta/linha-do-ano";
import { linksDaVisao } from "@/components/conecta/link-da-visao";
import { PropriedadeContraPropriedade } from "@/components/conecta/propriedade-contra-propriedade";
import { SaldoDasContas } from "@/components/conecta/saldo-das-contas";
import { TresNumeros } from "@/components/conecta/tres-numeros";
import { contasDoContrato, mesesFechados } from "@/features/alimentacoes/contas";
import { lancamentosDoEscopo } from "@/features/alimentacoes/do-escopo";
import { daPropriedade } from "@/features/alimentacoes/folha";
import { competencias, doMes, entradas, rotuloDoMes, saidas } from "@/features/alimentacoes/resumo";
import { anosComLancamento, mesDaBusca, saldosDoMes } from "@/features/alimentacoes/visao";
import { idValido } from "@/features/documentos/entrega";
import { formatarData } from "@/features/documentos/formato";
import { fraseDaDiferenca, mesesQueNaoFecham, oAnoEmTresNumeros } from "@/features/empresa/entrada";
import { formatarReais } from "@/features/financeiro/painel";
import { propriedadesDaEmpresa } from "@/features/empresa/queries";
import { previstosDoContrato } from "@/features/movimento/queries";
import { hojeEmBrasilia } from "@/features/documentos/funcionario";
import { temPermissao } from "@/lib/auth/sessao";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";

export const metadata: Metadata = { title: "Cliente · Portal 3e" };

type Busca = { mes?: string; ano?: string; conta?: string; subconta?: string; todas?: string; comparar?: string };

/**
 * Um cliente da empresa. Abre no ANO (2026-12-18): a linha do ano no topo e,
 * embaixo, o ano inteiro; clicando num mês, o mês. O recorte é do banco — `lancamentos_conecta_do_escopo()`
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
    const [todos, propriedades, contas, fechados, previstos] = await Promise.all([
      lancamentosDoEscopo(),
      (await temPermissao("contratos", "ver")) ? propriedadesDaEmpresa() : [],
      contasDoContrato(id),
      mesesFechados(id),
      previstosDoContrato(id),
    ]);
    const lancamentos = daPropriedade(todos.filter((l) => l.contrato_id === id));
    const doContrato = propriedades.filter((p) => p.contrato_id === id);
    if (lancamentos.length === 0 && doContrato.length === 0) notFound();

    const meses = competencias(lancamentos);
    const anos = anosComLancamento(lancamentos);
    // A visão de entrada é o ANO (pedido de 2026-12-18): quem chega de fora não
    // entende um mês isolado, e o mês errado assusta. O mês é para onde se
    // clica — `?mes=` vale mesmo sem lançamento (clicar num mês vazio mostra o vazio).
    const mes = mesDaBusca(busca.mes);
    const anoPedido = Number(busca.ano);
    const ano = mes ? Number(mes.slice(0, 4)) : anos.includes(anoPedido) ? anoPedido : anos[0];
    const ultimoDoAno = ano ? meses.find((m) => m.startsWith(`${ano}-`)) : undefined;
    const periodo = mes ? doMes(lancamentos, mes) : lancamentos.filter((l) => l.competencia.startsWith(`${ano}-`));
    const noPeriodo = mes ? "no mês" : "no ano";
    const mesDosSaldos = mes ?? ultimoDoAno;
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

        {!ano ? (
          <p className="superficie mt-6 px-4 py-8 text-center text-texto-suave">
            Nenhum lançamento conferido neste contrato ainda.
          </p>
        ) : (
          <>
            <div className="mt-6">
              <LinhaDoAno lancamentos={lancamentos} mes={mes} ano={ano} link={link} />
            </div>

            {mes ? (
              <>
                <Link
                  href={ano === anos[0] ? base : `${base}?ano=${ano}`}
                  className="mt-6 inline-flex min-h-11 items-center gap-1 text-sm text-texto-suave hover:text-texto"
                >
                  <ChevronLeft aria-hidden strokeWidth={1.5} className="size-4" />
                  O ano de {ano} inteiro
                </Link>
                <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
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
                    lancamentos={periodo}
                    mes={mes}
                    href={`/empresa/lancamentos?mes=${mes}${doContrato.length === 1 ? `&propriedade=${doContrato[0].id}` : ""}`}
                  />
                </div>
              </>
            ) : (
              <>
                <h2 className="mt-8 text-lg">O ano de {ano} inteiro</h2>
                <p className="mt-1 text-sm text-texto-suave">Para ver um mês, clique nele na linha acima.</p>
                <div className="mt-3">
                  <TresNumeros numeros={oAnoEmTresNumeros(lancamentos, ano, cliente ?? "propriedade")} />
                </div>
              </>
            )}

            {contas.length && mesDosSaldos ? (
              <div id="saldos" className="mt-8 scroll-mt-4">
                <SaldoDasContas saldos={saldosDoMes(contas, mesDosSaldos)} mes={mesDosSaldos} />
                {mesesQueNaoFecham(contas)
                  .filter((m) => m.competencia === mesDosSaldos)
                  .map((m) => (
                    <p key={m.conta} className="mt-2 rounded-md border border-borda bg-fundo-alt px-4 py-2 text-sm">
                      <span className="font-medium">{m.conta}</span> fecha {rotuloDoMes(m.competencia)} em {formatarReais(m.calculado)}, e o
                      extrato do mês seguinte abre em {formatarReais(m.informado)}: {fraseDaDiferenca(m)}. São compras que a planilha
                      não diz de qual conta saíram — enquanto isso não for resolvido, o mês não fecha.
                    </p>
                  ))}
              </div>
            ) : null}

            <div className="mt-8">
              <APagarEReceber previstos={previstos} hoje={hojeEmBrasilia()} />
            </div>

            <div id="contas" className="mt-8 grid scroll-mt-4 gap-8 lg:grid-cols-2">
              <AbrirConta
                lancamentos={saidas(periodo)}
                titulo="Para onde foi"
                vazio={`Nenhuma saída ${noPeriodo}.`}
                natureza="despesa"
                aberta={aberta}
                link={daConta}
              />
              <AbrirConta
                lancamentos={entradas(periodo)}
                titulo="De onde veio"
                vazio={`Nenhuma entrada ${noPeriodo}.`}
                natureza="receita"
                aberta={aberta}
                link={daConta}
              />
            </div>
            {mesDosSaldos ? (
              <div className="mt-8">
                <PropriedadeContraPropriedade
                  lancamentos={lancamentos}
                  mes={mesDosSaldos}
                  periodo={mes ? (comparar ?? "mes") : "ano"}
                  hrefPeriodo={mes ? daComparacao : (p) => (p === "mes" ? `${base}?mes=${mesDosSaldos}#propriedades` : `${base}#propriedades`)}
                  hrefConta={(chave) => daConta({ conta: chave, subconta: null, todas: null })}
                />
              </div>
            ) : null}
          </>
        )}
      </main>
    );
  },
);
