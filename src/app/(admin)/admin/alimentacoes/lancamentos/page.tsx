import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { FiltrosNaUrl } from "@/components/filtros-na-url";
import { NovoMovimento } from "@/components/movimento/novo-movimento";
import { BotaoRestaurar } from "@/components/movimento/acoes-do-lancamento";
import { Abas, linkDaLista, paginaDaBusca, Paginacao } from "@/components/navegacao-de-lista";
import { rotuloCurtoDoMes } from "@/features/alimentacoes/resumo";
import { mesDaBusca } from "@/features/alimentacoes/visao";
import { formatarData, formatarDataHora } from "@/features/documentos/formato";
import { hojeEmBrasilia } from "@/features/documentos/funcionario";
import { formatarReais } from "@/features/financeiro/painel";
import { filtroDeCliente, ultimosMeses } from "@/features/movimento/filtros";
import { buscarLancamentos, contratosDoConecta, LANCAMENTOS_POR_PAGINA, lancamentosExcluidos } from "@/features/movimento/queries";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";
import { temPermissao } from "@/lib/auth/sessao";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Lançamentos · Portal 3e" };

const BASE = "/admin/alimentacoes/lancamentos";
const LADOS = ["entrada", "saida", "transferencia"];
type Busca = { contrato?: string; mes?: string; lado?: string; busca?: string; pagina?: string; ver?: string };

