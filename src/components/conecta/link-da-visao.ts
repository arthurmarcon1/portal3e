import type { Aberta, LinkDaConta } from "./abrir-conta";

/**
 * O endereço da visão do contrato com o mês e o que está aberto. Trocar o mês
 * fecha a conta aberta (a conta de um mês pode não existir no outro).
 * Os links de abrir conta descem até `#contas`, onde a lista está.
 */
export function linksDaVisao(base: string, mes: string | undefined, aberta: Aberta) {
  const montar = (p: { mes?: string; conta?: string; subconta?: string; todas?: string }, ancora = "") => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(p)) if (v) q.set(k, v);
    const s = q.toString();
    return `${base}${s ? `?${s}` : ""}${ancora}`;
  };
  const doMes = (m: string) => montar({ mes: m });
  const daConta: LinkDaConta = (troca) =>
    montar(
      {
        mes,
        conta: troca.conta === null ? undefined : (troca.conta ?? aberta.conta),
        subconta: troca.subconta === null ? undefined : (troca.subconta ?? aberta.subconta),
        todas: troca.todas === null ? undefined : (troca.todas ?? aberta.todas),
      },
      "#contas",
    );
  return { doMes, daConta };
}
