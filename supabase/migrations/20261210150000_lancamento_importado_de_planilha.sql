-- =====================================================================
-- 0045 — Lançamento importado de planilha
--
-- Roadmap Bica (2026-12-09, prompt 3). O histórico de 2026 da fazenda (livro
-- caixa, jan–nov) entra no Conecta como lançamento CONFERIDO — a planilha é o
-- registro que a própria fazenda já fechou —, mas tem de ficar distinguível
-- do que veio por WhatsApp ou pela tela.
--
-- 1. `lancamentos_conecta.origem`: 'alimentacao' (o de sempre: nasce da
--    conferência de uma alimentação) ou 'importacao' (planilha). Tudo o que
--    existe é alimentação: o default diz isso.
-- 2. `alimentacao_id` deixa de ser obrigatório — mas só a importação vem sem
--    ela (check). O lançamento importado leva `importacao_chave`, única por
--    contrato: rodar a importação de novo não duplica.
-- 3. `data`: o dia do lançamento, quando se sabe (a planilha diz; o áudio
--    nem sempre). Sempre dentro do mês da competência.
--
-- A escrita pela API continua só pela conferência (policy da 0030 exige a
-- alimentação conferida): a importação roda por script com service_role, fora
-- do navegador (invariante 2), e registra na auditoria.
-- =====================================================================

alter table lancamentos_conecta
  add column origem text not null default 'alimentacao'
    constraint lancamentos_conecta_origem_valida check (origem in ('alimentacao', 'importacao')),
  add column importacao_chave text,
  add column data date,
  alter column alimentacao_id drop not null,
  add constraint lancamentos_conecta_origem_coerente check (
    (origem = 'alimentacao' and alimentacao_id is not null and importacao_chave is null)
    or (origem = 'importacao' and alimentacao_id is null and importacao_chave is not null)
  ),
  add constraint lancamentos_conecta_data_no_mes check (
    data is null or date_trunc('month', data)::date = competencia
  );

create unique index lancamentos_conecta_importacao_unica
  on lancamentos_conecta (contrato_id, importacao_chave)
  where importacao_chave is not null;

comment on column lancamentos_conecta.origem is
  'alimentacao (conferência de áudio/foto/WhatsApp) ou importacao (planilha da fazenda, já conferida). 0045.';
comment on column lancamentos_conecta.importacao_chave is
  'Identidade da linha importada (conteúdo + ordem entre linhas iguais): reimportar não duplica. 0045.';
comment on column lancamentos_conecta.data is 'Dia do lançamento, quando se sabe. Dentro do mês da competência. 0045.';
