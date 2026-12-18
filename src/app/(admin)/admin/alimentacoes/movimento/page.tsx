import type { Metadata } from "next";
import type { LucideIcon } from "lucide-react";
import { AlertTriangle, ArrowDownCircle, ArrowUpCircle, CalendarClock, CheckCircle2 } from "lucide-react";

import { FiltrosNaUrl } from "@/components/filtros-na-url";
import { IconeEmQuadro, type Tom } from "@/components/icone-em-quadro";
import { AcoesDoPrevisto } from "@/components/movimento/acoes-do-previsto";
import { NovoMovimento } from "@/components/movimento/novo-movimento";
import { Abas, linkDaLista } from "@/components/navegacao-de-lista";
import { rotuloCurtoDoMes, rotuloDoMes } from "@/features/alimentacoes/resumo";
import { formatarData } from "@/features/documentos/formato";
import { hojeEmBrasilia } from "@/features/documentos/funcionario";
import { formatarReais } from "@/features/financeiro/painel";
import { filtroDeCliente } from "@/features/movimento/filtros";
import { contratosDoConecta, previstosDaEquipe, type PrevistoDaEquipe } from "@/features/movimento/queries";
import { agruparPorPrazo, previstosPorMes, resumirPrevistos, ROTULO_DO_PRAZO, situacaoDoPrevisto, type MesPrevisto } from "@/features/movimento/resumo";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";
import { temPermissao } from "@/lib/auth/sessao";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "A pagar e a receber · Portal 3e" };

const BASE = "/admin/alimentacoes/movimento";
type Busca = { contrato?: string; ver?: string; lado?: string; busca?: string };
type Aba = PrevistoDaEquipe["status"];
const ABAS: Record<string, Aba> = { pagos: "pago", cancelados: "cancelado" };

const semAcento = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/**
 * Contas a pagar e a receber, de um cliente ou de todos (0053, 0054). Abre em
 * "todos": a primeira pergunta do dia é o que venceu e o que vence, não de
 * quem. Previsto não conta nos painéis até ser pago — pagar vira lançamento.
 */
