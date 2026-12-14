# Portal 3e — contexto do projeto

Você está trabalhando no **Portal 3e**, uma plataforma web de gestão de funcionários
terceirizados. O produto nasce para uso interno da 3e Gestão de Pessoas e será
comercializado depois para outras empresas de terceirização — por isso é
**multiempresa (multi-tenant) desde a primeira linha de código**.

Leia `docs/01-blueprint-produto.md` antes de qualquer tarefa de produto e
`docs/03-modelo-de-dados.md` antes de qualquer tarefa de banco.

---

## Stack

| Camada | Escolha | Observação |
|---|---|---|
| Framework | Next.js 16 (App Router) + TypeScript strict | Server Components por padrão |
| Estilo | Tailwind CSS v4 + shadcn/ui | tokens no `@theme` de `src/app/globals.css`; regras visuais em `docs/04-design-system.md` |
| Banco / Auth / Storage | Supabase (Postgres + RLS + Auth + Storage privado) | |
| Validação | Zod em toda entrada (form, Server Action, route handler) | |
| Formulários | react-hook-form + zodResolver | |
| Tabelas | TanStack Table | |
| E-mail | Resend | |
| PDF (comprovantes) | `@react-pdf/renderer` no server | |
| Testes | Vitest (unidade) + Playwright (E2E dos fluxos críticos) | |
| Deploy | Vercel | |

Sem Prisma, sem ORM extra: usar `@supabase/supabase-js` + `@supabase/ssr`, com tipos
gerados por `supabase gen types typescript`.

### Dois ambientes, papéis diferentes

**Supabase local (`supabase start`) — o alvo bom dos testes.** Banco descartável,
recriado do zero a cada `npm test`: migrações na ordem e depois o seed. Exige Docker.

**Projeto na nuvem — dev permanente.** Nasceu como rascunho (migrações aplicadas e
ajustadas com o schema no ar). Serve para navegar no Portal como as personas, mostrar
a alguém, **e como alvo de teste quando não há Docker na máquina** — ele é descartável
por definição, então isso é uso legítimo, não gambiarra.

- **Recriar o dev do zero é `npm run db:reset:nuvem`**, nunca `supabase db reset
  --linked` cru. O wipe remoto deixa órfãos (sequência sem coluna dona, arquivos nos
  buckets) e a 0001 morre com 42P07 no meio, deixando o banco sem schema. O script
  limpa os órfãos e só roda contra o projeto de `SUPABASE_PROJECT_REF`; o porquê está
  no cabeçalho de `scripts/db-reset-nuvem.mjs`.
