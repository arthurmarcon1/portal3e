import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList, MapPin, Users } from "lucide-react";

import { CartaoNumero } from "@/components/cartao-numero";
import { CartoesDoBalanco, classeDoResultado, notaDoResultado } from "@/components/conecta/balanco-do-mes";
import { CustosDaEmpresa, FolhaDePagamento } from "@/components/conecta/folha-de-pagamento";
import { lancamentosDoEscopo } from "@/features/alimentacoes/do-escopo";
import { daPropriedade } from "@/features/alimentacoes/folha";
import { balanco, doMes, mesMaisRecente, rotuloDoMes } from "@/features/alimentacoes/resumo";
import { totalDePessoas } from "@/features/contratante/quadro";
import { lancadoPorMes, pedidosPorGrupo, quadroPorFuncao } from "@/features/empresa/painel";
import { pedidosDaEmpresa, propriedadesDaEmpresa, quadroDaEmpresa } from "@/features/empresa/queries";
import { formatarReais } from "@/features/financeiro/painel";
import { temPermissao } from "@/lib/auth/sessao";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";
import { cn } from "@/lib/utils";

import { LancadoPorMes, PedidosPorSituacao, QuadroPorFuncao, RubricasDoMes } from "./graficos";

export const metadata: Metadata = { title: "Início · Portal 3e" };

const EM_ANDAMENTO = new Set(["aberta", "em_analise", "pendente_solicitante"]);

/**
 * Início da empresa: os números (entradas, saídas e resultado à parte), a folha de pagamento, os gráficos da
 * operação, o custo para atender e as propriedades. Cada bloco só aparece se o perfil tem o módulo; o dado vem
 * recortado pelo banco (0033). Gráfico só do que a empresa já vê — nada do
 * financeiro da 3e (docs/06, 2026-11-27).
 */
