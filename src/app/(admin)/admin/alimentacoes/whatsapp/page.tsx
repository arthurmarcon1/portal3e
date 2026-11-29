import type { Metadata } from "next";
import Link from "next/link";

import { telefoneCanonico } from "@/features/whatsapp/mensagem";
import { respostaConfigurada } from "@/features/whatsapp/cloud-api";
import { transcricaoDisponivel } from "@/features/alimentacoes/transcricao";
import { paginaProtegida } from "@/lib/auth/pagina-protegida";
import { criarClienteServidor } from "@/lib/supabase/server";

import { SimuladorWhatsapp } from "./simulador-whatsapp";

export const metadata: Metadata = { title: "WhatsApp do Conecta · Portal 3e" };

/**
 * Simulador do WhatsApp do Conecta: manda, em nome de um produtor, o mesmo
 * que a Meta mandaria ao webhook. Serve para a demonstração e para testar o
 * caminho inteiro sem número da Meta (docs/06).
 */
export default paginaProtegida(
  { tipo: "interno", modulo: "alimentacoes", acao: "criar" },
  async function PaginaSimuladorWhatsapp() {
    // Quem tem telefone no cadastro. Client do usuário: a RLS de `usuarios`
    // decide quem aparece; se não aparecer ninguém, digita-se o número.
    const supabase = await criarClienteServidor();
    const { data } = await supabase
      .from("usuarios")
      .select("id, nome, tipo, telefone, status")
      .not("telefone", "is", null)
      .in("tipo", ["contratante", "interno"])
      .eq("status", "ativo")
      .order("nome");
    const remetentes = (data ?? [])
      .filter((u) => telefoneCanonico(u.telefone).length >= 10)
      .map((u) => ({
        id: u.id,
        nome: `${u.nome} · ${u.tipo === "contratante" ? "cliente" : "equipe"}`,
        telefone: u.telefone ?? "",
      }));

    return (
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <Link href="/admin/alimentacoes" className="text-sm text-texto-suave hover:text-acao hover:underline">
          Alimentações
        </Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">WhatsApp do Conecta</h1>
        <p className="mt-1 max-w-2xl text-sm text-texto-suave">
          Mande um áudio ou uma foto como se fosse o produtor. Passa pelo mesmo caminho do WhatsApp de verdade:
          reconhece quem enviou pelo telefone, guarda o original, transcreve, sugere os campos e cria a alimentação
          pendente para a equipe conferir.
        </p>

        <SimuladorWhatsapp
          remetentes={remetentes}
          transcricaoAutomatica={transcricaoDisponivel()}
          whatsappReal={respostaConfigurada()}
        />
      </main>
    );
  },
);
