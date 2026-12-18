# 03 — Modelo de dados e segurança

A migração está em `supabase/migrations/0001_init.sql`. Este documento explica **por
que** cada decisão foi tomada. Se você for mudar o schema, leia isto antes.

> **Ambiente.** Com Docker, os testes rodam contra o **Supabase local**, recriado do zero
> a cada `npm test`: migrações na ordem e depois o seed. Sem Docker, rodam contra o
> **projeto dev na nuvem**, sem reset — e por isso todo fixture limpa o que criou.
> **Nenhum dado real de funcionário entra em nenhum dos dois, em nenhuma fase.**
> Produção é um projeto novo, criado na F3, com as migrações reaplicadas do zero em
> banco limpo — o mesmo que o `db reset` local já faz toda execução, que é o que
> impede uma correção de existir só no histórico de um projeto. Ver "Testes" no
> CLAUDE.md.

---

## Mapa das entidades

```
organizacoes (tenant = a prestadora, ex.: 3e)
 ├── contratantes (clientes)
 │    ├── contratos ──┬── contrato_unidades ──┬── unidades
 │    └── unidades ───┘                       │
 ├── pessoas ─── alocacoes (pessoa × contrato × unidade × função × vigência)
 ├── usuarios (1:1 com auth.users)
 │    ├── usuario_perfis  → perfis → perfil_permissoes (modulo × acao)
 │    └── usuario_escopos (contrato e/ou unidade)
 ├── documento_tipos → documentos ─┬── documento_destinatarios (coletivo)
 │                                 └── ciencias (imutável)
 ├── solicitacoes ─┬── solicitacao_eventos
 │                 └── anexos
 └── auditoria · notificacoes · codigos_verificacao
```

### Decisões que valem explicar

**1. `organizacoes` existe desde o dia 1.** O produto vai ser vendido para outras
prestadoras. Adicionar tenant depois é reescrever RLS, migração e queries. Toda tabela
de negócio carrega `org_id` — inclusive as que poderiam derivá-lo por join, porque
isso deixa a policy simples e o índice eficiente.

**2. Espelho de ponto é um `documento`, não uma tabela própria.** Ele precisa das
mesmas coisas: versão, hash, publicação, prazo, ciência, histórico e auditoria.
Criar uma segunda entidade duplicaria toda essa máquina. O que distingue é
`documento_tipos.chave = 'espelho_ponto'` e o campo `competencia`.

O mesmo vale para comunicado, norma, ASO, holerite e termo de rescisão. **Uma
entidade `documentos` para tudo que a pessoa recebe, lê e dá ciência.** Isso é o que
mantém a plataforma simples.

**3. `alocacoes` separada de `pessoas`.** Uma pessoa pode trocar de unidade, de
contrato ou de função e o histórico precisa sobreviver. O contratante enxerga a
pessoa **através** da alocação — sem alocação ativa no escopo dele, a pessoa não
existe. E **nunca pela tabela `pessoas`**: RLS corta linha, não coluna, e a linha tem
CPF, nascimento, telefone, e-mail e endereço. O contratante lê pessoa só por
`quadro_do_contratante()` (0023), que devolve a lista de campos de docs/02 com o CPF
já cortado nos 3 últimos dígitos.

**4. Permissão é dado, não código.** `perfil_permissoes` é uma tabela. Mudar o que o
fiscal pode fazer é um `insert`, não um deploy. É isso que permite vender para uma
empresa com organograma diferente.

**5. `usuario_escopos` vazio + tipo interno = alcance total.** Evita ter que cadastrar
todos os contratos para o administrador geral. Para contratante, escopo vazio significa
**não enxerga nada** — falha fechada, que é o comportamento seguro.

**6. `ciencias` é imutável.** Não existe policy de `update` nem de `delete`. O valor
jurídico do registro vem exatamente disso. Documento retificado gera nova linha em
`documentos` (`versao + 1`, `substitui_id` apontando para a anterior) e uma nova
ciência. A antiga fica.

**7. Protocolo é sequência legível** (`2026-000123`), não UUID. As pessoas vão ler esse
número em voz alta no telefone.

---

## Login por CPF

O Supabase Auth trabalha com e-mail. A solução é um e-mail sintético:

```
funcionário:  <cpf-somente-dígitos>@func.<slug-da-org>.portal3e
interno/cliente: e-mail real da pessoa
```

Fluxo no formulário de login (um campo só, rotulado "CPF ou e-mail"):

```ts
const entrada = normalizar(input);              // trim + lowercase
const somenteDigitos = entrada.replace(/\D/g, "");
const email = somenteDigitos.length === 11
  ? `${somenteDigitos}@func.${orgSlug}.portal3e`
  : entrada;
await supabase.auth.signInWithPassword({ email, password });
```

Regras do primeiro acesso:
- Senha inicial provisória gerada no cadastro e entregue pelo canal definido com o RH.
- `usuarios.precisa_trocar_senha = true` força a troca antes de qualquer outra tela.
- Mínimo 8 caracteres. Sem exigência de símbolo — a barreira de digitação no celular é
  real e piora a segurança na prática (gente anota a senha em papel).
- Recuperação: código de uso único no telefone ou e-mail cadastrado. Nunca por
  pergunta secreta.

O domínio `.portal3e` é interno e não resolve na internet — nenhum e-mail é enviado
para ele. Confirmação de e-mail deve ficar desligada para esses usuários.

**De onde sai o `<slug-da-org>` na tela de login.** Ali ainda não existe sessão, então
não dá para descobrir a organização pelo banco. Enquanto o produto roda em um domínio
por prestadora, a instalação declara o próprio slug na variável de ambiente `ORG_SLUG`
(só server — nunca `NEXT_PUBLIC_`). Quando entrar a segunda organização no mesmo
domínio (F6.3), `src/lib/auth/organizacao.ts` passa a resolver o slug pelo host da
requisição e nada mais muda.

### Barreiras de acesso

Três camadas de autorização, da mais externa à decisiva. **O proxy não é uma delas — e
o layout também não.**

1. **Página — `paginaProtegida` em toda `page.tsx`** das áreas logadas
   (`src/lib/auth/pagina-protegida.tsx`). Refaz `exigirTipo()` (tipo errado → redirect
   para a própria área) e, se a página declara módulo, confere
   `temPermissao(modulo, acao)` em `usuario_perfis × perfil_permissoes` no banco, nunca
   numa constante. Sem permissão, renderiza `SemPermissao` — a tela diz qual permissão
   falta (`modulo:acao`) e a quem pedir. **Falta de permissão nunca é 500.** A página só
   é chamada depois da checagem, então nenhuma consulta dela começa antes.
   *Por que não no layout:* no Next 16 o layout não controla se o resto da rota
   renderiza. Os segmentos são renderizados pelo router em paralelo, e um layout que
   lança ou troca `children` não impede a página de rodar nem de entrar no RSC payload
   (guia de autenticação do Next, "Layouts"). Medido na F2.2: com `exigirPermissao` no
   layout de `/admin/auditoria`, o RH/DP recebia 500 com o RSC completo da página
   dentro, resultado das consultas incluído — só não vazou dado porque a RLS cortou.
   O `exigirTipo` do layout da área continua, mas protege só o que o layout desenha
   (cabeçalho e navegação). `src/app/paginas-protegidas.test.ts` quebra a suíte se
   uma página das áreas não usar o wrapper ou se um layout chamar `exigirPermissao`.
2. **Server Action e route handler — por conta própria.** Server Action que não seja
   pré-sessão começa por `exigirUsuario()` e checa a ação específica com
   `exigirPermissao(modulo, acao)`, que lança e vira `{ ok: false, erro }`. Route
   handler valida sozinho e responde 401/403 — nunca por herança de camada externa.
3. **RLS.** A que vale. Um bug nas duas primeiras não pode virar vazamento.

**Subconsulta em policy roda sob a RLS da tabela consultada.** Duas consequências, as
duas já custaram migração: se a tabela consultada tem policy que volta para a primeira,
o SELECT morre em recursão infinita (`documentos` × `documento_destinatarios`, corrigido
na 0010); e se ela apenas filtra, a policy confunde "não existe" com "não enxergo" —
foi assim que "pessoa sem alocação" quase virou "pessoa cuja alocação eu não vejo"
(0007/0009). Nos dois casos a saída é a mesma: a pergunta que cruza tabela vira função
`SECURITY DEFINER` em `app`, com `search_path` travado.

