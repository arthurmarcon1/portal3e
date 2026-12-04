import type { Metadata } from "next";
import { ClipboardList, FileCheck, Users, Wallet } from "lucide-react";

import { BadgeStatus } from "@/components/badge-status";
import { BarraProgresso } from "@/components/barra-progresso";
import { CartaoNumero } from "@/components/cartao-numero";
import { FolhaDePagamento } from "@/components/conecta/folha-de-pagamento";
import { lancamentosDoEscopo } from "@/features/alimentacoes/do-escopo";
import {
  competencias,
  doMes,
  rotuloDoMes,
  total,
  totaisPorRubrica,
  type LancamentoDoEscopo,
} from "@/features/alimentacoes/resumo";
import {
  pendenciasDeCiencia,
  quadroDoContratante,
  solicitacoesAbertas,
  type PendenciaDeCiencia,
} from "@/features/contratante/queries";
import { situacaoPorUnidade, totalDePessoas, type PessoaDoQuadro } from "@/features/contratante/quadro";
import { formatarData } from "@/features/documentos/formato";
import { hojeEmBrasilia } from "@/features/documentos/funcionario";
import { formatarReais } from "@/features/financeiro/painel";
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
  async function PaginaContratante(_props, usuario) {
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
    const mes = lancamentos ? competencias(lancamentos)[0] : undefined;
    const doMesAtual = lancamentos && mes ? doMes(lancamentos, mes) : [];

    return (
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        <h1 className="text-xl">Olá, {usuario.nome.split(" ")[0]}</h1>
        <p className="mt-1 text-sm text-texto-suave">Os contratos e propriedades sob a sua responsabilidade.</p>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {lancamentos ? (
            <CartaoNumero
              rotulo="Lançado no mês"
              valor={formatarReais(total(doMesAtual))}
              nota={mes ? rotuloDoMes(mes) : "Nenhum lançamento ainda"}
              icone={Wallet}
              tom="azul"
              href="/cliente/lancamentos"
            />
          ) : null}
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
        {lancamentos && mes ? <ParaOndeFoi lancamentos={doMesAtual} mes={mes} /> : null}
        {quadro ? <SituacaoPorUnidade quadro={quadro} /> : null}
        {pendencias ? <Pendencias pendencias={pendencias} /> : null}
      </main>
    );
  },
);

function ParaOndeFoi({ lancamentos, mes }: { lancamentos: LancamentoDoEscopo[]; mes: string }) {
  const totalDoMes = total(lancamentos);
  return (
    <section className="mt-8">
      <h2 className="text-lg">Para onde foi em {rotuloDoMes(mes)}</h2>
      <ul className="superficie mt-3 grid gap-3 p-5">
        {totaisPorRubrica(lancamentos).map((r) => (
          <li key={r.rubrica} className="grid gap-1">
            <span className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium">{r.rubrica}</span>
              <span className="tabular-nums">{formatarReais(r.total)}</span>
            </span>
            <BarraProgresso parte={r.total} total={totalDoMes} rotulo={`${r.rubrica}: parte do mês`} />
          </li>
        ))}
      </ul>
    </section>
  );
}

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
        <div className="mt-3 overflow-x-auto rounded-lg border border-borda">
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
        <ul className="mt-3 divide-y divide-borda rounded-lg border border-borda">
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
