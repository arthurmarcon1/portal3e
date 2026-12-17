/**
 * Plano de contas do Conecta (0042): conta e subconta, por cliente.
 *
 * Puro, sem banco. Recebe as rubricas ativas que a pessoa enxerga (as da
 * organização e as dos clientes do escopo) e devolve as que servem para
 * lançar num contrato de um cliente:
 *
 * - cliente com plano próprio usa SÓ o dele (o plano da fazenda não se
 *   mistura com as rubricas genéricas);
 * - cliente sem plano usa as rubricas da organização (`contratante_id` nulo);
 * - lança-se na folha da árvore: subconta, ou conta sem subcontas. A conta
 *   que tem subcontas é título, não opção.
 */

export type RubricaDoPlano = {
  id: string;
  nome: string;
  palavras_chave: string[];
  pai_id: string | null;
  contratante_id: string | null;
  /** `receita` ou `despesa` (0038); a subconta herda da pai. */
  natureza?: string;
};

export type OpcaoDeRubrica = {
  id: string;
  /** "Conta › Subconta", ou só o nome da conta. */
  nome: string;
  /** Nome da conta pai, para agrupar na tela. Nulo na conta sem subcontas. */
  conta: string | null;
  palavras_chave: string[];
  natureza?: string;
};

export function planoDoCliente(rubricas: readonly RubricaDoPlano[], contratanteId: string | null): OpcaoDeRubrica[] {
  const temProprio = contratanteId !== null && rubricas.some((r) => r.contratante_id === contratanteId);
  const doPlano = rubricas.filter((r) => r.contratante_id === (temProprio ? contratanteId : null));

  const porId = new Map(doPlano.map((r) => [r.id, r]));
  const comFilhas = new Set(doPlano.flatMap((r) => (r.pai_id ? [r.pai_id] : [])));

  const opcoes = doPlano
    .filter((r) => !comFilhas.has(r.id))
    // Subconta cuja pai não veio (inativa): fica de fora, não vira solta.
    .filter((r) => r.pai_id === null || porId.has(r.pai_id))
    .map((r) => {
      const pai = r.pai_id ? porId.get(r.pai_id)! : null;
      return {
        id: r.id,
        nome: pai ? `${pai.nome} › ${r.nome}` : r.nome,
        conta: pai ? pai.nome : null,
        natureza: r.natureza,
        // A palavra da conta pai também aponta para a subconta.
        palavras_chave: pai ? [...new Set([...r.palavras_chave, ...pai.palavras_chave])] : r.palavras_chave,
      };
    });

  // Ordem do nome, "Outras" por último: é a saída, não a primeira opção.
  return opcoes.sort(
    (a, b) => Number(a.nome === "Outras") - Number(b.nome === "Outras") || a.nome.localeCompare(b.nome, "pt-BR"),
  );
}
