import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowDownCircle, ArrowUpCircle, CalendarClock, ChevronLeft, ChevronRight, Pencil } from "lucide-react";

import { hojeEmBrasilia } from "@/features/documentos/funcionario";
import { formatarData } from "@/features/documentos/formato";
import { cadastrosDoContrato, contratosParaEnvio, rubricasDoContrato, unidadesDoContrato } from "@/features/alimentacoes/queries";
import { formatarReais } from "@/features/financeiro/painel";
import { contasDoPlano, lancamentosRecentes, previstosDoContrato } from "@/features/movimento/queries";
import { resumirPrevistos, situacaoDoPrevisto, type SituacaoDoPrevisto } from "@/features/movimento/resumo";
import { idValido } from "@/features/documentos/entrega";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";
import { temPermissao } from "@/lib/auth/sessao";
import { cn } from "@/lib/utils";

import { AcoesDoPrevisto, FormularioMovimento, FormularioNovaConta } from "./formularios";

export const metadata: Metadata = { title: "A pagar e a receber · Portal 3e" };

const SELO: Record<SituacaoDoPrevisto, { texto: string; classe: string }> = {
  vencido: { texto: "Vencido", classe: "bg-erro-suave text-erro border-erro/30" },
  vence_hoje: { texto: "Vence hoje", classe: "bg-alerta-suave text-alerta border-alerta/30" },
  a_vencer: { texto: "A vencer", classe: "bg-info-suave text-info border-info/30" },
  pago: { texto: "Pago", classe: "bg-sucesso-suave text-sucesso border-sucesso/30" },
};

/**
 * Contas a pagar e a receber do contrato, e o lançamento pela tela (0053).
 * Pedido de 2026-12-18: "previstos, pagamentos pendentes; hoje parece que só
 * tem visualização". Previsto não entra nos painéis até ser pago; pagar cria
 * o lançamento na data do pagamento.
 */