/** Todo lançamento do Conecta, com busca e filtros; cada linha abre para editar ou excluir (0054, 0055). */
export default paginaProtegida(
  { tipo: "interno", modulo: "alimentacoes", acao: "ver" },
  async function PaginaLancamentos({ searchParams }: { searchParams: Promise<Busca> }) {
    const busca = await searchParams;
    const excluidos = busca.ver === "excluidos";
    const contratos = await contratosDoConecta();
    const contrato = contratos.find((c) => c.id === busca.contrato);
    const filtro = {
      contrato: contrato?.id,
      mes: mesDaBusca(busca.mes),
      lado: LADOS.includes(busca.lado ?? "") ? busca.lado : undefined,
      busca: busca.busca?.trim().slice(0, 80) || undefined,
    };
    const pagina = paginaDaBusca(busca.pagina);
    const [podeEditar, resultado, lixeira] = await Promise.all([
      temPermissao("alimentacoes", "editar"),
      excluidos ? null : buscarLancamentos({ ...filtro, pagina }),
      excluidos ? lancamentosExcluidos(contrato?.id) : null,
    ]);
    const aqui = linkDaLista(BASE, { ...filtro, pagina: pagina > 1 ? pagina : undefined });
    const filtrando = Boolean(filtro.mes || filtro.lado || filtro.busca);

    return (
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="mb-1 text-xl font-semibold">Lançamentos</h1>
            <p className="text-sm text-texto-suave">Tudo o que entrou e saiu dos clientes. Abra uma linha para editar ou excluir.</p>
          </div>
          {podeEditar && contratos.length ? <NovoMovimento contratos={contratos} contrato={contrato?.id} inicio="realizado" /> : null}
        </div>

        <Abas
          rotulo="Lançamentos"
          abas={[
            { href: linkDaLista(BASE, { contrato: contrato?.id }), texto: "Lançados", ativa: !excluidos },
            { href: linkDaLista(BASE, { contrato: contrato?.id, ver: "excluidos" }), texto: "Excluídos", ativa: excluidos },
          ]}
        />

        <FiltrosNaUrl
          key={excluidos ? "excluidos" : "lancados"}
          base={BASE}
          fixos={{ ver: excluidos ? "excluidos" : undefined }}
          busca={excluidos ? undefined : (busca.busca ?? "")}
          placeholder="Descrição, fornecedor, conta ou valor…"
          listas={[
            filtroDeCliente(contratos, contrato?.id ?? "", "Todos os clientes"),
            ...(excluidos
              ? []
              : [
                  { nome: "mes", rotulo: "Mês", valor: filtro.mes ?? "", todos: "Todos os meses", grupos: [{ opcoes: ultimosMeses(hojeEmBrasilia()) }] },
                  {
                    nome: "lado",
                    rotulo: "Tipo",
                    valor: filtro.lado ?? "",
                    todos: "Todos",
                    grupos: [
                      {
                        opcoes: [
                          { id: "entrada", nome: "Entradas" },
                          { id: "saida", nome: "Saídas" },
                          { id: "transferencia", nome: "Transferências" },
                        ],
                      },
                    ],
                  },
                ]),
          ]}
        />

        {lixeira ? (
          lixeira.length === 0 ? (
            <Vazio titulo="Nenhum lançamento excluído." />
          ) : (
            <ul className="superficie divide-y divide-borda">
              {lixeira.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1 basis-60">
                    <span className="block truncate font-medium">{e.descricao}</span>
                    <span className="block text-xs text-texto-suave">
                      {formatarData(e.data ?? e.competencia)} · {e.cliente} · excluído por {e.excluido_por} em {formatarDataHora(e.excluido_em)}
                    </span>
                    <span className="block text-xs">Motivo: {e.motivo}</span>
                  </span>
                  <span className="font-medium tabular-nums">{formatarReais(e.valor)}</span>
                  {podeEditar ? <BotaoRestaurar excluido={e.id} /> : null}
                </li>
              ))}
            </ul>
          )
        ) : resultado ? (
          <>
            <p className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-texto-suave tabular-nums">
              <span>
                <strong className="font-semibold text-texto">{resultado.total}</strong> {resultado.total === 1 ? "lançamento" : "lançamentos"}
              </span>
              <span>
                entrou <strong className="font-semibold text-info">{formatarReais(resultado.entradas)}</strong>
              </span>
              <span>
                saiu <strong className="font-semibold text-texto">{formatarReais(resultado.saidas)}</strong>
              </span>
            </p>
            {resultado.linhas.length === 0 ? (
              <Vazio titulo={filtrando ? "Nenhum lançamento com esse filtro." : "Nenhum lançamento ainda."} />
            ) : (
              <ul className="superficie divide-y divide-borda">
                {resultado.linhas.map((l) => (
                  <li key={l.id}>
                    <Link
                      href={`${BASE}/${l.id}?volta=${encodeURIComponent(aqui)}`}
                      className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto_1rem] items-center gap-3 px-4 py-3 hover:bg-fundo-hover lg:grid-cols-[5.5rem_minmax(0,1.4fr)_minmax(0,1fr)_9rem_1rem]"
                    >
                      <span className="text-sm text-texto-suave tabular-nums">
                        {l.data ? (
                          <>
                            <span className="lg:hidden">{formatarData(l.data).slice(0, 5)}</span>
                            <span className="hidden lg:inline">{formatarData(l.data)}</span>
                          </>
                        ) : (
                          rotuloCurtoDoMes(l.competencia)
                        )}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{l.descricao}</span>
                        <span className="block truncate text-xs text-texto-suave">
                          {[contrato ? null : l.cliente, l.fornecedor, l.unidade, l.custo_de === "empresa" ? "custo da empresa" : null].filter(Boolean).join(" · ") || "sem fornecedor"}
                        </span>
                      </span>
                      <span className="hidden min-w-0 text-xs text-texto-suave lg:block">
                        <span className={cn("block truncate", !l.rubrica && l.tipo === "movimento" && "font-medium text-alerta")}>
                          {l.tipo === "transferencia" ? "Transferência" : (l.rubrica ?? "Sem conta do plano")}
                        </span>
                        <span className="block truncate">{l.tipo === "transferencia" ? `${l.conta ?? "?"} → ${l.conta_destino ?? "?"}` : (l.conta ?? "conta não informada")}</span>
                      </span>
                      <span className={cn("text-right text-sm font-semibold tabular-nums", l.lado === "entrada" ? "text-info" : l.lado === "transferencia" && "text-texto-suave")}>
                        {l.lado === "entrada" ? "+ " : l.lado === "saida" ? "− " : ""}
                        {formatarReais(l.valor)}
                      </span>
                      <ChevronRight aria-hidden strokeWidth={1.5} className="size-4 text-texto-suave" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <Paginacao pagina={pagina} porPagina={LANCAMENTOS_POR_PAGINA} total={resultado.total} link={(p) => linkDaLista(BASE, { ...filtro, pagina: p })} />
          </>
        ) : null}
      </main>
    );
  },
);

function Vazio({ titulo }: { titulo: string }) {
  return <p className="superficie px-4 py-12 text-center font-medium">{titulo}</p>;
}