export default paginaProtegida(
  { tipo: "interno", modulo: "alimentacoes", acao: "ver" },
  async function PaginaMovimento({ searchParams }: { searchParams: Promise<Busca> }) {
    const busca = await searchParams;
    const aba: Aba = ABAS[busca.ver ?? ""] ?? "previsto";
    const hoje = hojeEmBrasilia();
    const contratos = await contratosDoConecta();
    const contrato = contratos.find((c) => c.id === busca.contrato);
    const [podeEditar, abertos, historico] = await Promise.all([
      temPermissao("alimentacoes", "editar"),
      previstosDaEquipe("previsto", contrato?.id),
      aba === "previsto" ? null : previstosDaEquipe(aba, contrato?.id),
    ]);

    const lado = busca.lado === "saida" || busca.lado === "entrada" ? busca.lado : undefined;
    const termo = semAcento(busca.busca?.trim() ?? "");
    const lista = (historico ?? abertos).filter(
      (p) =>
        (!lado || p.sentido === lado) &&
        (!termo || semAcento([p.descricao, p.cliente, p.fornecedor, p.rubrica, p.unidade, p.conta_bancaria].filter(Boolean).join(" ")).includes(termo)),
    );
    const resumo = resumirPrevistos(abertos, hoje);
    const meses = previstosPorMes(abertos, hoje);
    const fixos = { contrato: contrato?.id, lado, busca: busca.busca };
    const abaLink = (ver?: string) => linkDaLista(BASE, { ...fixos, ver });
    const filtrando = Boolean(lado || termo);

    return (
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="mb-1 text-xl font-semibold">A pagar e a receber</h1>
            <p className="text-sm text-texto-suave">O que vai sair e entrar, com data. Só entra nos números do cliente quando é pago.</p>
          </div>
          {podeEditar && contratos.length ? <NovoMovimento contratos={contratos} contrato={contrato?.id} /> : null}
        </div>

        <section aria-label="Resumo" className="mb-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <Cartao
            icone={resumo.qtdVencidos ? AlertTriangle : CheckCircle2}
            tom={resumo.qtdVencidos ? "vermelho" : "verde"}
            titulo="Pagamentos pendentes"
            valor={resumo.pagarVencido}
            classe={resumo.pagarVencido ? "text-erro" : undefined}
            nota={
              resumo.qtdVencidos === 0
                ? "nada vencido"
                : resumo.receberVencido
                  ? `${formatarReais(resumo.receberVencido)} a receber em atraso`
                  : `${resumo.qtdVencidos} ${resumo.qtdVencidos === 1 ? "conta vencida" : "contas vencidas"}`
            }
          />
          <Cartao icone={ArrowUpCircle} tom="ambar" titulo="A pagar em 30 dias" valor={resumo.pagar30} nota="de hoje em diante" />
          <Cartao icone={ArrowDownCircle} tom="azul" titulo="A receber em 30 dias" valor={resumo.receber30} nota="de hoje em diante" />
          <Cartao
            icone={CalendarClock}
            tom={resumo.saldo30 < 0 ? "vermelho" : "verde"}
            titulo="Diferença em 30 dias"
            valor={resumo.saldo30}
            classe={resumo.saldo30 < 0 ? "text-erro" : undefined}
            nota="a receber menos a pagar"
          />
        </section>

        {meses.some((m) => m.pagar || m.receber) ? <ProximosMeses meses={meses} /> : null}

        <FiltrosNaUrl
          key={`${contrato?.id}-${aba}`}
          base={BASE}
          fixos={{ ver: busca.ver }}
          busca={busca.busca ?? ""}
          placeholder="Descrição, fornecedor, conta…"
          listas={[
            filtroDeCliente(contratos, contrato?.id ?? "", "Todos os clientes"),
            {
              nome: "lado",
              rotulo: "Mostrar",
              valor: lado ?? "",
              todos: "A pagar e a receber",
              grupos: [
                {
                  opcoes: [
                    { id: "saida", nome: "Só a pagar" },
                    { id: "entrada", nome: "Só a receber" },
                  ],
                },
              ],
            },
          ]}
        />

        <Abas
          rotulo="Situação"
          abas={[
            { href: abaLink(), texto: "Em aberto", ativa: aba === "previsto", contagem: abertos.length },
            { href: abaLink("pagos"), texto: "Pagos", ativa: aba === "pago" },
            { href: abaLink("cancelados"), texto: "Cancelados", ativa: aba === "cancelado" },
          ]}
        />

        {lista.length === 0 ? (
          <div className="superficie px-4 py-12 text-center">
            <p className="font-medium">
              {filtrando ? "Nada com esse filtro." : aba === "pago" ? "Nenhuma conta paga ainda." : aba === "cancelado" ? "Nenhuma conta cancelada." : "Nada em aberto."}
            </p>
            {aba === "previsto" && !filtrando ? (
              <p className="mx-auto mt-1 max-w-md text-sm text-texto-suave">
                {podeEditar
                  ? "Use “Nova conta” para cadastrar a luz do mês que vem, as parcelas do trator ou uma venda combinada. O Portal avisa quando vencer."
                  : "Quando a equipe cadastrar uma conta com data, ela aparece aqui."}
              </p>
            ) : null}
          </div>
        ) : aba === "previsto" ? (
          <div className="grid gap-5">
            {agruparPorPrazo(lista, hoje).map(({ grupo, itens }) =>
              // O que está longe e é muito (parcelas) fica recolhido: não é trabalho de hoje.
              grupo === "depois" && itens.length > 6 && !filtrando ? (
                <details key={grupo}>
                  <summary className="superficie flex min-h-11 cursor-pointer items-center gap-2 px-4 text-sm font-semibold hover:bg-fundo-hover">
                    {ROTULO_DO_PRAZO[grupo]}
                    <span className="font-normal text-texto-suave tabular-nums">{itens.length} contas</span>
                  </summary>
                  <div className="mt-2">
                    <Lista itens={itens} hoje={hoje} comCliente={!contrato} podeEditar={podeEditar} />
                  </div>
                </details>
              ) : (
              <section key={grupo} aria-labelledby={`g-${grupo}`}>
                <h2 id={`g-${grupo}`} className={cn("mb-2 flex items-baseline gap-2 text-sm font-semibold", grupo === "vencidos" && "text-erro")}>
                  {ROTULO_DO_PRAZO[grupo]}
                  <span className="font-normal text-texto-suave tabular-nums">{itens.length}</span>
                </h2>
                <Lista itens={itens} hoje={hoje} comCliente={!contrato} podeEditar={podeEditar} />
              </section>
              ),
            )}
          </div>
        ) : (
          <Lista itens={lista} hoje={hoje} comCliente={!contrato} podeEditar={podeEditar} />
        )}
        {historico && historico.length === 100 ? <p className="mt-2 text-xs text-texto-suave">Aqui ficam as 100 mais recentes.</p> : null}
      </main>
    );
  },
);

