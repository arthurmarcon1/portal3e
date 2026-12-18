import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ClipboardList, MapPin, Users } from "lucide-react";

import { CartaoNumero } from "@/components/cartao-numero";
import { APagarEReceber } from "@/components/conecta/a-pagar-e-receber";
import { AnoEmBarras } from "@/components/conecta/ano-em-barras";
import { CartoesDoBalanco, classeDoResultado, notaDoResultado } from "@/components/conecta/balanco-do-mes";
import { CustosDaEmpresa, FolhaDePagamento } from "@/components/conecta/folha-de-pagamento";
import { TresNumeros } from "@/components/conecta/tres-numeros";
import { Button } from "@/components/ui/button";
import { contasDoContrato } from "@/features/alimentacoes/contas";
import { lancamentosDoEscopo } from "@/features/alimentacoes/do-escopo";
import { daPropriedade } from "@/features/alimentacoes/folha";
import { balanco, doMes, mesMaisRecente, rotuloDoMes, type LancamentoDoEscopo } from "@/features/alimentacoes/resumo";
import { anosComLancamento, linhaDoAno, type MovimentoDaConta } from "@/features/alimentacoes/visao";
import { totalDePessoas, type PessoaDoQuadro } from "@/features/contratante/quadro";
import {
  contratoEmDestaque,
  emPalavras,
  fraseDaDiferenca,
  mesesQueNaoFecham,
  oAnoEmTresNumeros,
  transferidoNoAno,
} from "@/features/empresa/entrada";
import { lancadoPorMes, pedidosPorGrupo, quadroPorFuncao } from "@/features/empresa/painel";
import { pedidosDaEmpresa, propriedadesDaEmpresa, quadroDaEmpresa, type Propriedade } from "@/features/empresa/queries";
import { formatarReais } from "@/features/financeiro/painel";
import { hojeEmBrasilia } from "@/features/documentos/funcionario";
import { previstosDoContrato, type Previsto } from "@/features/movimento/queries";
import { temPermissao } from "@/lib/auth/sessao";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";
import { cn } from "@/lib/utils";

import { LancadoPorMes, PedidosPorSituacao, QuadroPorFuncao, RubricasDoMes } from "./graficos";

export const metadata: Metadata = { title: "Início · Portal 3e" };

const EM_ANDAMENTO = new Set(["aberta", "em_analise", "pendente_solicitante"]);

/**
 * Início da empresa. Pedido de 2026-12-18: quem abre por um link, sozinho,
 * vê primeiro o que é isto e o cliente de verdade — o ano inteiro, com uma
 * frase ao lado de cada número, um botão só e o que o Portal achou na
 * planilha. O resto (os cartões do mês, a folha, os gráficos, as
 * propriedades) desce. Contratante de demonstração (0051) sai de tudo isso e
 * aparece só em "Exemplos", no fim.
 *
 * Cada bloco só aparece se o perfil tem o módulo; o dado vem recortado pelo
 * banco (0033). Nenhuma conta nova: as mesmas funções de antes, recortadas.
 */