**Policy de escrita nunca usa `for all`** (aprendido na marra, migração 0008). O
`USING` de um `for all` vale para todos os comandos, SELECT inclusive, e policies
permissivas se combinam por OR. Uma `*_escrita` em `for all` portanto **concede
leitura** a quem tem a permissão de editar, e a `*_leitura` — com escopo, categoria e
tudo o mais — nunca chega a ser avaliada, porque o OR já foi satisfeito. Medido no
seed: interno com escopo em um contrato e `pessoas:editar` enxergava as 30 pessoas da
organização em vez de 14; com `documentos:editar`, enxergaria documento `medico` e
`bancario` de qualquer um, furando a invariante 4. Três comandos, três policies.

**Onde entra o `src/proxy.ts`.** No Next 16 o antigo `middleware.ts` virou `proxy.ts`,
com o export `proxy`. Ele renova a sessão do Supabase, barra quem não tem sessão fora
de `/login` e `/recuperar-senha`, prende em `/primeiro-acesso` quem tem
`precisa_trocar_senha = true` e manda cada tipo para a própria área. O mapa de rotas
fica em `src/lib/auth/rotas.ts`, módulo puro que o proxy e as telas compartilham.

Isso é **conveniência de roteamento, não autorização**. A própria documentação do Next
descreve Proxy como interceptação de requisição, que pode inclusive rodar na CDN, fora
do runtime da aplicação — e já houve CVE de bypass de middleware no Next. O teste é
simples: **apagar `proxy.ts` inteiro não abre buraco nenhum**, só piora a navegação.
Apagar um `paginaProtegida` abre. Se algum dia a única coisa entre um usuário e um dado for
o proxy, isso é o bug, não a economia.

---

## Storage

Dois buckets, ambos **privados**:

| Bucket | Conteúdo | Caminho |
|---|---|---|
| `documentos` | Documentos publicados e espelhos | `{org_id}/{ano}/{tipo}/{documento_id}.pdf` |
| `anexos` | Anexos de solicitação e fotos | `{org_id}/solicitacoes/{solicitacao_id}/{uuid}` |

**Regra única de acesso:** nenhum cliente fala com o Storage. Todo download passa por
`GET /api/documentos/[id]/download`, que:

1. valida a sessão;
2. consulta o documento **com o client do usuário** (a RLS decide, não o código);
3. se o tipo exigir 2FA, verifica se a sessão tem verificação válida nos últimos 15 min;
4. gera URL assinada com TTL de 60 segundos;
5. grava `auditoria` (`acao = 'download'`) com IP, user-agent e id do documento;
6. redireciona.

Isso é o que transforma "quem baixou o quê" em fato registrado em vez de suposição.

O bucket `documentos` é criado pela migração 0015, privado, só `application/pdf`, até
8 MB, **sem nenhuma policy em `storage.objects`**: nem quem lê a linha do documento
baixa direto do Storage. O upload da F3.1 é feito pela Server Action com `service_role`,
e só depois de o client do usuário ter criado a linha — a RLS decide antes do arquivo
existir.

**Implementado na F3.2** em `src/app/api/documentos/[id]/download/route.ts`. Sem
`?baixar=1` o PDF abre inline (a tela de ciência embute assim) e o evento é `ver`; com
ele, a URL assinada força download com o título como nome, e o evento é `download`.
Documento que a RLS não mostra é 404 — igual a inexistente. Só `publicado` e
`arquivado` saem por aqui. O passo 3 devolve 428 para todo tipo com `exige_2fa` até a
F3.3 marcar sessões como verificadas. Os passos 4–6 moram em
`src/features/documentos/entrega.ts`, usados também pela prévia. Coberto por
`src/features/documentos/download.integracao.test.ts` (hash do arquivo entregue,
auditoria com IP, 404 com contraponto, 428, 401).

A **prévia do rascunho** (`GET /api/documentos/[id]/previa`, F3.1) segue os mesmos seis
passos, restrita a rascunho e a `documentos:editar`, com `acao = 'ver'` e
`detalhes.previa = true`. Tipo com `exige_2fa` devolve 428 até a F3.3.

## Ciclo de vida do documento

Garantido por trigger (0015), não pela tela — vale para `authenticated`; `service_role`
e `postgres` (seed, fixture, retenção) ficam de fora:

- **Insert só cria `rascunho`.** `publicado_em`/`publicado_por` são apagados no insert
  e carimbados pelo banco na publicação (`now()`, `auth.uid()`).
- **Publicado só vai para `arquivado`**, sem nenhuma outra coluna mudar junto.
  Arquivado não muda mais. Só rascunho é apagado. Erro com `SQLSTATE 55000` e texto
  pronto para a tela.
- **Coletivo sem público não publica.** Público (`documento_destinatarios`) só muda
  enquanto o documento é rascunho.
- **Prazo:** vazio na publicação = hoje (Brasília) + `prazo_ciencia_dias` do tipo; nunca
  antes de hoje; tipo sem ciência fica sem prazo.
- **Retificação** = insert com `substitui_id` apontando para um **publicado** do mesmo
  tipo, escopo e pessoa; `versao` calculada pelo banco. Índice único em `substitui_id`:
  uma versão por documento substituído. Publicar a nova **arquiva a anterior na mesma
  transação** — as ciências dela ficam, e o titular (ou, no coletivo, quem respondeu)
  continua lendo a versão arquivada (0016).
- **Notificação:** publicar insere uma linha em `notificacoes` (canal `portal`) para
  cada usuário ativo que o documento alcança (`app.pessoas_alcancadas`), na mesma
  transação. E-mail é da F4.3.

Para a tela: `public.categorias_permitidas()` (as categorias que o usuário pode usar,
perguntando a `app.categoria_permitida`) e `public.resumo_do_documento(id)` (alcançados,
confirmações e divergências; zero linhas se a RLS não deixa ler o documento).

---

## Auditoria

Um helper só, `src/lib/audit.ts`:

```ts
await registrarAuditoria({
  acao: "download",
  entidade: "documentos",
  entidadeId: documento.id,
  detalhes: { competencia: documento.competencia, versao: documento.versao },
});
```

Ele já resolve `org_id`, `usuario_id`, `ip` e `user_agent` a partir do request. Escreve
com `service_role` porque a tabela não aceita insert do usuário — o log não pode
depender da boa vontade de quem está sendo auditado.

**Eventos obrigatórios:** login, falha de login, login bloqueado, download, visualização
de documento sensível, publicação, mudança de permissão, mudança de escopo, ciência,
mudança de status de solicitação, exportação de relatório (inclusive da própria
trilha), criação/desativação de usuário.

**A trilha (`/admin/auditoria`, F2.2)** é lida com o client do usuário: quem enxerga é
`auditoria_leitura` (própria organização + `administracao:ver`). Filtros por período
(dia civil de Brasília), usuário, ação e entidade moram na URL, e o CSV lê os mesmos
parâmetros — exportação e tela não discordam sobre o recorte. Exportar pede
`administracao:exportar` no route handler, e o evento `exportar` é gravado **antes** de o
arquivo sair; se o registro falha, o arquivo não sai.

### Bloqueio de login por tentativas

A regra lê a própria `auditoria` — não há contador em tabela separada, que divergiria do
log no primeiro insert que falhasse.

- **5 `falha_login` em 15 minutos bloqueiam** o identificador (CPF ou e-mail). Janela
  deslizante: o bloqueio acaba quando a mais antiga dessas cinco sai da janela.
- Durante o bloqueio **a senha não é testada** e a tentativa não conta como falha; grava
  `login_bloqueado`. Contar faria o bloqueio de quem insiste — o dono da conta, quase
  sempre — nunca terminar.
- `login` e `senha_redefinida` zeram a contagem.
- **Falha do próprio Auth não é tentativa** (2026-10-28): limite de taxa (429), servidor
  fora (5xx) e rede (status 0) não testaram a senha. Gravam `falha_login` com `motivo =
  'servico_indisponivel'` e **sem** `chave_login`, então não contam para o bloqueio, e a
  tela diz que a senha não foi recusada, sem citar cadastro. Antes disso, um soluço do
  Auth aparecia como "senha incorreta" e somava para bloquear quem digitou certo. Regra
  em `falhaDoServico` (`src/lib/auth/bloqueio.ts`); erro sem status continua contando.
