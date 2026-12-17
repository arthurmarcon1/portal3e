import type { Metadata } from "next";
import { ClipboardList, FileCheck, Users } from "lucide-react";

import { BadgeStatus } from "@/components/badge-status";
import { CartaoNumero } from "@/components/cartao-numero";
import { BarraProgresso } from "@/components/barra-progresso";
import { AbrirConta } from "@/components/conecta/abrir-conta";
import { CartoesDoBalanco } from "@/components/conecta/balanco-do-mes";
import { FolhaDePagamento } from "@/components/conecta/folha-de-pagamento";
import { LinhaDoAno } from "@/components/conecta/linha-do-ano";
import { linksDaVisao } from "@/components/conecta/link-da-visao";
import { PropriedadeContraPropriedade } from "@/components/conecta/propriedade-contra-propriedade";
import { lancamentosDoEscopo } from "@/features/alimentacoes/do-escopo";
import { doMes, entradas, mesMaisRecente, rotuloDoMes, saidas } from "@/features/alimentacoes/resumo";
import { mesDaBusca } from "@/features/alimentacoes/visao";
import {
  pendenciasDeCiencia,
  quadroDoContratante,
  solicitacoesAbertas,
  type PendenciaDeCiencia,
} from "@/features/contratante/queries";
import { situacaoPorUnidade, totalDePessoas, type PessoaDoQuadro } from "@/features/contratante/quadro";
import { formatarData } from "@/features/documentos/formato";
import { hojeEmBrasilia } from "@/features/documentos/funcionario";
import { temPermissao } from "@/lib/auth/sessao";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";

export const metadata: Metadata = { title: "Painel do cliente · Portal 3e" };

/**
 * Painel do contratante (F5.1). Cada bloco aparece conforme o módulo do
 * perfil; o dado vem recortado pelo banco (0023, 0033) — o painel não filtra
 * nada por conta própria. O produtor rural (0034) vê o mês das propriedades
 * dele e o quadro; o cliente de contrato de serviço, quadro e pendências.
 */
export default paginaProtegida(
  { tipo: "contratante" },
  async function PaginaContratante(
    { searchParams }: { searchParams: Promise<{ mes?: string; conta?: string; subconta?: string; todas?: string; comparar?: string }> },
    usuario,
  ) {
    const [veLancamentos, vePessoas, veDocumentos, veSolicitacoes] = await Promise.all([
      temPermissao("alimentacoes", "ver"),
      temPermissao("pessoas", "ver"),
      temPermissao("documentos", "ver"),
      temPermissao("solicitacoes", "ver"),
    ]);
    const [lancamentos, quadro, pendencias, abertas] = await Promise.all([
      veLancamentos ? lancamentosDoEscopo() : null,
      vePessoas ? quadroDoContratante() : null,
      veDocumentos ? pendenciasDeCiencia() : null,
      veSolicitacoes ? solicitacoesAbertas(usuario.id) : null,
    ]);
    // O mês pedido na linha do ano; sem pedido, o mais recente COM
    // lançamento, nunca o corrente.
    const busca = await searchParams;
    const pedido = mesDaBusca(busca.mes);
    const mes = lancamentos ? (pedido ?? mesMaisRecente(lancamentos)) : undefined;
    const doMesAtual = lancamentos && mes ? doMes(lancamentos, mes) : [];
    const aberta = { conta: busca.conta, subconta: busca.subconta, todas: busca.todas };
    const comparar = busca.comparar === "ano" ? "ano" : undefined;
    const { doMes: linkDoMes, daConta, daComparacao } = linksDaVisao("/cliente", mes, aberta, comparar);

    return (
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        <h1 className="text-xl">Olá, {usuario.nome.split(" ")[0]}</h1>
        <p className="mt-1 text-sm text-texto-suave">Os contratos e propriedades sob a sua responsabilidade.</p>

        {lancamentos && mes ? (
          <div className="mt-6">
            <LinhaDoAno lancamentos={lancamentos} mes={mes} link={linkDoMes} />
          </div>
        ) : null}

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {lancamentos ? <CartoesDoBalanco lancamentos={doMesAtual} mes={mes} href="/cliente/lancamentos" /> : null}
          {quadro ? (
            <CartaoNumero
              rotulo="Funcionários"
              valor={String(totalDePessoas(quadro))}
              nota="alocados hoje"
              icone={Users}
              tom="cinza"
              href="/cliente/pessoas"
            />
          ) : null}
          {pendencias ? (
            <CartaoNumero
              rotulo="Confirmações pendentes"
              valor={String(pendencias.reduce((soma, p) => soma + p.pendentes, 0))}
              nota={pendencias.length === 1 ? "em 1 documento" : `em ${pendencias.length} documentos`}
              icone={FileCheck}
              tom="verde"
            />
          ) : null}
          {abertas ? (
            <CartaoNumero
              rotulo="Solicitações abertas"
              valor={String(abertas.total)}
              nota={abertas.aguardandoVoce > 0 ? `${abertas.aguardandoVoce} aguardando você` : "nenhuma esperando você"}
              icone={ClipboardList}
              tom="ambar"
              href="/cliente/solicitacoes"
            />
          ) : null}
        </div>

        {lancamentos && mes ? (
          <FolhaDePagamento
            lancamentos={lancamentos}
            mes={mes}
            porPropriedade={new Set(lancamentos.map((l) => l.unidade_id)).size > 1}
            className="mt-8"
          />
        ) : null}
        {lancamentos && mes ? (
          <div id="contas" className="mt-8 grid scroll-mt-4 gap-8 lg:grid-cols-2">
            <AbrirConta
              lancamentos={saidas(doMesAtual)}
              titulo={`Para onde foi em ${rotuloDoMes(mes)}`}
              vazio="Nenhuma saída lançada no mês."
              natureza="despesa"
              aberta={aberta}
              link={daConta}
            />
            <AbrirConta
              lancamentos={entradas(doMesAtual)}
              titulo={`De onde veio em ${rotuloDoMes(mes)}`}
              vazio="Nenhuma entrada lançada no mês."
              natureza="receita"
              aberta={aberta}
              link={daConta}
            />
          </div>
        ) : null}
        {lancamentos && mes ? (
          <div className="mt-8">
            <PropriedadeContraPropriedade
              lancamentos={lancamentos}
              mes={mes}
              periodo={comparar ?? "mes"}
              hrefPeriodo={daComparacao}
              hrefConta={(chave) => daConta({ conta: chave, subconta: null, todas: null })}
            />
          </div>
        ) : null}
        {quadro ? <SituacaoPorUnidade quadro={quadro} /> : null}
        {pendencias ? <Pendencias pendencias={pendencias} /> : null}
      </main>
    );
  },
);

