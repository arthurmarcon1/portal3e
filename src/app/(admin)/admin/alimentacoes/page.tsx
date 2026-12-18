import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, FileText, ImageIcon, MessageCircle, Mic, Upload } from "lucide-react";

import { BadgeStatus } from "@/components/badge-status";
import { FiltrosNaUrl } from "@/components/filtros-na-url";
import { Abas, linkDaLista, paginaDaBusca, Paginacao } from "@/components/navegacao-de-lista";
import { ROTULO_DO_TIPO } from "@/features/alimentacoes/original";
import { ALIMENTACOES_POR_PAGINA, contratosParaEnvio, listarAlimentacoes } from "@/features/alimentacoes/queries";
import { transcricaoDisponivel } from "@/features/alimentacoes/transcricao";
import { formatarDataHora } from "@/features/documentos/formato";
import { formatarReais } from "@/features/financeiro/painel";
import { filtroDeCliente } from "@/features/movimento/filtros";
import { contratosDoConecta } from "@/features/movimento/queries";
import { temPermissao } from "@/lib/auth/sessao";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";

import { FormularioEnvio } from "./formulario-envio";

export const metadata: Metadata = { title: "Alimentações · Portal 3e" };

const BASE = "/admin/alimentacoes";
type Busca = { ver?: string; contrato?: string; busca?: string; pagina?: string };
const ABAS = { conferidas: "conferida", recusadas: "recusada", todas: undefined } as const;

/**
 * 3e Conecta — a fila de alimentações (0029). O que o produtor mandou entra
 * como pendente, com a sugestão das regras ao lado; a conferência acontece na
 * página de cada uma. Abre nas pendentes: é o que há para fazer.
 */
export default paginaProtegida(
  { tipo: "interno", modulo: "alimentacoes", acao: "ver" },
  async function PaginaAlimentacoes({ searchParams }: { searchParams: Promise<Busca> }) {
    const busca = await searchParams;
    const ver = busca.ver && busca.ver in ABAS ? (busca.ver as keyof typeof ABAS) : undefined;
    const contratos = await contratosDoConecta();
    const contrato = contratos.find((c) => c.id === busca.contrato);
    const termo = busca.busca?.trim().slice(0, 80) || undefined;
    const pagina = paginaDaBusca(busca.pagina);
    const [{ linhas, total, pendentes }, podeEnviar] = await Promise.all([
      listarAlimentacoes({ status: ver ? ABAS[ver] : "pendente", contrato: contrato?.id, busca: termo, pagina }),
      temPermissao("alimentacoes", "criar"),
    ]);
    const paraEnvio = podeEnviar ? await contratosParaEnvio() : [];
    const fixos = { contrato: contrato?.id, busca: termo };
    const aba = (v?: string) => linkDaLista(BASE, { ...fixos, ver: v });

    return (
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="mb-1 text-xl font-semibold">Alimentações</h1>
            <p className="text-sm text-texto-suave">Áudios, fotos e PDFs que o produtor mandou. Confira a sugestão antes de virar lançamento.</p>
          </div>
          {podeEnviar ? (
            <Link
              href="/admin/alimentacoes/whatsapp"
              className="inline-flex min-h-11 items-center gap-2 rounded-md border border-borda-superficie bg-fundo px-4 text-sm font-medium shadow-[var(--sombra-card)] hover:bg-fundo-hover"
            >
              <MessageCircle aria-hidden strokeWidth={1.75} className="size-4" />
              WhatsApp (simulador)
            </Link>
          ) : null}
        </div>

        {podeEnviar ? (
          <details className="group mb-5">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md bg-acao px-4 text-sm font-medium text-white hover:bg-acao-hover [&::-webkit-details-marker]:hidden">
              <Upload aria-hidden strokeWidth={1.75} className="size-4" />
              Enviar áudio, foto ou PDF
            </summary>
            <div className="mt-3">
              <FormularioEnvio contratos={paraEnvio} transcricaoAutomatica={transcricaoDisponivel()} />
            </div>
          </details>
        ) : null}

        <Abas
          rotulo="Situação"
          abas={[
            { href: aba(), texto: "A conferir", ativa: !ver, contagem: pendentes },
            { href: aba("conferidas"), texto: "Conferidas", ativa: ver === "conferidas" },
            { href: aba("recusadas"), texto: "Recusadas", ativa: ver === "recusadas" },
            { href: aba("todas"), texto: "Todas", ativa: ver === "todas" },
          ]}
        />
        <FiltrosNaUrl
          base={BASE}
          fixos={{ ver }}
          busca={busca.busca ?? ""}
          placeholder="Palavra do áudio ou da descrição…"
          listas={[filtroDeCliente(contratos, contrato?.id ?? "", "Todos os clientes")]}
        />

        {linhas.length === 0 ? (
          <div className="superficie px-4 py-12 text-center">
            <p className="font-medium">{termo || contrato ? "Nada com esse filtro." : ver ? "Nenhuma alimentação aqui." : "Tudo conferido."}</p>
            {!ver && !termo && !contrato ? (
              <p className="mx-auto mt-1 max-w-md text-sm text-texto-suave">Quando o produtor mandar um áudio, uma foto ou um PDF, aparece aqui.</p>
            ) : null}
          </div>
        ) : (
          <ul className="superficie divide-y divide-borda">
            {linhas.map((a) => {
              const Icone = a.tipo === "audio" ? Mic : a.tipo === "documento" ? FileText : ImageIcon;
              const valor = a.extracao?.valor;
              return (
                <li key={a.id}>
                  <Link href={`/admin/alimentacoes/${a.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-fundo-hover">
                    <Icone aria-hidden strokeWidth={1.5} className="size-5 shrink-0 text-texto-suave" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {a.transcricao ?? `${ROTULO_DO_TIPO[a.tipo]} sem ${a.tipo === "audio" ? "transcrição" : "descrição"}`}
                      </span>
                      <span className="block text-xs text-texto-suave tabular-nums">
                        {ROTULO_DO_TIPO[a.tipo]}
                        {a.canal === "whatsapp" ? " pelo WhatsApp" : a.canal === "simulador" ? " pelo WhatsApp (simulador)" : ""} · {a.contrato_numero} ·{" "}
                        {formatarDataHora(a.criado_em)}
                        {typeof valor === "number" ? ` · sugestão ${formatarReais(valor)}` : ""}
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
        <Paginacao pagina={pagina} porPagina={ALIMENTACOES_POR_PAGINA} total={total} link={(p) => linkDaLista(BASE, { ...fixos, ver, pagina: p })} />
      </main>
    );
  },
);