- A chave é `detalhes.chave_login`, **HMAC** do e-mail de login com segredo derivado da
  `service_role` — nunca o CPF em claro, e não sha256 simples, que se desfaz por força
  bruta nos 10⁹ CPFs possíveis. Existe também para identificador sem cadastro: CPF
  inventado bloqueia igual, senão a sexta tentativa revelaria quem existe. Pelo mesmo
  motivo a falha de quem não tem cadastro grava o `org_id` da instalação — sem ele o
  evento some da trilha.
- **Falha aberta, e só aqui:** se a leitura da auditoria der erro, o login segue para o
  Supabase Auth (que tem limite por IP) em vez de trancar a organização inteira. O erro
  vai alto para o console.

Índice parcial `auditoria_tentativas_login_idx` (0011) cobre a leitura, que roda em todo
login. Números e ausência de desbloqueio manual decididos em 2026-09-15 (docs/02,
"Bloqueio de login por tentativas"). A tela de login mostra o horário em que libera e
a contagem regressiva (`src/app/(auth)/login/aviso-bloqueio.tsx`).

---

## Contratante: leitura desenhada, não herdada

Três falhas da mesma família, achadas por teste em três fases diferentes. Não é azar: é
o que acontece quando a leitura do contratante é **herdada** da regra do interno (ou da
tabela vizinha) em vez de desenhada para ele.

| Migração | O que o contratante lia | De onde veio a herança |
|---|---|---|
| **0012** | comunicado coletivo de **qualquer** contrato da organização (e, sem escopo nenhum, todo coletivo) | o ramo "terceiros" de `documentos_leitura` tratava contratante como interno: coletivo não é segregado para quem é da casa, e o contratante entrou junto |
| **0021** | pedido de férias e o **atestado** do afastamento de funcionária do contrato dele | `solicitacoes_leitura` liberava pela **pessoa** no escopo — certo para o RH, errado para o cliente |
| **0023** | **CPF completo, nascimento, telefone, e-mail e endereço** de todo alocado, e quem já tinha saído | `pessoas_leitura` liberava a **linha** ao contratante como ao interno; RLS não corta coluna |

A 0023 é a mais instrutiva: a policy estava "certa" — escopo por contrato, só gente
alocada — e mesmo assim vazava, porque o recorte que importa ali é de **coluna**, e
policy não faz isso. Daí o invariante 10 do CLAUDE.md:

> Toda superfície nova exposta ao contratante devolve campos por função de banco com
> lista explícita, nunca por select em tabela. Policy decide quais linhas; a função
> decide quais colunas. Se uma rota do contratante lê tabela direto, é bug, mesmo que a
> tela não mostre o campo.

**Como aplicar:** para entidade nova que o contratante vê, (1) a policy de leitura não
tem ramo de contratante, ou tem um ramo desenhado para ele, nunca o do interno com
`or app.tipo() = 'contratante'`; (2) os campos saem de função `SECURITY DEFINER` que
confere `app.tipo() = 'contratante'`, permissão e escopo, e lista as colunas; (3) o
teste pede cada campo restrito como o contratante (0 linhas) e como um interno no mesmo
registro (o valor), e varre toda resposta da área atrás dos valores restritos
(`src/features/contratante/contratante.integracao.test.ts`). O mesmo raciocínio vale
para entidade escrita pelos três públicos (docs/06, "Riscos").

**Onde ainda há leitura direta de tabela pelo contratante**, hoje: `solicitacoes`
(ocorrência e substituição do contrato, 0021) com `solicitacao_eventos` e `anexos`,
`documentos` e `documento_destinatarios` (categorias abertas do escopo, mais o espelho
que o funcionário confirmou — 0027), `alocacoes`
(vigentes, 0023) e a estrutura comercial (`contratantes`, `contratos`, `unidades`).
Conferido coluna a coluna em 2026-09-30: nenhuma é campo restrito de docs/02
(`unidades.endereco` é o endereço da unidade, não o residencial). O que sobra de risco é
**texto livre** — `titulo`, `descricao`, `conteudo` — escrito por quem abre ou comenta, e
que o contratante do contrato lê por desenho. Qualquer coluna nova nessas tabelas passa
pela pergunta do invariante 10 antes da migração.

No espelho confirmado (0027), a linha de `documentos` inteira fica legível, como nas
categorias abertas. `versao` e `substitui_id` mostram que houve retificação (não o
motivo: a v1 e a ciência dela seguem invisíveis), e `descricao` é texto livre de quem
publica. **A tela do contratante que listar espelho ainda não existe**: quando vier,
sai de função com lista de colunas, não de select em `documentos`.

## Como testar a RLS (obrigatório antes de cada release)

Um teste de integração que roda com o client de cada persona, não com `service_role`:

| Cenário | Resultado esperado |
|---|---|
| Funcionário A consulta `pessoas` | 1 linha (ele mesmo) |
| Funcionário A busca documento do funcionário B por id | 0 linhas |
| Fiscal do contrato 1 consulta a tabela `pessoas` | 0 linhas — o quadro dele sai de `quadro_do_contratante()`, só com as alocadas **vigentes** no contrato 1 (0023) |
| Fiscal pede `cpf`, `data_nascimento`, `telefone`, `email_pessoal` ou `endereco` de pessoa do escopo | 0 linhas, campo a campo — contraponto: o RH lê o mesmo registro (0023) |
| Fiscal lê `ciencias` de pessoa do escopo | 0 linhas (IP, user agent e justificativa); a pendência sai agregada de `pendencias_de_ciencia_do_contratante()` — contraponto: o RH lê a mesma ciência (0023) |
| Fiscal lê alocação encerrada, ou com `data_fim` passada, no escopo | 0 linhas — e 0 linhas nos documentos dessa pessoa (0023) |
| Perfil de contratante recebe `administracao:ver` por engano | `auditoria`, `usuarios`, `usuario_perfis`, `usuario_escopos` seguem fechados (0023) |
| Fiscal tenta ler documento categoria `medico` | 0 linhas |
| Fiscal lê espelho de pessoa do escopo: sem ciência / com divergência / com confirmação | 0 / 0 / 1 linha — contraponto: a titular e o RH leem os três; ASO confirmado segue 0; retificação só aparece depois de confirmada, e a v1 divergida nunca (0027) |
| Fiscal tenta ler `auditoria` | 0 linhas |
| Usuário da organização X consulta contratos | nenhum da organização Y |
| Funcionário tenta `update` em `ciencias` | erro de permissão |
| Funcionário tenta `insert` em `ciencias`, ou chamar `registrar_ciencia`, com o próprio token | 42501 — contraponto: a Server Action grava, com IP/user-agent do request (0018) |
| Contratante do 042 lê o pedido de férias (ou baixa o atestado) de funcionária do 042 | 0 linhas / 404 — contraponto: o RH lê e baixa (0021) |
| Funcionário grava evento na linha do tempo (status falso, nota interna, comentário direto) | 42501 (0020) |
| Qualquer um edita ou apaga evento da linha do tempo — inclusive o RH | 42501 (0020) |
| Contratante abre ocorrência em contrato fora do escopo | recusado, nada gravado (0020) |
| Contratante sem escopo cadastrado | 0 linhas em tudo |
| RH sem escopo (interno) | todos os contratos da própria org |
| Interno **com** escopo consulta `pessoas` | só as do escopo — mesmo tendo `pessoas:editar` |
| Interno com `pessoas:editar` vê pessoa sem nenhuma alocação | 1 linha (ela) |
| Contratante vê pessoa sem nenhuma alocação | 0 linhas |
| Interno com `documentos:editar` e sem a categoria em `perfil_categorias` | 0 linhas para `medico`, `bancario`, `folha` — publicado **e** rascunho |
| Quem tem `documentos:editar` lê o rascunho que criou | 1 linha |
| Quem tem só `documentos:ver` lê rascunho | 0 linhas |
| Funcionário lê coletivo direcionado ao contrato dele | 1 linha |
| Contratante lê coletivo dirigido a contrato fora do escopo dele | 0 linhas — e 0 linhas no público-alvo (`documento_destinatarios`) |
| Qualquer usuário tenta `update`/`delete` em `auditoria` | erro de permissão — inclusive Admin geral |
| Interno com escopo no 042 e `contratos:editar` cria contratante, unidade e contrato | cria e lê de volta; lê o contrato 077; continua com 0 pessoas do 077 |
| Interno com escopo no 042 só com `contratos:ver` | só o contrato 042 |
| Interno com `documentos:editar` e sem a categoria cria documento dela (insert sem `RETURNING`) | `42501` — e o contraponto com a categoria cria (0015) |
| Qualquer interno insere documento já `publicado` | `42501` |
| Quem publicou tenta mudar título, voltar a rascunho ou apagar um publicado | `55000` no update; 0 linhas no delete |
| Quem lê o documento baixa o arquivo direto do bucket `documentos` | erro — só a rota do servidor entrega |
| Funcionária confirma a v1, a retificação publicada arquiva a v1 | ela ainda lê a v1 e a ciência dela (versão e hash da v1); terceiro sem `editar` não vê a v1 (0016) |
| Funcionária lê coletivo arquivado que **não** respondeu | 0 linhas — só a v2 |
| Suporte/Auditoria (sem `medico`) lê a ciência de divergência de um ASO | 0 linhas — contraponto: RH/DP lê a mesma ciência (0016) |
| Suporte/Auditoria ou contratante chama `estado_para_importacao()` / `importar_lancamentos()` | `42501` — contraponto: o Admin geral (`importacao:criar`) no mesmo contrato (0052) |
| Suporte/Auditoria lê `mapeamentos_de_importacao` | 0 linhas — contraponto: o Admin geral lê a mesma linha (0052) |
| Suporte/Auditoria chama `lancar_manual()` / `criar_rubrica()` / `cancelar_previsto()` | `42501` — contraponto: o Admin geral faz o mesmo no contrato (0053) |
| Suporte/Auditoria chama `editar_lancamento()` / `excluir_lancamento()` / `transferir_entre_contas()` / `editar_previsto()` / `desfazer_pagamento()` / `editar_rubrica()` | `42501` — contraponto: o Admin geral faz o mesmo (0054) |
| Admin geral faz `update` direto no `valor` de um lançamento | `22023` — contraponto: `editar_lancamento()` muda (0054) |
| Contratante lê `lancamentos_excluidos` / chama `buscar_lancamentos()` | 0 linhas — contraponto: o Admin geral lê os mesmos (0054, 0056) |
| Contratante chama `previstos_do_contrato()` | 0 linhas — contraponto: o Admin geral lê os mesmos previstos (0053) |

