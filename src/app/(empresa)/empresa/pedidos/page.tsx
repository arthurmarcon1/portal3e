import type { Metadata } from "next";

import { BadgeStatus } from "@/components/badge-status";
import { formatarData } from "@/features/documentos/formato";
import { pedidosDaEmpresa } from "@/features/empresa/queries";
import { ROTULO_STATUS_INTERNO, ROTULO_TIPO } from "@/features/solicitacoes/fluxo";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";

export const metadata: Metadata = { title: "Pedidos · Portal 3e" };

/** Cor do badge: o mapa de `BadgeStatus` tem `aberta`; o resto cai no neutro com o rótulo certo. */
const COR: Record<string, string> = {
  aberta: "aberta",
  em_analise: "pendente",
  pendente_solicitante: "pendente",
  aprovada: "confirmado",
  concluida: "confirmado",
  recusada: "recusada",
  cancelada: "arquivado",
};

/**
 * Situação dos pedidos do contrato e dos funcionários dele. Só acompanhamento:
 * tipo, situação e datas — o conteúdo do pedido não sai do banco para a
 * empresa (0033, `pedidos_da_empresa`).
 */
export default paginaProtegida(
  { tipo: "empresa", modulo: "solicitacoes", acao: "ver" },
  async function PaginaPedidosEmpresa() {
    const pedidos = await pedidosDaEmpresa();
    return (
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6">
        <h1 className="text-2xl font-semibold">Pedidos</h1>
        <p className="mb-5 mt-1 text-sm text-texto-suave">
          A situação dos pedidos dos seus funcionários e contratos. O conteúdo de cada pedido fica com a 3e.
        </p>
        {pedidos.length === 0 ? (
          <p className="superficie px-4 py-8 text-center text-texto-suave">Nenhum pedido por enquanto.</p>
        ) : (
          <ul className="superficie divide-y divide-borda">
            {pedidos.map((p) => (
              <li key={p.solicitacao_id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3">
                <span className="min-w-0">
                  <span className="block font-medium">
                    {ROTULO_TIPO[p.tipo]}
                    {p.pessoa_nome ? ` · ${p.pessoa_nome}` : ""}
                  </span>
                  <span className="block text-sm text-texto-suave tabular-nums">
                    {p.protocolo} · aberto em {formatarData(p.aberta_em)}
                    {p.prazo ? ` · prazo ${formatarData(p.prazo)}` : ""}
                    {p.unidade_nome ? ` · ${p.unidade_nome}` : p.contrato_numero ? ` · ${p.contrato_numero}` : ""}
                  </span>
                </span>
                <BadgeStatus status={COR[p.situacao] ?? p.situacao} rotulo={ROTULO_STATUS_INTERNO[p.situacao]} />
              </li>
            ))}
          </ul>
        )}
      </main>
    );
  },
);