function SituacaoPorUnidade({ quadro }: { quadro: PessoaDoQuadro[] }) {
  const linhas = situacaoPorUnidade(quadro);
  return (
    <section className="mt-8">
      <h2 className="text-lg">Situação do quadro por unidade</h2>
      <p className="mt-1 text-sm text-texto-suave">
        Hoje. Dias trabalhados e faltas vêm do espelho de ponto, que ainda não é consolidado aqui.
      </p>
      {linhas.length === 0 ? (
        <p className="mt-3 text-texto-suave">Nenhuma pessoa alocada nos seus contratos.</p>
      ) : (
        <div className="superficie mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-fundo-alt text-left text-texto-suave">
              <tr>
                <th className="px-3 py-2 font-normal">Unidade</th>
                <th className="px-3 py-2 font-normal">Contrato</th>
                <th className="px-3 py-2 text-right font-normal">Alocados</th>
                <th className="px-3 py-2 text-right font-normal">Em atividade</th>
                <th className="px-3 py-2 text-right font-normal">Férias</th>
                <th className="px-3 py-2 text-right font-normal">Afastados</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borda tabular-nums">
              {linhas.map((l) => (
                <tr key={`${l.contrato_numero}:${l.unidade_id}`}>
                  <td className="px-3 py-2">{l.unidade_nome}</td>
                  <td className="px-3 py-2">{l.contrato_numero}</td>
                  <td className="px-3 py-2 text-right">{l.alocados}</td>
                  <td className="px-3 py-2 text-right">{l.ativa}</td>
                  <td className="px-3 py-2 text-right">{l.ferias}</td>
                  <td className="px-3 py-2 text-right">{l.afastado}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Pendencias({ pendencias }: { pendencias: PendenciaDeCiencia[] }) {
  const hoje = hojeEmBrasilia();
  return (
    <section className="mt-8">
      <h2 className="text-lg">Pendências de ciência</h2>
      <p className="mt-1 text-sm text-texto-suave">
        Comunicados, normas e treinamentos que ainda têm alguém do seu quadro sem confirmar.
      </p>
      {pendencias.length === 0 ? (
        <p className="mt-3 text-texto-suave">Ninguém do seu quadro com confirmação pendente.</p>
      ) : (
        <ul className="superficie mt-3 divide-y divide-borda">
          {pendencias.map((p) => (
            <li key={p.documento_id} className="grid gap-2 px-4 py-3">
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="block font-medium">{p.titulo}</span>
                  <span className="block text-sm text-texto-suave tabular-nums">
                    {p.tipo_nome}
                    {p.prazo_ciencia ? ` · prazo ${formatarData(p.prazo_ciencia)}` : ""}
                  </span>
                </span>
                <span className="flex items-center gap-2 text-sm tabular-nums">
                  {p.pendentes} {p.pendentes === 1 ? "pendente" : "pendentes"}
                  {p.prazo_ciencia && p.prazo_ciencia < hoje ? <BadgeStatus status="vencido" /> : null}
                </span>
              </span>
              <BarraProgresso parte={p.respondidos} total={p.alcancados} rotulo={`${p.titulo}: responderam`} />
              {/* `respondidos` conta confirmação e divergência — por isso "responderam", não "confirmaram". */}
              <span className="text-sm text-texto-suave tabular-nums">
                {p.respondidos} de {p.alcancados} responderam
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