Implementados em `tests/rls/` (`npm run test:rls`), um arquivo por tema; as da 0023 em
`src/features/contratante/contratante.integracao.test.ts`, que também varre toda resposta
da área do contratante atrás dos valores restritos; as linhas da
0015 e da 0016 estão em `src/features/documentos/publicacao.integracao.test.ts`, que passa pelas
Server Actions reais. Cada "0 linhas"
tem um contraponto que enxerga o mesmo fixture — senão tabela vazia passaria por
segregação. As linhas de coletivo e de `auditoria` nasceram de defeitos que esses testes acharam, todos
corrigidos na 0012: o contratante lia coletivo de qualquer contrato (desde a 0001), o
público-alvo era legível pela organização inteira (regressão da 0010), e ciência e
auditoria recusavam escrita em silêncio — "0 linhas afetadas", sem erro — em vez de
`42501`.

**Catálogo não entra em "0 linhas em tudo".** `perfis`, `perfil_permissoes`,
`perfil_categorias`, `documento_tipos` e a própria `organizacoes` são legíveis a todo
usuário da organização: descrevem regras, não pessoas.

Sem esses testes passando, a fase não é considerada entregue.

---

## Espelhos em lote (F4.1)

`/admin/jornada/publicar` (`jornada:criar`). Três passos, e o do meio não se pula:
**analisar** manda ao servidor só os nomes dos arquivos, que casa cada um com as pessoas
que a RLS mostra ao usuário pela regra de `regras_espelho` (0019: regex com a chave no
1º grupo + campo `cpf`/`matricula`) e devolve casados, **não casados com motivo**
(sem chave, sem pessoa no alcance, repetido no lote, já publicado na competência) e
pessoas esperadas sem arquivo — só id e nome vão à tela, nunca CPF. A tela **sempre**
mostra a lista de não casados antes do botão de publicar. **Publicar** envia os PDFs em
lotes de até ~6 MB (a Server Action tem teto de 8 MB; o ZIP é aberto no navegador) e cada
lote **refaz o casamento no servidor** com o estado de agora — é isso que impede espelho
duplicado entre lotes. Cada espelho segue o caminho da F3.1 (`gravarRascunho` em
`src/features/documentos/gravacao.ts` → publicação): a RLS de `documentos` ainda pede
`documentos:editar` e a categoria `jornada`. Título `Espelho de ponto — MM/AAAA`,
`competencia` no 1º dia do mês, prazo padrão do tipo se vier vazio.

## Solicitações (F4.2)

Três áreas: funcionário (`/pedidos`), contratante (`/cliente/solicitacoes`), interno
(`/admin/solicitacoes`, caixa de entrada com filtro por tipo, situação, responsável e
prazo).

- **Abertura (0020).** Toda solicitação nasce `aberta`, sem responsável, com
  `prazo = hoje (Brasília) + N dias úteis` de `sla_solicitacoes` — trigger, quem abre não
  escolhe. Funcionário abre só para si e só férias, afastamento, correção de ponto,
  atualização cadastral e suporte, **sem contrato**. Contratante abre só ocorrência e
  substituição, em contrato/unidade/pessoa do escopo. Interno, qualquer tipo, com
  `solicitacoes:criar`.
- **Leitura (0021).** Titular e quem abriu; interno com `solicitacoes:ver` por contrato
  ou pela pessoa do escopo; **contratante só pelo contrato** — pedido pessoal não chega a
  ele. Anexos e linha do tempo herdam.
- **Tratamento.** Só interno com `solicitacoes:editar` muda situação e responsável.
  Transições em `app.transicao_valida` (espelhada em `src/features/solicitacoes/fluxo.ts`
  e conferida por teste); `concluida` e `cancelada` são finais. Tipo, solicitante,
  pessoa e documento não mudam.
- **Linha do tempo, imutável.** O evento de status é gravado **só** pelo trigger
  `trg_solicitacao_status` (0001) e o de atribuição por `trg_solicitacao_atribuicao`
  (0020); o código não duplica. Insert direto só de interno com `editar`, só
  `comentario` (com `interno = true` para nota interna, que `eventos_leitura` esconde de
  quem não é interno). UPDATE/DELETE revogados.
- **Comentário nasce interno (0026).** `interno` tem padrão `true` no banco, na Server
  Action e na tela ("Visível ao solicitante", desmarcada). Texto livre é o que o
  invariante 10 não alcança — função escolhe coluna, não o que se escreveu nela —, então
  o esquecimento tem de esconder, não expor. Os eventos de sistema (status, atribuição) e a
  resposta do solicitante gravam `false` explícito. A caixa "Mensagem ao solicitante" da
  mudança de situação é, pelo rótulo, dirigida a ele, e grava `false`.
- **Resposta do solicitante**: `public.responder_solicitacao` (DEFINER) — só quem abriu,
  só em `pendente_solicitante`; grava o comentário e volta para `em_analise` numa
  transação.
- **Auditoria**: `criar`, `mudar_status` e `atribuir` (entidade `solicitacoes`) — a trilha
  do sistema, separada da linha do tempo que o solicitante lê.
- **Anexos**: foto ou PDF, conferidos pelo conteúdo; bucket `anexos`; saem só por
  `GET /api/anexos/[id]` (RLS de `anexos`, URL de 60 s, auditoria antes).
- Nomes na tela sem abrir `usuarios`: `public.responsaveis_possiveis()` e
  `public.pessoas_da_solicitacao(id)` devolvem id e nome, e só a quem vê a solicitação.

## Notificações (F4.3)

**O banco decide quem é avisado e de quê; o servidor envia.** Cada aviso é uma linha em
`notificacoes` (`canal` portal e/ou email, `motivo`, `status = 'pendente'`), criada por:

