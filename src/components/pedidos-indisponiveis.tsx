import Link from "next/link";

import { Button } from "@/components/ui/button";
import { ATENDIMENTO } from "@/features/funcionario/textos";

/**
 * O contrato do funcionário esconde os pedidos (0035). Não é erro nem falta de
 * permissão: é como o contrato funciona. A tela diz isso e a quem procurar —
 * "nunca sem saída" (docs/04).
 */
export function PedidosIndisponiveis() {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 py-6">
      <h1 className="text-xl">Pedidos não estão disponíveis</h1>
      <p className="mt-2">
        No seu contrato, férias, afastamento e outros pedidos são tratados direto com {ATENDIMENTO.contato}.
      </p>
      <Button asChild className="mt-5 h-12 w-full text-base">
        <Link href="/inicio">Voltar ao início</Link>
      </Button>
    </main>
  );
}
