import Link from "next/link";

import { ATENDIMENTO, TIPO_DUVIDA } from "@/features/funcionario/textos";

/**
 * "Nunca sem saída" (docs/04): toda tela do funcionário diz a quem pedir
 * ajuda. Texto suave, sem caixa e sem cor — é caminho, não chamada.
 */
export function LinhaDeAjuda({ comPedidos = true }: { comPedidos?: boolean }) {
  // Contrato que esconde os pedidos (0035): a saída é o contato, não um link
  // para uma tela que não abre.
  if (!comPedidos) {
    return (
      <footer className="mx-auto w-full max-w-xl px-4 pt-2 pb-6 text-texto-suave">
        <p>Precisa de ajuda? Fale com {ATENDIMENTO.contato}.</p>
      </footer>
    );
  }
  return (
    <footer className="mx-auto w-full max-w-xl px-4 pt-2 pb-6 text-texto-suave">
      <p>
        Precisa de ajuda?{" "}
        <Link
          href={`/pedidos/novo?tipo=${TIPO_DUVIDA}`}
          className="py-3 text-acao underline underline-offset-2"
        >
          Faça um pedido de Dúvida
        </Link>{" "}
        ou fale com {ATENDIMENTO.contato}.
      </p>
    </footer>
  );
}
