import type { Aberta, LinkDaConta } from "./abrir-conta";

/**
 * O endereço da visão do contrato com o mês e o que está aberto. Trocar o mês
 * fecha a conta aberta (a conta de um mês pode não existir no outro).
 * Os links de abrir conta descem até `#contas`, onde a lista está.
 */
export function linksDaVisao(base: string, mes: string | undefined, aberta: Aberta, comparar?: string) {
  const montar = (p: { mes?: string; conta?: string; subconta?: string; todas?: string; comparar?: string }, ancora = "") => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(p)) if (v) q.set(k, v);
    const s = q.toString();
    return `${base}${s ? `?${s}` : ""}${ancora}`;
  };
  const doMes = (m: string) => montar({ mes: m, comparar });
  const daConta: LinkDaConta = (troca) =>
    montar(
      {
        mes,
        conta: troca.conta === null ? undefined : (troca.conta ?? aberta.conta),
        subconta: troca.subconta === null ? undefined : (troca.subconta ?? aberta.subconta),
        todas: troca.todas === null ? undefined : (troca.todas ?? aberta.todas),
        comparar,
      },
      "#contas",
    );
  /** A comparação entre propriedades no mês ou no ano; desce até ela. */
  const daComparacao = (periodo: "mes" | "ano") =>
    montar({ mes, conta: aberta.conta, subconta: aberta.subconta, todas: aberta.todas, comparar: periodo === "ano" ? "ano" : undefined }, "#propriedades");
  return { doMes, daConta, daComparacao };
}
