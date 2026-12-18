/**
 * Módulos e ações do Portal — a lista canônica.
 *
 * Módulo puro, sem `server-only`: a grade de permissões em
 * `/admin/acessos/perfis` é Client Component e precisa das mesmas listas que
 * `exigirPermissao` usa no servidor. Uma segunda cópia no cliente divergiria
 * no primeiro módulo novo — e divergência aqui é tela oferecendo permissão que
 * o banco recusa.
 *
 * O `check` de `perfil_permissoes` reproduz estas listas no banco (migração
 * 0001, refeito na 0029). Módulo novo entra aqui, lá, e na matriz de docs/02.
 */

export const MODULOS = [
  "pessoas",
  "contratos",
  "documentos",
  "jornada",
  "solicitacoes",
  "comunicacao",
  "sst",
  "relatorios",
  "administracao",
  "financeiro",
  // 3e Conecta (0029): áudio e foto do produtor, conferidos pela equipe.
  "alimentacoes",
  // Importação de lançamentos por planilha (0052): `criar` = importar lançamentos.
  "importacao",
] as const;

export const ACOES = ["ver", "criar", "editar", "excluir", "exportar"] as const;

export type Modulo = (typeof MODULOS)[number];
export type Acao = (typeof ACOES)[number];

/** Nome legível de cada módulo — grade de perfis e tela de acesso negado. */
export const ROTULOS_MODULO: Record<Modulo, string> = {
  pessoas: "Pessoas",
  contratos: "Contratos",
  documentos: "Documentos",
  jornada: "Jornada",
  solicitacoes: "Solicitações",
  comunicacao: "Comunicação",
  sst: "SST",
  relatorios: "Relatórios",
  administracao: "Administração",
  financeiro: "Financeiro",
  alimentacoes: "Alimentações (Conecta)",
  importacao: "Importação de lançamentos",
};

export const ROTULOS_ACAO: Record<Acao, string> = {
  ver: "Ver",
  criar: "Criar",
  editar: "Editar",
  excluir: "Excluir",
  exportar: "Exportar",
};