| Motivo | Quando | Quem cria |
|---|---|---|
| `publicado` | documento publicado **com prazo** (e-mail); todo publicado (portal) | `app.notificar_publicacao` (trigger, 0015/0022) |
| `lembrete` | 3º dia da publicação, sem resposta, dentro do prazo (docs/06) | `public.gerar_avisos_de_prazo()` (job) |
| `vencido` | prazo passou sem resposta | idem |
| `respondida` | comentário visível da equipe, ou situação vai para "aguardando solicitante", aprovada ou recusada | `app.notificar_solicitacao` (trigger em `solicitacao_eventos`) |
| `concluida` | situação vai para concluída | idem |
| `validade` | ASO/treinamento a ≤ 30 dias do vencimento, não renovado, pessoa com alocação vigente — para quem tem `sst:editar` e enxerga o documento | `public.gerar_avisos_de_validade()` (job, 0024) |

Lembrete e vencido são únicos por pessoa, documento e canal (índice parcial) — o job pode
rodar de hora em hora. Os de solicitação têm um freio de 5 minutos por motivo: comentar e
mudar a situação no mesmo gesto é um e-mail só. O que o próprio solicitante faz e nota
interna não avisam ninguém. O evento de status continua sendo do trigger da 0001; o de
aviso só o lê.

**Envio** (`src/features/notificacoes/envio.ts`, chamado por `GET /api/jobs/notificacoes`
com `Authorization: Bearer $CRON_SECRET`; cron em `vercel.json`): só com
`NOTIFICACOES_EMAIL=ativo` **e** `RESEND_API_KEY` **e** `EMAIL_REMETENTE`, e só entre 8h e
20h de Brasília. Fora disso as linhas ficam `pendente`. Endereço: funcionário recebe em
`pessoas.email_pessoal` (o login dele é sintético); os demais no e-mail de login. Sem
endereço → `erro` com o motivo escrito, e o aviso do Portal continua. Falha do provedor
tenta de novo e desiste na 3ª (`tentativas`, `erro`). Pendente há mais de 48 h (de
`criado_em`) vira `descartada` sem envio (0028, docs/06 2026-10-01) — só na rodada que
enviaria; com a flag desligada ou fora da janela nada é tocado.

**Recuperação de senha** usa a mesma regra (`emailAtivo()` em `src/lib/email.ts`): sem as
três variáveis, `/recuperar-senha` não mostra formulário — diz que a senha é redefinida pelos
administradores do Portal, sem citar setor — e
`pedirCodigo` recusa.

**Modelo único** (`src/features/notificacoes/modelo.ts`): primeiro nome, uma frase, um
botão "Abrir no Portal". Sem título de documento, sem conteúdo de solicitação, sem CPF,
sem anexo, sem botão de confirmar. O prazo e o protocolo entram — não identificam
ninguém.

## SST: validade e conformidade (F5.2)

Norma, treinamento e ASO são `documentos` — mesma publicação, mesma ciência. O que a
F5.2 acrescenta (0024):

- `documento_tipos.validade`: `por_pessoa` (ASO — o mais novo substitui o anterior, seja
  qual for o título), `por_titulo` (treinamento — "NR-35" não renova "NR-10"; a renovação
  repete o título), ou nulo (não vence).
- `documentos.valido_ate`: informado por quem publica, **obrigatório** ao publicar
  individual de tipo que vence (trigger `trg_documentos_validade`, 55000); nulo em
  coletivo e em tipo que não vence. Nenhuma duração é calculada pelo sistema (docs/06).
- **Painel** `/admin/sst` (`sst:ver`): lê pela RLS do usuário, então ASO (`medico`) só
  aparece para quem tem a categoria, e só do escopo. Situação: vencido, a vencer (≤ 30
  dias), em dia. Pessoa sem alocação vigente fica fora.
- **Alerta**: `gerar_avisos_de_validade()` roda no mesmo job da F4.3. Como o job não tem
  usuário, a pergunta "este destinatário vê este documento?" é feita por
  `app.usuario_tem_permissao`, `app.usuario_ve_categoria` e `app.usuario_alcanca_pessoa`
  — o mesmo cálculo das funções de `auth.uid()`, com o usuário explícito. O teste da F5.2
  confere que o alerta bate com o que a RLS mostra ao mesmo usuário.

## Relatórios (F5.3)

`/admin/relatorios`, um por tela, exportação em CSV (`;`, BOM, fórmula desarmada — o
mesmo da auditoria) e PDF (A4 deitado, até 2.000 linhas; acima disso, CSV) pela rota
`GET /api/relatorios/[chave]?formato=csv|pdf`, que valida sozinha e grava `exportar` em
`auditoria` **antes** de entregar — se o registro falhar, o arquivo não sai. Cada
relatório lê no máximo 20.000 linhas e, passando disso, pede recorte menor em vez de
cortar em silêncio.

Tudo com o client do usuário. A única peça de banco nova é a das pendências (0025):
"quem ainda não respondeu" depende do alcance do coletivo, que é DEFINER. Segue o padrão
de `resumo_do_documento`: `public.relatorio_pendencias_de_ciencia()` é INVOKER (lê
`documentos` e `pessoas` com a RLS de quem chama) e só a lista de alcançados sem resposta
vem da parte DEFINER, `app.pendentes_do_documento`. O teste confere o total do Admin geral
contra uma contagem feita à parte, direto das tabelas.

**Recorte das pendências:** `?situacao=vencidas` estreita à situação atual ao que passou do
prazo (`pendenciaVencida`, a mesma regra da coluna "Situação"); sem o parâmetro, todas. Tela
e exportação leem o recorte pela mesma `lerRecorte`, então o arquivo sai com o filtro que
estava na tela. É o destino do contador "ciências vencidas" do início interno.

**Abrir na tela** não grava auditoria — exceto o de acessos e downloads, que grava `ver`
(`entidade = 'relatorios'`) com o recorte, e não mostra o dado se o registro falhar
(`auditaVisualizacao` em `src/features/relatorios/definicoes.ts`).

**Minimização:** relatório exportado não leva CPF, título nem descrição de solicitação,
nem IP de ciência — nome e matrícula identificam a pessoa para quem opera. O de acessos
leva IP e e-mail de login, porque é trilha.

## Ciência (F3.4)

**Só o servidor grava ciência** (0018). `authenticated` não tem `insert` em `ciencias`
nem executa a função — tentar dá 42501. O único caminho é a Server Action
`src/features/documentos/ciencia.ts`, que chama, com `service_role`,
`public.registrar_ciencia(usuario, documento, tipo, justificativa, ip, user_agent)`: o
usuário sai da sessão validada no servidor e o IP/user-agent do request, nunca do
navegador. A função é SECURITY DEFINER e confere sozinha o que a RLS conferia:

1. o usuário é `funcionario` ativo e tem `pessoa_id`;
2. o documento é da organização dele e **chega** à pessoa pelas mesmas portas de
   `documentos_leitura` — individual dela, ou coletivo que alcança a alocação vigente
   (`app.documento_alcanca_pessoa`); não chega = "Documento não encontrado";
3. só `publicado` (versão arquivada não recebe resposta nova) e só tipo com
   `exige_ciencia`;
4. divergência exige justificativa de **20 caracteres** (a constraint da 0001, > 10, fica
   como piso);
5. grava a ciência com `versao` e `arquivo_hash` **lidos do documento**; segunda resposta
   = "Você já respondeu este documento" (`unique (documento_id, pessoa_id)`);
6. divergência abre a solicitação do tipo em
   `documento_tipos.tipo_solicitacao_divergencia`, sem responsável e sem prazo (docs/06),
   **na mesma transação** — ciência é imutável, então não pode existir ciência gravada
   com a solicitação falhada.

A Server Action (`src/features/documentos/ciencia.ts`) confere a foto **antes** de
chamar a função — foto inválida não pode deixar meio registro — e sobe a foto aceita para
o bucket privado `anexos` (0017) em `{org_id}/solicitacoes/{id}/{uuid}.jpg`, com o
registro em `anexos` pelo client do usuário (`anexos_insert` exige que a solicitação seja
visível a quem anexa). A tela reduz a foto no celular (lado maior 1.600 px, JPEG) antes
de enviar. Falha da foto depois da ciência gravada vira aviso na tela de protocolo, não
erro. Evento `ciencia` na auditoria. Coberto por
`src/features/documentos/ciencia.integracao.test.ts`.

## Comprovante de ciência (F3.5)