export default paginaProtegida({ tipo: "empresa" }, async function PaginaEmpresa(_props, usuario) {
  const [veContratos, veLancamentos, vePessoas, vePedidos] = await Promise.all([
    temPermissao("contratos", "ver"),
    temPermissao("alimentacoes", "ver"),
    temPermissao("pessoas", "ver"),
    temPermissao("solicitacoes", "ver"),
  ]);
  const [propriedades, lancamentos, quadro, pedidos] = await Promise.all([
    veContratos ? propriedadesDaEmpresa() : null,
    veLancamentos ? lancamentosDoEscopo() : null,
    vePessoas ? quadroDaEmpresa() : null,
    vePedidos ? pedidosDaEmpresa() : null,
  ]);

  // O movimento da propriedade não soma o custo da empresa para atendê-la:
  // esse tem o cartão próprio (0037, docs/06).
  const movimento = lancamentos ? daPropriedade(lancamentos) : null;
  // Abre no mês mais recente COM movimento, nunca no mês corrente.
  const mes = (movimento && mesMaisRecente(movimento)) ?? (lancamentos ? mesMaisRecente(lancamentos) : undefined);
  const doMesAtual = movimento && mes ? doMes(movimento, mes) : [];
  const clientes = new Set((propriedades ?? []).map((p) => p.cliente)).size;
  const emAndamento = (pedidos ?? []).filter((p) => EM_ANDAMENTO.has(p.situacao)).length;

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
      <h1 className="text-2xl font-semibold">Olá, {usuario.nome.split(" ")[0]}</h1>
      <p className="mt-1 text-sm text-texto-suave">Os clientes, as propriedades e o pessoal dos seus contratos.</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {propriedades ? (
          <CartaoNumero
            rotulo="Propriedades"
            valor={String(propriedades.length)}
            nota={clientes === 1 ? "de 1 cliente" : `de ${clientes} clientes`}
            icone={MapPin}
            tom="verde"
          />
        ) : null}
        {lancamentos ? <CartoesDoBalanco lancamentos={doMesAtual} mes={mes} href="/empresa/lancamentos" /> : null}
        {quadro ? (
          <CartaoNumero
            rotulo="Funcionários"
            valor={String(totalDePessoas(quadro))}
            nota="alocados hoje"
            icone={Users}
            tom="cinza"
            href="/empresa/quadro"
          />
        ) : null}
        {pedidos ? (
          <CartaoNumero
            rotulo="Pedidos em andamento"
            valor={String(emAndamento)}
            nota={pedidos.length === 1 ? "de 1 pedido" : `de ${pedidos.length} pedidos`}
            icone={ClipboardList}
            tom="ambar"
            href="/empresa/pedidos"
          />
        ) : null}
      </div>

      {lancamentos || quadro || pedidos ? (
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          {lancamentos && mes ? <FolhaDePagamento lancamentos={lancamentos} mes={mes} porPropriedade className="lg:col-span-2" /> : null}
          {movimento ? <LancadoPorMes meses={lancadoPorMes(movimento)} atual={mes} /> : null}
          {movimento ? <RubricasDoMes lancamentos={doMesAtual} mes={mes} natureza="despesa" /> : null}
          {movimento ? <RubricasDoMes lancamentos={doMesAtual} mes={mes} natureza="receita" /> : null}
          {lancamentos && mes ? <CustosDaEmpresa lancamentos={lancamentos} mes={mes} /> : null}
          {quadro ? <QuadroPorFuncao funcoes={quadroPorFuncao(quadro)} /> : null}
          {pedidos ? <PedidosPorSituacao grupos={pedidosPorGrupo(pedidos)} /> : null}
        </div>
      ) : null}

      {propriedades ? (
        <section className="mt-8">
          <h2 className="text-base font-semibold">Propriedades</h2>
          {propriedades.length === 0 ? (
            <p className="mt-3 text-texto-suave">
              Nenhuma propriedade nos seus contratos. Se deveria haver, fale com o seu contato na 3e.
            </p>
          ) : (
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {propriedades.map((p) => {
                // Cada propriedade no SEU mês mais recente: um contrato que vai até
                // novembro não aparece zerado porque outro já lançou dezembro.
                const movimentoDela = (movimento ?? []).filter((l) => l.unidade_id === p.id);
                const mesDela = mesMaisRecente(movimentoDela) ?? mes;
                const doMesDela = balanco(mesDela ? doMes(movimentoDela, mesDela) : []);
                const pessoas = (quadro ?? []).filter((q) => q.unidade_id === p.id).length;
                const corpo = (
                  <>
                    <span className="block font-medium">{p.nome}</span>
                    <span className="block text-sm text-texto-suave">
                      {p.cliente}
                      {p.cidade ? ` · ${p.cidade}${p.uf ? `/${p.uf}` : ""}` : ""}
                    </span>
                    {/* O resultado da propriedade, no padrão do cartão Resultado do topo. */}
                    {lancamentos ? (
                      <span className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3 border-t border-borda pt-3">
                        <span className="text-sm text-texto-suave">
                          {mesDela && mesDela !== mes ? `Resultado de ${rotuloDoMes(mesDela)}` : "Resultado do mês"}
                        </span>
                        <span className="text-right">
                          <span
                            className={cn(
                              "block text-lg font-semibold leading-tight tabular-nums",
                              classeDoResultado(doMesDela.resultado),
                            )}
                          >
                            {formatarReais(doMesDela.resultado)}
                          </span>
                          <span className="block text-xs text-texto-suave">{notaDoResultado(doMesDela.resultado)}</span>
                        </span>
                      </span>
                    ) : null}
                    <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums">
                      {lancamentos ? (
                        <span>
                          {formatarReais(doMesDela.entradas)} de entradas · {formatarReais(doMesDela.saidas)} de saídas
                        </span>
                      ) : null}
                      {quadro ? <span>{pessoas === 1 ? "1 funcionário" : `${pessoas} funcionários`}</span> : null}
                    </span>
                  </>
                );
                return (
                  <li key={`${p.contrato_id}:${p.id}`}>
                    {lancamentos ? (
                      <Link
                        href={`/empresa/lancamentos?propriedade=${p.id}${mesDela ? `&mes=${mesDela}` : ""}`}
                        className="superficie block p-4 hover:bg-fundo-hover"
                      >
                        {corpo}
                      </Link>
                    ) : (
                      <div className="superficie p-4">{corpo}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : null}
    </main>
  );
});