function Lista({ itens, hoje, comCliente, podeEditar }: { itens: PrevistoDaEquipe[]; hoje: string; comCliente: boolean; podeEditar: boolean }) {
  return (
    <ul className="superficie divide-y divide-borda">
      {itens.map((p) => {
        const s = situacaoDoPrevisto(p, hoje);
        const detalhes = [comCliente ? p.cliente : null, p.fornecedor, p.rubrica ?? "sem conta do plano", p.unidade, p.conta_bancaria].filter(Boolean);
        return (
          <li key={p.id} className="grid grid-cols-[3.25rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-4 py-3 sm:grid-cols-[3.25rem_minmax(0,1fr)_auto_auto]">
            <DataEmBloco iso={p.vencimento} classe={s === "vencido" ? "bg-erro-suave text-erro" : s === "vence_hoje" ? "bg-alerta-suave text-alerta" : "bg-fundo-alt"} />
            <div className="min-w-0">
              <p className="truncate font-medium">{p.descricao}</p>
              <p className="text-xs text-texto-suave sm:truncate">
                {s === "vence_hoje" ? <span className="font-medium text-alerta">vence hoje · </span> : null}
                {s === "pago" && p.pago_em ? `${p.sentido === "entrada" ? "recebido" : "pago"} em ${formatarData(p.pago_em)} · ` : null}
                {s === "cancelado" ? `cancelado: ${p.motivo} · ` : null}
                {detalhes.join(" · ")}
              </p>
            </div>
            <p className={cn("col-start-2 font-semibold tabular-nums sm:col-start-auto sm:text-right", p.sentido === "entrada" && "text-info", s === "cancelado" && "line-through opacity-60")}>
              {p.sentido === "saida" ? "−" : "+"} {formatarReais(p.valor)}
            </p>
            {podeEditar ? (
              <div className="col-start-2 sm:col-start-auto sm:min-w-36">
                <AcoesDoPrevisto previsto={p} />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Dia em cima, mês embaixo: a data é o que se procura nesta lista. */
function DataEmBloco({ iso, classe }: { iso: string; classe: string }) {
  const [, , dia] = iso.split("-");
  return (
    <span className={cn("grid justify-items-center rounded-md py-1 leading-tight", classe)}>
      <span className="sr-only">Vencimento {formatarData(iso)}</span>
      <span aria-hidden className="text-lg font-semibold tabular-nums">
        {dia}
      </span>
      <span aria-hidden className="text-xs">
        {rotuloCurtoDoMes(`${iso.slice(0, 7)}-01`)}
      </span>
    </span>
  );
}

/** Os seis meses adiante: duas barras por mês, na mesma escala, com o número ao lado. */
function ProximosMeses({ meses }: { meses: MesPrevisto[] }) {
  const maior = Math.max(...meses.flatMap((m) => [m.pagar, m.receber]), 1);
  return (
    <section aria-labelledby="proximos" className="superficie mb-4 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="proximos" className="text-sm font-medium">
          Próximos meses
        </h2>
        <p className="flex gap-4 text-xs text-texto-suave">
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-sm bg-erro" /> a pagar
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-sm bg-info" /> a receber
          </span>
        </p>
      </div>
      <ul className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
        {meses.map((m) => (
          <li key={m.mes}>
            <p className="text-sm font-medium first-letter:uppercase">{rotuloDoMes(m.mes)}</p>
            {(
              [
                ["a pagar", m.pagar, "bg-erro"],
                ["a receber", m.receber, "bg-info"],
              ] as const
            ).map(([rotulo, valor, cor]) => (
              <div key={rotulo} className="mt-1 grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-3">
                <span aria-hidden className="h-2 overflow-hidden rounded-full bg-fundo-hover">
                  <span className={cn("block h-full rounded-full", cor)} style={{ width: `${(valor / maior) * 100}%` }} />
                </span>
                <span className="text-right text-xs tabular-nums">
                  <span className="sr-only">{rotulo}: </span>
                  {formatarReais(valor)}
                </span>
              </div>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Cartao({ icone, tom, titulo, valor, nota, classe }: { icone: LucideIcon; tom: Tom; titulo: string; valor: number; nota: string; classe?: string }) {
  return (
    <div className="superficie p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium">{titulo}</p>
        <IconeEmQuadro icone={icone} tom={tom} tamanho="sm" />
      </div>
      <p className={cn("mt-2 text-base font-semibold tabular-nums sm:text-xl", classe)}>{formatarReais(valor)}</p>
      <p className="mt-0.5 text-sm text-texto-suave">{nota}</p>
    </div>
  );
}
