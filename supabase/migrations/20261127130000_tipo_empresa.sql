-- =====================================================================
-- 0032 — Tipo de usuário `empresa`
--
-- Decisão do Arthur (2026-11-27): além da equipe interna, do contratante e
-- do funcionário, existe a **empresa** que opera o contrato no dia a dia — a
-- Marcon, ou a 3e no contrato de Santo Ângelo. Ela vê os clientes e as
-- propriedades dela, com os lançamentos de cada uma, e o quadro e os pedidos
-- dos funcionários dos contratos dela. Painel enxuto; nada de dado sensível.
--
-- Só o valor do enum, sozinho: no Postgres um valor novo de enum não pode ser
-- usado na mesma transação em que foi criado. Quem usa é a 0033.
-- =====================================================================

alter type tipo_usuario add value if not exists 'empresa';