export default paginaProtegida({ tipo: "empresa" }, async function PaginaEmpresa(_props, usuario) {
  const [veContratos, veLancamentos, vePessoas, vePedidos] = await Promise.all([
    temPermissao("contratos", "ver"),
    temPermissao("alimentacoes", "ver"),
    temPermissao("pessoas", "ver"),
    temPermissao("solicitacoes", "ver"),
  ]);
  const [todasPropriedades, todosLancamentos, todoQuadro, todosPedidos] = await Promise.all([
    veContratos ? propriedadesDaEmpresa() : null,
    veLancamentos ? lancamentosDoEscopo() : null,
    vePessoas ? quadroDaEmpresa() : null,
    vePedidos ? pedidosDaEmpresa() : null,
  ]);

  // Demonstração (0051): fora dos números e do destaque.
  const deDemonstracao = new Set((todasPropriedades ?? []).filter((p) => p.demonstracao).map((p) => p.contrato_id));
  const numerosDeDemonstracao = new Set((todasPropriedades ?? []).filter((p) => p.demonstracao).map((p) => p.contrato_numero));
  const propriedades = todasPropriedades?.filter((p) => !p.demonstracao) ?? null;
  const exemplos = todasPropriedades?.filter((p) => p.demonstracao) ?? [];
  const lancamentos = todosLancamentos?.filter((l) => !deDemonstracao.has(l.contrato_id)) ?? null;
  const quadro = todoQuadro?.filter((q) => !deDemonstracao.has(q.contrato_id)) ?? null;
  const pedidos = todosPedidos?.filter((p) => !p.contrato_numero || !numerosDeDemonstracao.has(p.contrato_numero)) ?? null;

  // O movimento da propriedade não soma o custo da empresa para atendê-la:
  // esse tem o cartão próprio (0037, docs/06).
  const movimento = lancamentos ? daPropriedade(lancamentos) : null;
  const mes = (movimento && mesMaisRecente(movimento)) ?? (lancamentos ? mesMaisRecente(lancamentos) : undefined);
  const doMesAtual = movimento && mes ? doMes(movimento, mes) : [];
  const clientes = new Set((propriedades ?? []).map((p) => p.cliente)).size;
  const emAndamento = (pedidos ?? []).filter((p) => EM_ANDAMENTO.has(p.situacao)).length;

  const destaque = movimento ? contratoEmDestaque(movimento, deDemonstracao) : null;
  const [contasDoDestaque, previstosDoDestaque] = destaque
    ? await Promise.all([contasDoContrato(destaque), previstosDoContrato(destaque)])
    : [[], []];
  const movimentoDemonstracao = todosLancamentos ? daPropriedade(todosLancamentos.filter((l) => deDemonstracao.has(l.contrato_id))) : [];

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
      <p className="text-sm font-medium text-texto-suave">{usuario.nome} no Portal 3e</p>

      {destaque && movimento ? (
        <Destaque
          contrato={destaque}
          movimento={movimento.filter((l) => l.contrato_id === destaque)}
          propriedades={(propriedades ?? []).filter((p) => p.contrato_id === destaque)}
          contas={contasDoDestaque}
          previstos={previstosDoDestaque}
        />
      ) : (
        <h1 className="mt-1 text-2xl font-semibold">Olá, {usuario.nome.split(" ")[0]}</h1>
      )}

      <section aria-labelledby="todos" className="mt-12 border-t border-borda pt-8">
        <h2 id="todos" className="text-lg font-semibold">
          Todos os seus contratos
        </h2>
        <p className="mt-1 text-sm text-texto-suave">
          Os clientes, as propriedades e o pessoal{mes ? `, no mês mais recente com lançamento (${rotuloDoMes(mes)})` : ""}.
        </p>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
          {quadro?.length ? (
            <CartaoNumero
              rotulo="Funcionários"
              valor={String(totalDePessoas(quadro))}
              nota="alocados hoje"
              icone={Users}
              tom="cinza"
              href="/empresa/quadro"
            />
          ) : null}
          {pedidos?.length ? (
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
            {quadro?.length ? <QuadroPorFuncao funcoes={quadroPorFuncao(quadro)} /> : null}
            {pedidos?.length ? <PedidosPorSituacao grupos={pedidosPorGrupo(pedidos)} /> : null}
          </div>
        ) : null}

        {propriedades ? (
          <section className="mt-8">
            <h3 className="text-base font-semibold">Propriedades</h3>
            {propriedades.length === 0 ? (
              <p className="mt-3 text-texto-suave">
                Nenhuma propriedade nos seus contratos. Se deveria haver, fale com o seu contato na 3e.
              </p>
            ) : (
              <CartoesDasPropriedades propriedades={propriedades} movimento={movimento} quadro={quadro} mes={mes} />
            )}
          </section>
        ) : null}
      </section>

      {exemplos.length ? (
        <section aria-labelledby="exemplos" className="mt-12 border-t border-dashed border-borda pt-8">
          <h2 id="exemplos" className="text-lg font-semibold">
            Exemplos — dados inventados
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-texto-suave">
            Fazendas criadas só para mostrar o Portal funcionando. Nenhum número delas entra no que está acima.
          </p>
          <CartoesDasPropriedades
            propriedades={exemplos}
            movimento={movimentoDemonstracao}
            quadro={todoQuadro?.filter((q) => deDemonstracao.has(q.contrato_id)) ?? null}
            mes={mesMaisRecente(movimentoDemonstracao)}
          />
        </section>
      ) : null}
    </main>
  );
});

/**
 * O cliente em destaque: o ano inteiro, grande; três números, cada um com a
 * frase que diz o que é; um botão só; e o que o Portal achou na planilha.
 */
