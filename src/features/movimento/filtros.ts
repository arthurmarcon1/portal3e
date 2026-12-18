import type { FiltroDeLista } from "@/components/filtros-na-url";
import { rotuloDoMes } from "@/features/alimentacoes/resumo";

import type { ContratoDoConecta } from "./queries";

/** O filtro de cliente das telas do Conecta: quem já tem movimento primeiro. */
export function filtroDeCliente(contratos: ContratoDoConecta[], valor: string, todos?: string): FiltroDeLista {
  const opcao = (c: ContratoDoConecta) => ({ id: c.id, nome: `${c.cliente} · ${c.numero}` });
  const outros = contratos.filter((c) => !c.emUso);
  return {
    nome: "contrato",
    rotulo: "Cliente",
    valor,
    todos,
    grupos: [
      { titulo: "Com movimento", opcoes: contratos.filter((c) => c.emUso).map(opcao) },
      ...(outros.length ? [{ titulo: "Ainda sem movimento", opcoes: outros.map(opcao) }] : []),
    ],
  };
}

/** Os últimos `quantos` meses até `hoje`, do mais recente ao mais antigo. */
export function ultimosMeses(hoje: string, quantos = 24): { id: string; nome: string }[] {
  const [ano, mes] = hoje.split("-").map(Number);
  return Array.from({ length: quantos }, (_, i) => {
    const id = new Date(Date.UTC(ano, mes - 1 - i, 1)).toISOString().slice(0, 10);
    const nome = rotuloDoMes(id);
    return { id, nome: nome.charAt(0).toLocaleUpperCase("pt-BR") + nome.slice(1) };
  });
}