- **Nunca importe dado real de funcionário em nenhum dos dois.** Nem para "testar a
  importação da F1.3", nem uma planilha reduzida. Sem quadro real, sem CPF real,
  sem espelho real.
  **Única exceção:** o livro caixa da Bica no dev, com a mão de obra anonimizada pelo
  script de importação (decisão do gestor, 2026-12-14; docs/06, "Livro caixa da
  fazenda"). Não estende a nenhum outro dado nem à produção.
- Mexer no seed muda o que os testes veem: as personas de `supabase/seed.sql` são
  fixture da suíte inteira.
- **Produção será um projeto Supabase novo, criado na F3**, com as migrações
  reaplicadas do zero, na ordem, em banco limpo. É o que o `db reset` local já faz a
  cada execução — e é por isso que ele é o alvo bom: uma migração que só sobe por
  causa do histórico de um projeto específico é pega ali, e não em produção. Migração
  aplicada nunca é editada.

### Testes

`npm test` escolhe o alvo sozinho, por uma pergunta só — existe Docker aqui?

| Docker | Alvo | `db reset` antes da suíte |
|---|---|---|
| presente | Supabase local | **sim** — migrações + seed do zero |
| ausente | projeto dev na nuvem | **não** — com aviso alto na saída |

| Comando | O que roda |
|---|---|
| `npm test` | tudo, no alvo detectado |
| `npm run test:unidade` | só o que não toca banco (nenhuma credencial necessária) |
| `npm run test:integracao` | só integração, no alvo já configurado |
| `npm run test:rls` | só `tests/rls/` (a tabela "Como testar a RLS" de docs/03), no alvo detectado |

No CI (`.github/workflows/ci.yml`) há Docker, então roda sempre contra o local
resetado — e é o único lugar que hoje prova a cadeia de migrações em banco limpo.

**Rodando contra a nuvem, ninguém reseta nada.** O que isso exige de todo teste:

- **Fixture limpa o que criou**, inclusive quando o teste falha (`afterAll`, não o fim
  do `it`). Sujeira deixada para trás faz o PRÓXIMO teste falhar por um motivo que não
  é o dele — o pior tipo de teste intermitente.
- **CPF de teste fora da faixa do seed** (que vai de `01000791998` a `01023757044`).
  Escrever sobre um CPF do seed apaga uma persona e quebra a suíte inteira. O fixture
  deve conferir no `beforeAll` que o CPF não existe e **falhar alto** se existir, em
  vez de sobrescrever.
- **Estado de persona volta ao lugar.** Dar escopo ao RH/DP para testar segregação é
  legítimo; deixar o escopo lá depois não é.
- **Teste só apaga o que ele próprio criou** — pelo id, nunca por `usuario_id`,
  `perfil_id` ou `org_id`. A limpeza roda com `service_role`, então nada no banco a
  impede; contra produção, apagaria configuração real sem aviso. Ela tem de sobreviver
  a falha na preparação: estado alheio que o teste muda é lido inteiro **antes** e
  devolvido igual, e se a leitura não aconteceu a limpeza não toca nele. Escopo de
  persona muda só por `trocarEscopo()` (`tests/rls/apoio.ts`). Foi assim que a suíte
  desfazia em silêncio o escopo do piloto (docs/06, 2026-09-30).
- **As personas internas têm o escopo do piloto** no seed (docs/02, "Quadro interno da
  3e"): Contratos, Financeiro e Suporte/Auditoria só nos contratos de cliente; SST
  também no quadro interno; Admin geral e RH/DP sem escopo. Teste que precisa de outro
  troca e devolve — não falha por encontrar escopo.

Outras regras da suíte:

- Teste de integração fala com o Postgres de verdade porque **permissão e RLS são
  dado**: contra um dublê, o teste provaria o dublê. Ele falha alto quando não há
  banco — nunca é pulado em silêncio. Teste de RLS que não roda é pior que teste
  ausente, porque passa a impressão de cobertura.
- Arquivo de integração termina em `.integracao.test.ts` e roda **em série**: o banco é
  um só, e fixture que mexe em estado de persona atropela o arquivo vizinho.
- `service_role` só no setup dos fixtures. Dentro do caso de teste, client autenticado
  como a persona — senão não é a RLS que está sendo testada.
- **"0 linhas" só prova algo se a linha existe.** Todo caso de "não enxerga" tem um
  contraponto — outra persona, ou outra categoria, que enxerga o mesmo fixture. Sem
  ele, uma tabela vazia passa por segregação.
- **Um login por persona por arquivo.** O Auth limita sign-in a 30 por 5 minutos por
  IP, e a suíte inteira divide esse limite; `tests/rls/apoio.ts` guarda a sessão.
- **Senha de persona só por `senhaDe(email)`** (`tests/senhas.ts`). No local é a do
  seed; no dev da nuvem cada conta tem a sua (higiene de 2026-12-13), num arquivo fora
  do git apontado por `PORTAL3E_SENHAS`. Senha escrita no teste funciona no CI e quebra
  contra a nuvem — e login que falha calado faz o teste rodar como anônimo.

---

## Invariantes — nunca quebrar

1. **RLS ligado em toda tabela.** Nenhuma tabela nova sem policy. Nenhuma consulta que
   dependa de o app "lembrar" de filtrar por empresa.
   **Policy de escrita nunca usa `for all`.** No Postgres o `USING` de um `for all`
   vale também para SELECT, e policies permissivas se somam por OR — então uma policy
   de escrita escrita assim vira uma segunda porta de leitura, larga, que ignora todo
   o cuidado de escopo e de categoria da policy `_leitura`. Se precisar dos três
   comandos, são três policies: `for insert`, `for update`, `for delete`.
   Foi assim que `documentos:editar` liberava documento `medico` de qualquer pessoa
   até a migração 0008.
2. **`service_role` nunca chega ao browser.** Só existe em Server Actions/route handlers
   e em jobs. Se precisar dela, explique no PR por quê.
3. **Bucket privado sempre.** Arquivo só sai por URL assinada de TTL curto, gerada por
   rota de servidor que (a) checa permissão e (b) grava o download em `auditoria`.
4. **Dado sensível é bloqueado por padrão.** Documento das categorias `medico`,
   `bancario`, `folha` e `pessoal` nunca aparece para usuário do tipo `contratante`,
   independentemente do perfil.
5. **Nada de batida de ponto.** O Portal não registra, não ajusta e não apura jornada
   diária. Ele recebe o espelho mensal já fechado. Se uma tarefa parecer pedir isso,
   pare e pergunte.
6. **Toda ação relevante gera log** em `auditoria`: leitura de dado sensível, download,
   publicação, mudança de permissão, ciência, mudança de status de solicitação.
7. **Ciência é imutável.** Registro de confirmação/divergência nunca é editado nem
   apagado. Documento novo = versão nova = ciência nova; o histórico anterior fica.
8. **Nada de soft delete inventado.** Use `status` explícito nas entidades que preveem
   ciclo de vida (`ativo`, `inativo`, `arquivado`), documentado no modelo de dados.
9. **Autorização mora na página, nunca no layout nem no proxy.**
   Toda `page.tsx` das áreas logadas é `export default paginaProtegida({ tipo, modulo,
   acao }, …)`: tipo e permissão de módulo checados antes de a página rodar. No Next 16
   o layout **não segura a página** — os segmentos renderizam em paralelo e entram no
   RSC payload mesmo quando o layout lança ou troca `children` (documentação do Next;
   medido aqui: o 500 do layout de `/admin/auditoria` levava o RSC inteiro da página).
   Layout só protege o que ele mesmo desenha.
   Falta de permissão é tela `SemPermissao`, dizendo o que falta e a quem pedir —
   **nunca 500**. 500 é defeito, não autorização.
   Todo route handler valida sozinho — o proxy nunca é a única barreira, nem para rota
   de API.
   Server Action que não seja pré-sessão começa com `exigirUsuario()`.
10. **RLS filtra linha, não coluna.** Policy que libera a linha libera todas as colunas
    dela — o PostgREST devolve o que se pedir, a tela mostrando ou não.
    **Toda superfície nova exposta ao contratante ou à empresa devolve campos por
    função de banco com lista explícita, nunca por select em tabela. Policy decide
    quais linhas; a função decide quais colunas. Se uma rota do contratante ou da
    empresa lê tabela direto, é bug, mesmo que a tela não mostre o campo.** Modelo:
    `quadro_do_contratante()` e `pendencias_de_ciencia_do_contratante()` (0023),
    `quadro_da_empresa()` e `pedidos_da_empresa()` (0033), com teste campo a campo e
    contraponto interno lendo o mesmo registro. Histórico em docs/03, "Contratante:
    leitura desenhada, não herdada".

---

## Convenções de código

- **Idioma:** banco, rotas e UI em **português** (`pessoas`, `solicitacoes`,
  `/documentos`). Código em inglês (`function getDocuments`). Sem mistura dentro do
  mesmo identificador.
- **Banco:** `snake_case`, plural nas tabelas, `id uuid default gen_random_uuid()`,
  `criado_em`/`atualizado_em timestamptz`, FK sempre com nome explícito.
- **Arquivos:** `kebab-case.tsx`. Componentes em PascalCase.
- **Estrutura:**
  ```
  src/app/(auth)/…            login, primeiro acesso, troca de senha
  src/app/(funcionario)/…     área do funcionário — mobile first
  src/app/(contratante)/…     área do cliente
  src/app/(empresa)/…         área da empresa que opera o contrato (Marcon, 3e em Santo Ângelo)
  src/app/(admin)/…           área da equipe interna
  src/components/ui/…         shadcn
  src/components/…            componentes de domínio
  src/lib/supabase/…          clientes server/browser/admin
  src/lib/auth/…              sessão, perfis, guards
  src/lib/audit.ts            helper único de log
  src/features/<modulo>/      queries, actions, schemas por módulo
  ```
- **Toda mutação passa por Server Action** com: validação Zod → checagem de permissão
  → operação → log de auditoria → `revalidatePath`.
- **Onde cada guarda entra** (invariante 9, detalhado em `docs/03`):

  | Camada | Arquivo | Chamada |
  |---|---|---|
  | Área (o que o layout desenha) | `src/app/(admin)/layout.tsx` e irmãos | `exigirTipo("interno")` |
  | Página | toda `page.tsx` de `(admin)`, `(contratante)`, `(funcionario)` | `paginaProtegida({ tipo: "interno", modulo: "pessoas", acao: "ver" }, …)` |
  | Server Action | `src/features/<modulo>/actions.ts` | `exigirUsuario()` e depois `exigirPermissao(...)` para a ação específica |
  | Route handler | `src/app/api/**/route.ts` | valida sozinho, sempre |

  A raiz de cada área usa `paginaProtegida({ tipo })`, sem módulo, de propósito: ela é
  fronteira de **área**, e não existe permissão única que sirva para os nove módulos.
  Exigir `administracao:ver` na raiz de `/admin` trancaria RH/DP e Contratos fora do
  próprio painel — a matriz de `docs/02` dá esse módulo só a Admin geral e
  Suporte/Auditoria.

  **Página nova nasce com `paginaProtegida`**, cada uma declarando a ação que a tela
  exige (`ver` na listagem e no detalhe, `criar` numa tela que só serve para criar).
  Não há herança de layout. `src/app/paginas-protegidas.test.ts` quebra a suíte se
  alguma `page.tsx` das áreas não usar o wrapper com o tipo certo, ou se algum layout
  chamar `exigirPermissao` — que lança, vira 500, e no layout nem segura a página.
  A ação mais forte (`criar`, `editar`, `excluir`, `exportar`) é checada de novo na
  Server Action que a executa.
- **Erro no formato `{ ok: false, erro: string }`.** Mensagem em português, voltada ao
  usuário, dizendo o que fazer. Nunca vazar erro cru do Postgres para a tela.

---

## Como trabalhar comigo

O Arthur é o líder do projeto. Você executa uma tarefa por vez.

- **Uma tarefa = um commit.** Mensagem no padrão `feat(documentos): publicação com versão`.
- **Antes de codar tarefa nova:** releia o critério de aceite dela em
  `docs/05-roadmap-prompts.md` e diga em 3 linhas o que vai fazer. Só então codifique.
- **Depois de codar:** rode `npm run build`, `npm run lint` e os testes. Se quebrou,
  conserte antes de entregar. Relate o que foi feito e o que ficou pendente.
  `npm test` sobe o Supabase local, recria o banco do zero e roda tudo — ver a seção
  "Testes" acima. Sem Docker na máquina, `npm run test:unidade` cobre o que não
  depende de banco, e o que faltou tem de ser dito no relato.
- **Migração de banco nunca é editada depois de aplicada.** Corrija com migração nova
  e numeração sequencial: `0007_ajusta_perfis.sql`.
- **Se a tarefa exigir uma decisão de negócio que não está nos docs**, pare e pergunte.
  Não invente regra de permissão, prazo, categoria de documento ou fluxo de aprovação.
  Registre a dúvida em `docs/06-decisoes-pendentes.md`.
- **Se você mudar uma regra que está nos docs, atualize o doc no mesmo commit.**

---

## Módulos (nomes canônicos usados em permissões)

`pessoas` · `contratos` · `documentos` · `jornada` · `solicitacoes` · `comunicacao` ·
`sst` · `relatorios` · `administracao`

Ações: `ver` · `criar` · `editar` · `excluir` · `exportar`

---

## Glossário

- **Contratante** — empresa cliente que contrata a mão de obra terceirizada.
- **Contrato** — instrumento comercial entre a prestadora e a contratante.
- **Unidade** — local físico de alocação (uma contratante pode ter várias).
- **Alocação** — vínculo de uma pessoa a um contrato + unidade, com função e vigência.
- **Espelho** — relatório mensal de ponto, já fechado e conferido, publicado no Portal.
- **Ciência** — confirmação (ou divergência) registrada pelo funcionário sobre um
  documento, com protocolo, data, hora, IP e versão.
- **PontoTel** — sistema externo de ponto. Fonte oficial da jornada. Fora do Portal.