`GET /api/ciencias/[id]/comprovante` gera o PDF **sob demanda, sem guardar** — a prova
é o registro imutável em `ciencias`; o PDF é só a forma de levá-la. A ciência, a pessoa,
o documento e a organização são lidos com o client do usuário: a titular gera sempre;
terceiro só com `documentos:ver`, escopo e a categoria do documento (0016). Qualquer
peça que a RLS não entrega = 404 — o comprovante não sai pela metade.

Conteúdo (docs/05): protocolo, nome, CPF **mascarado** (`***.007.919-**`), título, tipo e
versão, o **hash que a ciência gravou** (não o do documento hoje — é o que prova a qual
arquivo a pessoa respondeu), tipo de resposta, justificativa se houver, data e hora em
Brasília, e o CNPJ da organização no rodapé. Sai com `cache-control: private, no-store`.
O `download` (entidade `ciencias`) vai para a auditoria **antes** de o arquivo sair.
Coberto por `src/features/documentos/comprovante.integracao.test.ts`, que confere que o
hash impresso é o sha256 do arquivo entregue pela rota de download.

## 3e Conecta: alimentações e lançamentos (0030, prova de conceito)

O Conecta mora dentro do Portal: mesma organização, mesmo login, mesma RLS. O produtor
manda áudio ou foto; a equipe confere a sugestão antes de virar registro.

| Tabela | O que é | Quem escreve |
|---|---|---|
| `rubricas` | Categoria do lançamento (combustível, venda de gado…), com `palavras_chave` para a extração | seed (sem policy de escrita até haver tela) |
| `alimentacoes` | O original (bucket `alimentacoes`), a transcrição, a `extracao` sugerida e o status `pendente` / `conferida` / `recusada` | interno com `alimentacoes:criar` (envio) e `:editar` (transcrição, conferência, recusa) |
| `lancamentos_conecta` | O registro que nasce da alimentação conferida — um por alimentação. Não é o `lancamentos` do financeiro (0029) | só `conferir_alimentacao()` |

- **Leitura:** interno com `alimentacoes:ver`, no escopo de contrato (`app.contratos_permitidos()`).
  Contratante e funcionário não leem nada.
- **Toda escrita exige `app.tipo() = 'interno'`.** É a regra "o produtor nunca confere,
  só origina" (docs/02) posta no banco.
- **Decidida não muda.** O trigger `alimentacao_ao_atualizar` recusa qualquer update
  depois de `conferida` ou `recusada`, e grava `decidida_por`/`decidida_em` com o usuário
  logado, não com o que o cliente mandou. Sem delete: recusar é status.
- **`conferir_alimentacao()`** (`security invoker`): confere e lança na mesma transação.
  Cliente (unidade) tem de ser do contrato; rubrica, ativa; competência vira o dia 1 do
  mês. A policy de insert de `lancamentos_conecta` só aceita alimentação já conferida por quem
  insere, então não há atalho por insert direto.
- **Cliente = unidade do contrato.** As propriedades do produtor ("Estância Aurora") são
  unidades do contrato provisório de Santo Ângelo (docs/06). `extracao` guarda a sugestão
  original para comparar com o que foi conferido.
- **Original:** bucket privado `alimentacoes`, `{org_id}/{ano}/{id}.{ext}`, até 8 MB,
  validado pelo conteúdo (OGG, M4A, MP3, WAV, WebM, JPG, PNG). Sai por
  `GET /api/alimentacoes/[id]/arquivo`, com os passos do download acima e `auditoria`
  (`acao = 'download'`). O player usa `preload="none"`: só quem ouve gera registro.
- **Auditoria:** `criar`, `editar` (transcrição), `conferir`, `recusar`, `download`.

### WhatsApp (0036)

- `alimentacoes.canal` (`portal` · `whatsapp` · `simulador`) e
  `alimentacoes.mensagem_externa_id` (o `wamid` da Meta, **único**: o reenvio do webhook
  não duplica). Os dois fazem parte do original e não mudam depois de criados (trigger).
- **Quem grava é o route handler `POST /api/whatsapp/webhook`, com `service_role`.** Quem
  chama é a Meta, sem sessão, então não há `auth.uid()` para a policy decidir. A rota
  confere a assinatura `X-Hub-Signature-256` com `WHATSAPP_APP_SECRET` (sem segredo,
  503) e fica fora do proxy, como `/api/jobs/`. As checagens que a policy faria moram em
  `src/features/whatsapp/receber.ts`, em ordem: reenvio → lista de números da prova de
  conceito (`WHATSAPP_NUMEROS_PERMITIDOS`, vazia = ninguém; sai com
  `WHATSAPP_TRAVA=cadastro`, número próprio — docs/08, passo 10) → telefone de **um** usuário
  ativo → tipo `contratante` ou `interno` → escopo que leva a **um** contrato ativo da
  organização dele. No canal real, toda recusa grava `recusar_whatsapp` em `auditoria`
  (motivo e telefone mascarado; usuário e organização quando o número é conhecido).
- A alimentação nasce `pendente`, com `enviada_por` = o dono do telefone. A conferência
  continua só pela equipe (`alimentacoes:editar`); o produtor não lê o que mandou.
- O simulador (`/admin/alimentacoes/whatsapp`, `alimentacoes:criar`) chama o mesmo
  `receberMensagem` com `canal = simulador`, sem a lista de números (o arquivo é escolhido
  por quem está logado, como no upload). Auditoria: `criar` em nome do produtor e
  `simular_whatsapp` em nome de quem simulou.

### Custo da empresa (0037)

- `lancamentos_conecta.custo_de` (`propriedade` · `empresa`) e `responsavel` (texto
  livre, opcional). O mesmo gasto — gasolina, alimentação — pode ser **da propriedade**
  (gasto no cliente) ou **da empresa** que foi atendê-la (a viagem, a visita), com quem
  teve o custo. Tudo o que existia antes é da propriedade (default).
- Quem decide é quem confere: `conferir_alimentacao()` ganhou `p_custo_de` e
  `p_responsavel`, com default. A assinatura de 6 argumentos saiu (drop) — uma sobrecarga
  com default deixaria a chamada antiga ambígua.
- `lancamentos_conecta_do_escopo()` devolve também `rubrica_chave`, `custo_de` e
  `responsavel`. **A empresa vê os dois custos; o produtor só o da propriedade** — o
  custo da empresa para atendê-lo é dado da empresa (provisório, docs/06). Teste:
  `tests/rls/produtor.integracao.test.ts` (não vê, Admin geral lê o mesmo lançamento) e
  `tests/rls/empresa.integracao.test.ts` (vê, com quem teve o custo).

### Natureza da rubrica (0038)

- `rubricas.natureza` (enum `natureza_lancamento` do financeiro: `receita` · `despesa`,
  default `despesa`). Venda de gado e de grãos são receita; o resto, despesa.
- `lancamentos_conecta_do_escopo()` devolve também `natureza`. **Os painéis nunca somam
  receita com despesa**: mostram Entradas, Saídas e Resultado (entradas − saídas), e
  cada rosca/lista por rubrica é de uma natureza só. A marcação vem da rubrica, nunca de
  lista fixa na tela (`entradas()`/`saidas()`/`balanco()` em
  `src/features/alimentacoes/resumo.ts`).
- O custo da empresa para atender (0037) continua à parte: é sempre saída, e fica no
  cartão próprio.

### Cadastros do cliente: o livro caixa da fazenda (roadmap Bica, 0039+)

Para caber a planilha financeira de uma fazenda (livro caixa com fornecedor, banco,
forma de pagamento, plano de contas em dois níveis), o lançamento do Conecta ganha
campos **opcionais** — o que já existe continua valendo sem eles.

Os cadastros são **do cliente (contratante), não da organização** (decisão do gestor,
2026-12-09): o fornecedor e o plano de contas de uma fazenda não aparecem na conferência
de outra. Leitura e escrita só para interno com `alimentacoes`, no escopo
(`app.contratantes_permitidos()` = clientes com algum contrato no escopo). Fora da 3e
ninguém lê essas tabelas direto (invariante 10). Sem delete: deixa de usar → `inativo`.

- **`fornecedores`** (0039) — nome (único por cliente, sem diferença de caixa), CPF/CNPJ
  opcional só com dígitos. `lancamentos_conecta.fornecedor_id`, opcional.
- **`contas_bancarias`** (0040) — banco ou caixa do cliente ("Santander", "Aplicações"),
  nome único por cliente. **`saldos_de_abertura`**: saldo da conta no dia 1 do mês (pode
  ser negativo), um por conta e mês. `lancamentos_conecta.conta_bancaria_id`, opcional.