function Destaque({
  contrato,
  movimento,
  propriedades,
  contas,
  previstos,
}: {
  contrato: string;
  movimento: LancamentoDoEscopo[];
  propriedades: Propriedade[];
  contas: MovimentoDaConta[];
  previstos: Previsto[];
}) {
  const cliente = propriedades[0]?.cliente ?? movimento[0]?.contrato_numero ?? "o cliente";
  const ano = anosComLancamento(movimento)[0];
  const { meses } = linhaDoAno(movimento, ano);
  const numeros = oAnoEmTresNumeros(movimento, ano, cliente);
  const base = `/empresa/contratos/${contrato}`;

  const transferido = transferidoNoAno(contas, ano);
  const mesDaMaiorTransferencia = [...contas]
    .filter((c) => c.competencia.startsWith(`${ano}-`))
    .sort((a, b) => Number(b.transferencias_saida) - Number(a.transferencias_saida))[0]?.competencia;
  const naoFecha = mesesQueNaoFecham(contas).filter((m) => m.competencia.startsWith(`${ano}-`));
  const nomesDasPropriedades = propriedades.map((p) => p.nome);

  return (
    <>
      <section aria-labelledby="destaque" className="superficie mt-3 p-5 sm:p-7">
        <h1 id="destaque" className="text-3xl font-semibold">
          {cliente} em {ano}
        </h1>
        <p className="mt-2 max-w-3xl text-texto-suave">
          O livro caixa da {cliente}, mês a mês. Comece pelo ano: cada mês tem o que entrou e o que saiu, e embaixo a
          diferença. Depois abra a {cliente} para ver as contas, cada propriedade e cada lançamento.
        </p>

        <div className="mt-6">
          <AnoEmBarras meses={meses} link={(c) => `${base}?mes=${c}`} />
        </div>

        <div className="mt-6">
          <TresNumeros numeros={numeros} />
        </div>

        <Button asChild size="lg" className="mt-6 min-h-12 px-6 text-base">
          <Link href={base}>
            Abrir a {cliente}
            <ArrowRight aria-hidden strokeWidth={1.5} className="size-4" />
          </Link>
        </Button>
      </section>

      {previstos.some((p) => p.status === "previsto") ? (
        <div className="mt-6">
          <APagarEReceber previstos={previstos} hoje={hojeEmBrasilia()} />
        </div>
      ) : null}

      {transferido > 0 || naoFecha.length > 0 || nomesDasPropriedades.length >= 2 ? (
        <section aria-labelledby="achados" className="mt-6">
          <h2 id="achados" className="text-lg font-semibold">
            O que o Portal achou na planilha da {cliente}
          </h2>
          <ul className="mt-3 grid gap-3 md:grid-cols-3">
            {transferido > 0 ? (
              <Achado
                titulo="Transferência contada como receita"
                href={`${base}${mesDaMaiorTransferencia ? `?mes=${mesDaMaiorTransferencia}` : ""}#saldos`}
                link="Ver nas contas"
              >
                No ano, {emPalavras(transferido)} só passaram de uma conta da {cliente} para outra — aplicação, resgate,
                saque, caixa. A planilha somava isso como dinheiro que entrou. Aqui é transferência: não conta nem como
                entrada nem como saída.
              </Achado>
            ) : null}
            {naoFecha.slice(0, 1).map((m) => (
              <Achado key={m.competencia} titulo={`${capitalizar(rotuloDoMes(m.competencia))} não fecha`} href={`${base}?mes=${m.competencia}#saldos`} link="Ver o mês">
                No fim de {rotuloDoMes(m.competencia)}, a conta {m.conta} dá {fraseDaDiferenca(m)} do mês seguinte. A
                diferença é de compras que a planilha não diz de qual conta saíram. Até alguém dizer, o mês fica aberto.
              </Achado>
            ))}
            {nomesDasPropriedades.length >= 2 ? (
              <Achado titulo="Plano de contas repetido" href={`${base}#propriedades`} link="Ver uma ao lado da outra">
                Na planilha, cada conta aparecia duas vezes: uma para {juntar(nomesDasPropriedades)}. Aqui é um plano só, e a
                propriedade vai no lançamento — por isso dá para comparar as duas, conta por conta.
              </Achado>
            ) : null}
          </ul>
        </section>
      ) : null}
    </>
  );
}

function Achado({ titulo, href, link, children }: { titulo: string; href: string; link: string; children: React.ReactNode }) {
  return (
    <li className="superficie flex flex-col p-4">
      <h3 className="font-semibold">{titulo}</h3>
      <p className="mt-1 flex-1 text-sm text-texto-suave">{children}</p>
      <Link href={href} className="mt-3 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-acao hover:underline">
        {link}
        <ArrowRight aria-hidden strokeWidth={1.5} className="size-4" />
      </Link>
    </li>
  );
}

function CartoesDasPropriedades({
  propriedades,
  movimento,
  quadro,
  mes,
}: {
  propriedades: Propriedade[];
  movimento: LancamentoDoEscopo[] | null;
  quadro: PessoaDoQuadro[] | null;
  mes: string | undefined;
}) {
  return (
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
            {movimento ? (
              <span className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3 border-t border-borda pt-3">
                <span className="text-sm text-texto-suave">{mesDela ? `Resultado de ${rotuloDoMes(mesDela)}` : "Resultado do mês"}</span>
                <span className="text-right">
                  <span className={cn("block text-lg font-semibold leading-tight tabular-nums", classeDoResultado(doMesDela.resultado))}>
                    {formatarReais(doMesDela.resultado)}
                  </span>
                  <span className="block text-xs text-texto-suave">{notaDoResultado(doMesDela.resultado)}</span>
                </span>
              </span>
            ) : null}
            <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums">
              {movimento ? (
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
            {movimento ? (
              <Link href={`/empresa/contratos/${p.contrato_id}`} className="superficie block p-4 hover:bg-fundo-hover">
                {corpo}
              </Link>
            ) : (
              <div className="superficie p-4">{corpo}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function juntar(itens: string[]): string {
  return itens.length <= 1 ? (itens[0] ?? "") : `${itens.slice(0, -1).join(", ")} e outra para ${itens.at(-1)}`;
}

function capitalizar(texto: string): string {
  return texto.charAt(0).toLocaleUpperCase("pt-BR") + texto.slice(1);
}