export default paginaProtegida(
  { tipo: "interno", modulo: "alimentacoes", acao: "ver" },
  async function PaginaMovimento({ searchParams }: { searchParams: Promise<{ contrato?: string; ver?: string }> }) {
    const busca = await searchParams;
    const contratos = await contratosParaEnvio();
    const contrato = contratos.find((c) => c.id === busca.contrato) ?? contratos.find((c) => /bica/i.test(c.nome)) ?? contratos[0];
    const hoje = hojeEmBrasilia();

    if (!contrato || (busca.contrato && !idValido(busca.contrato))) {
      return (
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 lg:px-8">
          <h1 className="text-xl font-semibold">A pagar e a receber</h1>
          <p className="mt-2 text-sm text-texto-suave">Nenhum contrato ativo no seu escopo.</p>
        </main>
      );
    }

    const [podeEditar, previstos, rubricas, unidades, cadastros, plano, recentes] = await Promise.all([
      temPermissao("alimentacoes", "editar"),
      previstosDoContrato(contrato.id),
      rubricasDoContrato(contrato.id),
      unidadesDoContrato(contrato.id),
      cadastrosDoContrato(contrato.id),
      contasDoPlano(contrato.id),
      lancamentosRecentes(contrato.id),
    ]);
    const resumo = resumirPrevistos(previstos, hoje);
    const mostrarPagos = busca.ver === "pagos";
    const lista = previstos.filter((p) => (mostrarPagos ? p.status === "pago" : p.status === "previsto"));
    const base = `/admin/alimentacoes/movimento?contrato=${contrato.id}`;

    return (
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <Link href="/admin/alimentacoes" className="mb-3 inline-flex min-h-11 items-center gap-1 text-sm text-texto-suave hover:text-texto">
          <ChevronLeft aria-hidden className="size-4" /> Alimentações
        </Link>
        <h1 className="mb-1 text-xl font-semibold">A pagar e a receber</h1>
        <p className="mb-4 text-sm text-texto-suave">
          O que vai sair e entrar, com data. Previsto não conta nos painéis até ser pago — pagar vira lançamento.
        </p>

        <nav aria-label="Contrato" className="mb-6 flex flex-wrap gap-2">
          {contratos.map((c) => (
            <Link
              key={c.id}
              href={`/admin/alimentacoes/movimento?contrato=${c.id}`}
              aria-current={c.id === contrato.id ? "page" : undefined}
              className={cn(
                "inline-flex min-h-9 items-center rounded-full border px-3 text-sm",
                c.id === contrato.id ? "border-acao bg-acao text-white" : "border-borda-superficie bg-fundo hover:bg-fundo-hover",
              )}
            >
              {c.nome}
            </Link>
          ))}
        </nav>

        <section aria-label="Resumo" className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Cartao
            icone={<AlertTriangle aria-hidden className="size-5" />}
            cor="erro"
            titulo="Pagamentos pendentes"
            valor={formatarReais(resumo.pagarVencido)}
            nota={`${resumo.qtdVencidos} ${resumo.qtdVencidos === 1 ? "item vencido" : "itens vencidos"}${resumo.receberVencido ? ` · ${formatarReais(resumo.receberVencido)} a receber atrasado` : ""}`}
          />
          <Cartao icone={<ArrowDownCircle aria-hidden className="size-5" />} cor="alerta" titulo="A pagar em 30 dias" valor={formatarReais(resumo.pagar30)} />
          <Cartao icone={<ArrowUpCircle aria-hidden className="size-5" />} cor="info" titulo="A receber em 30 dias" valor={formatarReais(resumo.receber30)} />
          <Cartao
            icone={<CalendarClock aria-hidden className="size-5" />}
            cor={resumo.saldo30 < 0 ? "erro" : "sucesso"}
            titulo="Saldo previsto (30 dias)"
            valor={formatarReais(resumo.saldo30)}
          />
        </section>

        {podeEditar ? (
          <section aria-labelledby="novo" className="superficie mb-6 border-t-4 border-t-acao p-4 lg:p-6">
            <h2 id="novo" className="mb-4 text-base font-semibold">
              Novo lançamento ou previsto
            </h2>
            <FormularioMovimento
              contrato={contrato.id}
              rubricas={rubricas}
              unidades={unidades}
              fornecedores={cadastros.fornecedores}
              contas={cadastros.contas}
            />
          </section>
        ) : null}

        <section aria-labelledby="lista" className="mb-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 id="lista" className="text-base font-semibold">
              {mostrarPagos ? "Pagos" : "Em aberto"}
            </h2>
            <div className="flex gap-1 rounded-md border border-borda-superficie bg-fundo p-1 text-sm">
              <Link href={base} className={cn("rounded px-3 py-1.5", !mostrarPagos && "bg-acao-suave font-medium text-acao")}>
                Em aberto
              </Link>
              <Link href={`${base}&ver=pagos`} className={cn("rounded px-3 py-1.5", mostrarPagos && "bg-acao-suave font-medium text-acao")}>
                Pagos
              </Link>
            </div>
          </div>
          {lista.length === 0 ? (
            <div className="superficie px-4 py-10 text-center text-sm text-texto-suave">
              {mostrarPagos ? "Nenhum previsto pago ainda." : "Nada em aberto. Crie um previsto acima: conta de luz, parcela, venda combinada."}
            </div>
          ) : (
            <ul className="superficie divide-y divide-borda">
              {lista.map((p) => {
                const s = situacaoDoPrevisto(p, hoje);
                return (
                  <li key={p.id} className={cn("grid gap-3 px-4 py-3 lg:grid-cols-[1fr_auto]", s === "vencido" && "bg-erro-suave/40")}>
                    <div className="flex min-w-0 items-start gap-3">
                      <span className={cn("mt-0.5 inline-flex shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium", SELO[s].classe)}>
                        {SELO[s].texto}
                      </span>
                      <div className="min-w-0">
                        <p className="font-medium">
                          {p.descricao}{" "}
                          <span className={cn("tabular-nums", p.sentido === "saida" ? "text-erro" : "text-info")}>
                            {p.sentido === "saida" ? "−" : "+"} {formatarReais(p.valor)}
                          </span>
                        </p>
                        <p className="text-xs text-texto-suave">
                          {s === "pago" && p.pago_em ? `Pago em ${formatarData(p.pago_em)} · venc. ` : "Vence "}
                          {formatarData(p.vencimento)}
                          {p.rubrica ? ` · ${p.rubrica}` : " · sem conta do plano"}
                          {p.fornecedor ? ` · ${p.fornecedor}` : ""}
                          {p.unidade ? ` · ${p.unidade}` : ""}
                          {p.conta_bancaria ? ` · ${p.conta_bancaria}` : ""}
                        </p>
                      </div>
                    </div>
                    {podeEditar && p.status === "previsto" ? (
                      <AcoesDoPrevisto
                        id={p.id}
                        valor={p.valor}
                        temConta={Boolean(p.rubrica)}
                        rubricas={rubricas.filter((r) => !r.natureza || r.natureza === (p.sentido === "entrada" ? "receita" : "despesa"))}
                        contas={cadastros.contas}
                      />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="recentes" className="mb-6">
          <h2 id="recentes" className="mb-3 text-base font-semibold">
            Últimos lançamentos
          </h2>
          {recentes.length === 0 ? (
            <div className="superficie px-4 py-8 text-center text-sm text-texto-suave">Nenhum lançamento neste contrato ainda.</div>
          ) : (
            <ul className="superficie divide-y divide-borda">
              {recentes.map((l) => {
                const entrada = l.natureza ? l.natureza === "receita" : l.sentido === "entrada";
                const cor = l.tipo === "transferencia" ? "text-texto-suave" : entrada ? "text-info" : "text-erro";
                return (
                  <li key={l.id}>
                    <Link
                      href={`/admin/alimentacoes/lancamentos/${l.id}?volta=${encodeURIComponent(base)}`}
                      className="flex items-center gap-3 px-4 py-2.5 hover:bg-fundo-hover"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{l.descricao}</span>
                        <span className="block text-xs text-texto-suave">
                          {formatarData(l.data ?? l.competencia)} ·{" "}
                          {l.tipo === "transferencia" ? "transferência" : (l.rubrica ?? "sem conta do plano")}
                          {l.fornecedor ? ` · ${l.fornecedor}` : ""} · {l.origem === "manual" ? "lançado na tela" : l.origem === "importacao" ? "planilha" : "alimentação"}
                        </span>
                      </span>
                      <span className={cn("text-sm font-medium tabular-nums", cor)}>{formatarReais(l.valor)}</span>
                      {podeEditar ? (
                        <Pencil aria-label="Corrigir" strokeWidth={1.5} className="size-4 shrink-0 text-texto-suave" />
                      ) : (
                        <ChevronRight aria-hidden strokeWidth={1.5} className="size-4 shrink-0 text-texto-suave" />
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {podeEditar ? (
          <section aria-labelledby="plano" className="superficie p-4 lg:p-6">
            <h2 id="plano" className="mb-1 text-base font-semibold">
              Plano de contas do cliente
            </h2>
            <p className="mb-4 text-sm text-texto-suave">
              {rubricas.length} contas para lançar. Falta alguma? Crie aqui — vale para todos os contratos deste cliente.
            </p>
            <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
              <FormularioNovaConta contrato={contrato.id} contas={plano} />
              <ul className="max-h-80 overflow-y-auto rounded-md border border-borda bg-fundo-alt p-3 text-sm">
                {rubricas.map((r) => (
                  <li key={r.id} className="flex items-center gap-2 py-0.5">
                    <span className={cn("size-2 shrink-0 rounded-full", r.natureza === "receita" ? "bg-info" : "bg-erro")} aria-hidden />
                    {r.nome}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ) : null}
      </main>
    );
  },
);

const CORES = {
  erro: "border-t-erro text-erro bg-erro-suave",
  alerta: "border-t-alerta text-alerta bg-alerta-suave",
  info: "border-t-info text-info bg-info-suave",
  sucesso: "border-t-sucesso text-sucesso bg-sucesso-suave",
} as const;

function Cartao({
  icone,
  cor,
  titulo,
  valor,
  nota,
}: {
  icone: React.ReactNode;
  cor: keyof typeof CORES;
  titulo: string;
  valor: string;
  nota?: string;
}) {
  return (
    <div className={cn("superficie border-t-4 p-4", CORES[cor].split(" ")[0])}>
      <div className={cn("mb-2 inline-flex size-9 items-center justify-center rounded-full", CORES[cor].split(" ").slice(1).join(" "))}>{icone}</div>
      <p className="text-sm text-texto-suave">{titulo}</p>
      <p className={cn("text-2xl font-semibold tabular-nums", CORES[cor].split(" ")[1])}>{valor}</p>
      {nota ? <p className="mt-1 text-xs text-texto-suave">{nota}</p> : null}
    </div>
  );
}
