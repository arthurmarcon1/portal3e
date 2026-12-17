-- =====================================================================
-- 0051 — Contratante de demonstração
--
-- Pedido de 2026-12-18: a Marcon vai abrir o Portal sozinha, por um link.
-- As fazendas inventadas para a demonstração (Boa Vista, Cerro Azul, Santa
-- Clara — `npm run demo:marcon:nuvem`) não podem disputar a primeira tela
-- com o cliente de verdade. A chave mora no cadastro do contratante: ligada,
-- o contratante sai dos números e dos destaques da área da empresa e
-- aparece só numa seção "Exemplos", rotulada como dado inventado.
--
-- É só marcação de tela. Não muda permissão, escopo, RLS nem cálculo: quem
-- via os lançamentos continua vendo, no mesmo valor.
-- =====================================================================

alter table contratantes add column demonstracao boolean not null default false;

comment on column contratantes.demonstracao is
  'Dado inventado para demonstração. A área da empresa tira dos números e mostra só em "Exemplos". Não muda acesso nem cálculo. 0051.';