- **Forma de pagamento** (0041) — enum `forma_pagamento`: `pix` · `ted` · `cartao` ·
  `boleto` · `dinheiro` · `cheque` · `bankline` · `saque`. `lancamentos_conecta.forma_pagamento`
  e `cheque_numero` (só dígitos, só com forma `cheque`), opcionais. O texto livre da
  planilha passa por `normalizarFormaDePagamento()` (`src/features/alimentacoes/`), que
  devolve `null` para o que não reconhece — nunca chuta.
- **Plano de contas em dois níveis** (0042) — `rubricas.pai_id` (conta → subconta, nunca
  mais que dois níveis; a subconta herda a natureza da pai, por trigger) e
  `rubricas.contratante_id` (NULL = rubrica da organização). A chave é única por plano.
  As rubricas de antes viram contas de nível 1 sem filhas, da organização. Cliente com
  plano próprio usa **só** o dele; sem plano, as da organização (`planoDoCliente()`).
  Lança-se na subconta ou na conta sem subcontas. `lancamentos_conecta_do_escopo()`
  devolve em `rubrica` a **conta** (a pai, se o lançamento está numa subconta) — os
  painéis agrupam por conta — e a `subconta` no fim.
- **Transferência entre contas** (0043) — `lancamentos_conecta.tipo`: `movimento` (o de
  sempre) ou `transferencia` (o dinheiro só mudou de conta: aplicação, resgate, saque).
  Transferência não exige rubrica (`rubrica_id` passa a ser opcional, mas o movimento
  continua exigindo), sai de `conta_bancaria_id` e entra em `conta_destino_id` — ao menos
  uma dita, nunca a mesma. **Não é entrada nem saída**: `lancamentos_conecta_do_escopo()`
  só devolve movimento, então os painéis de Entradas, Saídas e Resultado não a somam.
- **Conferência** (0044) — `conferir_alimentacao()` grava tudo isso, com default (a
  chamada de antes continua valendo). Movimento exige rubrica **do plano do cliente** do
  contrato e folha da árvore; fornecedor e contas têm de ser do cliente; cheque com número
  só com forma cheque. Na tela, o fornecedor é texto com autocompletar (`<datalist>` com o
  cadastro do cliente); nome novo vira cadastro, auditado.
- **Lançamento importado de planilha** (0045) — `lancamentos_conecta.origem`: `alimentacao`
  (o de sempre) ou `importacao`. Só a importação vem sem `alimentacao_id`, e leva
  `importacao_chave` (conteúdo da linha + ordem entre linhas iguais), única por contrato:
  reimportar não duplica. `data` é o dia, sempre dentro do mês da competência. A escrita
  pela API continua só pela conferência; a importação é o script
  (`npm run livro-caixa:importar`, conexão do banco, só no dev) ou, desde a 0052, a tela
  de importação pela função `importar_lancamentos()`.
- **Saldo das contas do contrato** (0047) — `contas_do_contrato(p_contrato)`: por conta
  bancária do cliente e mês, `saldo_abertura` (nulo sem saldo informado), `entradas`,
  `saidas` (pela natureza da rubrica) e `transferencias_entrada`/`_saida`, só do movimento
  do contrato pedido. Empresa e interno com `alimentacoes:ver`, no escopo; **contratante
  não** (2026-12-17). O fechamento é conta da tela (`saldosDoMes()`): abertura + entradas −
  saídas ± transferências; mês sem saldo informado abre com o fechamento do anterior.
- **Sugestão pelo histórico do fornecedor** (0048) — `sugestoes_por_fornecedor(p_contrato)`:
  para cada fornecedor do cliente, a rubrica (folha do plano) mais usada nos últimos 20
  lançamentos dele, `vezes` e `de`; empate vai para a mais recente. `security invoker`:
  só quem lê `lancamentos_conecta` (interno com `alimentacoes`) recebe algo. A conferência
  mostra "Costuma ir para … em N dos últimos M" ao digitar o fornecedor, e um clique usa
  a rubrica — nunca preenche sozinha. Sem IA.
- **Pendências do mês e correção do lançamento** (0049) — `pendencias_do_mes(p_contrato,
  p_competencia)`: o que impede fechar o mês — movimento da propriedade sem conta
  bancária, em conta que tem subcontas (sem a subconta) ou sem fornecedor, e alimentação
  pendente do mês (ou sem mês sugerido). `security invoker`: só o interno recebe. A tela
  é `/admin/alimentacoes/fechamento`, com link para resolver cada item.
  `corrigir_lancamento()` troca **só** rubrica, fornecedor e conta bancária de um
  movimento, com as validações da conferência (folha do plano do cliente, mesma
  natureza, fornecedor e conta do cliente). Policy `for update` só para interno com
  `alimentacoes:editar` no escopo; o trigger `lancamento_so_muda_classificacao` recusa
  qualquer outra coluna para quem tem sessão (script de manutenção sem sessão passa).
  Cada correção vai à `auditoria` (`corrigir`, com antes e depois). Desde a 0054 a tela
  usa `editar_lancamento()`, e exclusão existe — ver "Conecta editável", abaixo.
- **Fechamento do mês** (0050) — `fechamentos_de_mes` (contrato, competência, quem e
  quando fechou; quem, quando e por que reabriu) e `fechamento_saldos` (calculado e
  extrato por conta, no momento do fechamento). Um fechamento vigente por contrato e
  mês; reabrir não apaga, marca — fechar de novo é linha nova. Leitura só do interno
  com `alimentacoes:ver`; escrita só pelas funções. `saldos_para_fechar()` faz a conta
  de `saldosDoMes()` no banco (última abertura informada até o mês + movimento do
  contrato) e traz a abertura do mês seguinte como sugestão do extrato.
  `fechar_mes()` (interno com `alimentacoes:editar`) recusa com pendência
  (`pendencias_do_mes()`) ou com extrato diferente do calculado em qualquer conta; o
  extrato vira a abertura do mês seguinte quando ela não existe. `reabrir_mes()` exige
  `alimentacoes:editar` **e** `administracao:editar` (hoje, só o Admin geral) e motivo
  de 10+ caracteres. Os dois vão à `auditoria` (`fechar_mes`, `reabrir_mes`). **Trava:**
  com o mês fechado, lançamento do contrato naquele mês não entra, não muda e não sai, e
  o saldo de abertura daquele mês das contas do cliente não muda — inclusive pela
  `service_role` (a importação respeita o fechamento). Só conexão direta sem JWT
  (migração) passa. A empresa lê "fechado/aberto" por `meses_fechados()`.
- **Contratante de demonstração** (0051) — `contratantes.demonstracao`, ligado no
  cadastro (/admin/contratantes) e pelo `demo:marcon:nuvem` nas três fazendas inventadas.
  É só marcação de tela: a área da empresa tira esses contratos dos números, do
  destaque e da contagem, e mostra as propriedades só em "Exemplos — dados inventados".
  Não muda permissão, escopo, RLS nem cálculo.
- **Importação pela tela** (0052) — `/admin/importacao`, com a permissão nova
  `importacao:criar` ("importar lançamentos"; só o Admin geral, docs/02). A planilha é
  relida no servidor a cada passo (`lerAbasTipadas()`, `prepararImportacao()` em
  `src/features/importacao-livro-caixa/mapeamento.ts`, puro e testado), e a gravação é
  uma chamada só a **`importar_lancamentos(p_contrato, p_dados)`** — `security definer`,
  checa tipo interno, a permissão e o escopo, e grava plano, fornecedores, contas,
  saldos e lançamentos numa transação, com `on conflict` em tudo (a mesma
  `importacao_chave` do script: reimportar pela tela o que entrou pelo script não
  duplica). Plano e cadastros que já existem ficam como estão; o saldo de abertura da
  planilha sobrescreve o do mês, como no script; mês fechado (0050) fica de fora e volta
  listado. **`estado_para_importacao(p_contrato)`** devolve à pré-visualização o plano,
  os cadastros por nome, as chaves já importadas, os meses fechados e as unidades — com
  a mesma checagem. **`mapeamentos_de_importacao`**: o mapeamento coluna → campo (jsonb,
  conferido por `esquemaMapeamento`) com nome, por cliente; o mais recente vem escolhido.
  Leitura, insert e update só para interno com `importacao:criar` no escopo; sem delete
  (`status`). **Pendente sem conta:** `lancamentos_conecta.sentido` (`entrada`/`saida`)
  — movimento importado sem rubrica é aceito (check) e o lado vem daqui. Ele aparece em
  `pendencias_do_mes()` como `sem_conta`, conta no saldo de `contas_do_contrato()` pelo
  sentido, fica fora dos painéis (`lancamentos_conecta_do_escopo()` só traz o
  classificado) e é classificado por `corrigir_lancamento()`, que aceita a primeira
  rubrica desde que do mesmo lado. O fechamento da planilha ("SALDO FINAL") vira a
  abertura do mês seguinte quando a planilha não a traz, e a pré-visualização confere
  abertura + movimento = fechamento, avisando o que não fecha. A auditoria registra
  `importar` com as contagens (sem nomes). O script continua igual.
