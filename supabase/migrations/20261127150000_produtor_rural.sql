-- =====================================================================
-- 0034 — Cliente produtor rural: lançamentos da propriedade
--
-- Decisão do Arthur (2026-11-27): o cliente produtor (tipo `contratante`)
-- vê os lançamentos conferidos do Conecta das propriedades dele, o resumo do
-- mês por rubrica e o quadro. É o dinheiro dele, não a conta da 3e: custo e
-- margem do contrato continuam fechados (financeiro fora do teto).
--
-- 1. Teto do contratante ganha `alimentacoes:ver` — e só ver. Escrever e
--    conferir seguem exigindo `app.tipo() = 'interno'` (0030): "o produtor
--    nunca confere".
-- 2. Perfil padrão "Produtor rural": quadro, estrutura e lançamentos. Sem
--    documentos nem solicitações — o admin liga, se quiser, em Acessos ›
--    Perfis, dentro do teto.
--
-- A leitura é a de `lancamentos_conecta_do_escopo()` (0033), que para o
-- contratante já recorta pelas UNIDADES do escopo: o produtor da Estância
-- Aurora não vê a Fazenda São Pedro, mesmo no mesmo contrato. As policies
-- de `lancamentos_conecta`, `alimentacoes` e `rubricas` continuam só para
-- interno: o produtor não lê tabela nenhuma do Conecta direto.
-- =====================================================================

insert into tetos_de_permissao (tipo, modulo, acao) values
  ('contratante', 'alimentacoes', 'ver');

insert into perfis (org_id, chave, nome, aplica_a, descricao)
select o.id, 'produtor', 'Produtor rural', 'contratante',
       'Cliente do Conecta: lançamentos e funcionários das propriedades dele.'
  from organizacoes o
on conflict (org_id, chave) do nothing;

insert into perfil_permissoes (perfil_id, modulo, acao)
select p.id, v.modulo, 'ver'
  from perfis p
 cross join (values ('pessoas'), ('contratos'), ('alimentacoes')) as v(modulo)
 where p.chave = 'produtor'
on conflict do nothing;
