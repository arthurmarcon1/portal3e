import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck, Wallet, ChevronRight, FileText, ImageIcon, MessageCircle, Mic } from "lucide-react";

import { BadgeStatus } from "@/components/badge-status";
import { ROTULO_DO_TIPO } from "@/features/alimentacoes/original";
import { listarAlimentacoes, contratosParaEnvio } from "@/features/alimentacoes/queries";
import { transcricaoDisponivel } from "@/features/alimentacoes/transcricao";
import { formatarDataHora } from "@/features/documentos/formato";
import { temPermissao } from "@/lib/auth/sessao";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";

import { FormularioEnvio } from "./formulario-envio";

export const metadata: Metadata = { title: "Alimentações · Portal 3e" };

const MOEDA = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/**
 * 3e Conecta — a fila de alimentações (prova de conceito, 0029).
 *
 * O que o produtor mandou entra aqui como pendente, com a sugestão das regras
 * ao lado; a conferência acontece na página de cada uma. Pendentes primeiro.
 */
export default paginaProtegida(
  { tipo: "interno", modulo: "alimentacoes", acao: "ver" },
  async function PaginaAlimentacoes() {
    const [alimentacoes, podeEnviar] = await Promise.all([
      listarAlimentacoes(),
      temPermissao("alimentacoes", "criar"),
    ]);
    const contratos = podeEnviar ? await contratosParaEnvio() : [];
    const ordenadas = [...alimentacoes].sort(
      (a, b) => Number(b.status === "pendente") - Number(a.status === "pendente"),
    );

    return (
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="mb-1 text-xl font-semibold">Alimentações</h1>
            <p className="text-sm text-texto-suave">
              Áudios, fotos e PDFs que o produtor mandou. Confira a sugestão antes de virar lançamento.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/alimentacoes/movimento"
            className="inline-flex min-h-11 items-center gap-2 rounded-md bg-acao px-4 text-sm font-medium text-white shadow-[var(--sombra-card)] hover:bg-acao-hover"
          >
            <Wallet aria-hidden strokeWidth={1.75} className="size-4" />
            A pagar e a receber
          </Link>
          <Link
            href="/admin/alimentacoes/fechamento"
            className="inline-flex min-h-11 items-center gap-2 rounded-md border border-borda bg-fundo px-4 text-sm font-medium shadow-[var(--sombra-card)] hover:bg-fundo-hover"
          >
            <CalendarCheck aria-hidden strokeWidth={1.75} className="size-4" />
            Fechamento do mês
          </Link>
          {podeEnviar ? (
            <Link
              href="/admin/alimentacoes/whatsapp"
              className="inline-flex min-h-11 items-center gap-2 rounded-md border border-borda bg-fundo px-4 text-sm font-medium shadow-[var(--sombra-card)] hover:bg-fundo-hover"
            >
              <MessageCircle aria-hidden strokeWidth={1.75} className="size-4" />
              WhatsApp (simulador)
            </Link>
          ) : null}
          </div>
        </div>

        {podeEnviar ? (
          <FormularioEnvio contratos={contratos} transcricaoAutomatica={transcricaoDisponivel()} />
        ) : null}

        <section aria-labelledby="fila" className="mt-6">
          <h2 id="fila" className="mb-3 text-base font-semibold">
            Recebidas
          </h2>
          {ordenadas.length === 0 ? (
            <div className="superficie px-4 py-10 text-center">
              <p className="font-medium">Nenhuma alimentação ainda.</p>
              <p className="mx-auto mt-1 max-w-md text-sm text-texto-suave">
                Envie o áudio, a foto ou o PDF que o produtor mandou. Ela aparece aqui para conferência.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-borda superficie">
              {ordenadas.map((a) => {
                const Icone = a.tipo === "audio" ? Mic : a.tipo === "documento" ? FileText : ImageIcon;
                const valor = a.extracao?.valor;
                return (
                  <li key={a.id}>
                    <Link
                      href={`/admin/alimentacoes/${a.id}`}
                      className="flex items-center gap-3 px-4 py-3 hover:bg-fundo-hover"
                    >
                      <Icone aria-hidden strokeWidth={1.5} className="size-5 shrink-0 text-texto-suave" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">
                          {a.transcricao ?? `${ROTULO_DO_TIPO[a.tipo]} sem ${a.tipo === "audio" ? "transcrição" : "descrição"}`}
                        </span>
                        <span className="block text-xs text-texto-suave tabular-nums">
                          {ROTULO_DO_TIPO[a.tipo]}
                          {a.canal === "whatsapp" ? " pelo WhatsApp" : a.canal === "simulador" ? " pelo WhatsApp (simulador)" : ""} ·{" "}
                          {a.contrato_numero} ·{" "}
                          {formatarDataHora(a.criado_em)}
                          {typeof valor === "number" ? ` · sugestão ${MOEDA.format(valor)}` : ""}
                        </span>
                      </span>
                      <BadgeStatus status={a.status} />
                      <ChevronRight aria-hidden strokeWidth={1.5} className="size-5 shrink-0 text-texto-suave" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>
    );
  },
);