- **PDF na alimentação** (0046) — `tipo_alimentacao` ganha `documento`, e o bucket
  privado `alimentacoes` aceita `application/pdf`. O texto do PDF sai no servidor
  (`unpdf`) e vira a `transcricao` (origem `pdf:texto`); o total e a data achados nele
  ganham das regras. A foto é lida por modelo de visão **só com `GROQ_MODELO_VISAO`
  configurado** (origem `groq-visao:<modelo>`) — desligado até a decisão de LGPD
  (docs/06). Fornecedor, número e data lidos ficam em `extracao.documento` e
  preenchem a conferência; nada vira lançamento sem alguém conferir. Teto de 7 MB por
  arquivo também no WhatsApp, pelo tamanho que a Meta informa, antes de baixar.
  Planilha não entra pelo WhatsApp (vai pela importação).
- **Previstos e lançamento pela tela** (0053) — `previstos_conecta`: entrada ou saída
  prevista numa data (contas a pagar e a receber), `previsto` → `pago` (vira lançamento
  `origem = 'manual'` na data do pagamento; o valor pago pode diferir) ou `cancelado`
  (com motivo). Previsto não entra em painel nem saldo; "pagamento pendente" é previsto
  vencido. Escrita só por função (`lancar_manual`, `prever` — até 36 parcelas mensais —,
  `pagar_previsto`, `cancelar_previsto`, `criar_rubrica`), todas exigindo interno com
  `alimentacoes:editar` no escopo e as regras do plano (folha do plano do cliente, do lado
  certo). Leitura por `previstos_do_contrato()` (lista explícita; empresa e interno, não o
  contratante). Telas: `/admin/alimentacoes/movimento` e o bloco "A pagar e a receber" na
  página do cliente da empresa. Teste: `tests/rls/previstos.integracao.test.ts`.
- **Conecta editável** (0054) — tudo por função, com interno + `alimentacoes:editar` no
  escopo, e o mês fechado (0050) travando:
  - `editar_lancamento()` muda o lançamento inteiro, menos o lado (entrada/saída) e o
    contrato. No que veio do produtor ou da planilha, mudar valor, data ou descrição
    exige motivo. O `update` direto pela API segue só na classificação (trigger da 0049).
  - `excluir_lancamento()` tira a linha de `lancamentos_conecta` e a guarda inteira em
    `lancamentos_excluidos` (com motivo e autor); `restaurar_lancamento()` devolve. Não é
    soft delete: painel nenhum precisa filtrar. Excluir o pagamento de um previsto o
    reabre. Lançamento de planilha excluído **não volta** ao reimportar (trigger).
  - `transferir_entre_contas()`; previstos em série (`serie_id`, `parcela`, `parcelas`),
    `editar_previsto()` e `cancelar_previsto()` só neste ou também nas parcelas seguintes
    em aberto, `desfazer_pagamento()`, `reabrir_previsto()`; `editar_rubrica()` (nome,
    ativar e desativar; não desativa conta com subconta ativa).
  - Contas bancárias, fornecedores e saldos de abertura usam as policies da 0039/0040.
- **Busca de lançamentos** (0055, 0056) — `buscar_lancamentos()`: lista paginada da equipe,
  com o total do filtro. `security definer` com a checagem da policy feita uma vez: como
  `security invoker` a RLS de cada tabela da junção rodava por linha e estourava o tempo
  com mil lançamentos. Contratante e empresa recebem 0 linhas.

## Retenção e descarte

`documento_tipos.retencao_meses` define o prazo por categoria. Uma rotina mensal
(cron da Vercel ou pg_cron) marca como `arquivado` o que venceu e move o arquivo para
storage frio ou apaga, conforme a política. O registro em `documentos` e as `ciencias`
**permanecem** — o que se descarta é o arquivo, não a prova de que ele existiu e foi
lido.

Valores **provisórios** desde 2026-09-28, por tipo: 60 meses nos tipos do MVP e 240 no
ASO. O jurídico ainda fecha os definitivos por categoria — ver
`docs/06-decisoes-pendentes.md`, "Decisões provisórias".

## Prazo de ciência

`documento_tipos.prazo_ciencia_dias` (0014) é o **padrão** do tipo, em dias corridos;
`documentos.prazo_ciencia` é a **data** efetiva daquele documento, preenchida na
publicação a partir do padrão e editável. Tipo sem ciência não tem prazo (constraint).
Provisório: 5 dias, lembrete no 3º dia (docs/06).

## Financeiro do contrato (migração 0029)

O que a 3e cobra de cada contrato, o que gasta nele mês a mês e o resultado. Interno
só: toda policy exige `app.tipo() = 'interno'`, `financeiro:<ação>` e o contrato em
`app.contratos_permitidos()` — o predicado único é `app.financeiro_alcanca(contrato, ação)`.
O contratante (inclusive o Adm./Financeiro do cliente) não lê nada destas tabelas.

| Tabela | O que é | Ciclo de vida |
|---|---|---|
| `planilhas_de_custo` | Base do contrato, da planilha de custos e formação de preços da licitação. **Versionada**: aditivo, reajuste ou repactuação = versão nova, com `vigente_desde` (1º dia do mês). | `status` ativo/inativo. Sem DELETE. |
| `planilha_postos` | Cargo × quantidade × valor unitário cobrado, com a composição por empregado (módulos 1–5). `valor_total` é coluna gerada. | Imutável: muda com versão nova. |
| `competencias` | O mês do contrato. Aponta para a planilha vigente no mês (FK composta garante que é do mesmo contrato). | `aberta` → `fechada` → (reabrir). Não fecha com lançamento `em_conferencia`. |
| `lancamentos` | O realizado: nota emitida, glosa, folha, encargos, férias, viagem, alimentação, EPI… `natureza` + `categoria` (check casado). `origem` plataforma/whatsapp. `sugestao jsonb` guarda o que a IA leu. | `confirmado`, `em_conferencia`, `descartado` (com motivo, sem volta). Competência fechada não aceita insert nem update (gatilho). |
| `lancamento_anexos` | Foto ou PDF do comprovante, bucket privado `financeiro`. | Imutável. Download só por `/api/financeiro/anexos/[id]`, com auditoria. |

**Regras de cálculo** (`src/features/financeiro/painel.ts`, com teste):

- previsto do mês = postos da planilha da competência × quantidade;
- realizado = só lançamento `confirmado`; `em_conferencia` aparece à parte;
- glosa subtrai da receita; tributo sem lançamento no mês é estimado pela alíquota
  efetiva da planilha e a tela diz que estimou;
- a nota fica na competência do serviço; o caixa (data do pagamento) ainda não é
  modelado — ver docs/06.

**Categorias** (`categorias.ts` ↔ check de `lancamentos`): receita — `faturamento`,
`extra`, `glosa`; pessoal — `folha`, `encargos`, `beneficios`, `ferias_13`, `rescisao`;
insumos — `epi_uniforme`, `materiais`, `equipamentos`; despesas do contrato — `viagem`,
`alimentacao`, `deslocamento`, `exames_treinamentos`, `outros`; `tributos`.

**IA plugável** (`ia.ts`): a IA sugere, a equipe confere. `sugestaoParaLancamento` manda
para `em_conferencia` toda sugestão com dúvida, categoria desconhecida, posto ambíguo
ou confiança abaixo de 0,8. Nenhum fornecedor configurado ainda (`leitorConfigurado()`
devolve `null`).

