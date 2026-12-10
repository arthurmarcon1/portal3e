-- =====================================================================
-- 0041 — Forma de pagamento em lista fechada, e o número do cheque à parte
--
-- Roadmap Bica (2026-12-09, prompt 1, item 3). Na planilha a forma de
-- pagamento é texto livre e já derivou: PIX/Pix/pix, TED/Ted/ted,
-- Cartão/cartão, e cheques com o número digitado junto ("cheque nº 0028",
-- com `n°` e `nº`). Lista fechada não deriva.
--
-- 1. Enum `forma_pagamento`: pix, ted, cartao, boleto, dinheiro, cheque,
--    bankline, saque. Valor de banco sem acento ("cartao"); o rótulo com
--    acento é da tela.
-- 2. `lancamentos_conecta.forma_pagamento` e `cheque_numero`, opcionais.
--    Número de cheque só existe quando a forma é cheque; só dígitos.
-- =====================================================================

create type forma_pagamento as enum
  ('pix', 'ted', 'cartao', 'boleto', 'dinheiro', 'cheque', 'bankline', 'saque');

alter table lancamentos_conecta
  add column forma_pagamento forma_pagamento,
  add column cheque_numero text
    constraint lancamentos_conecta_cheque_numero_digitos check (cheque_numero is null or cheque_numero ~ '^[0-9]{1,20}$'),
  add constraint lancamentos_conecta_cheque_so_em_cheque
    check (cheque_numero is null or forma_pagamento = 'cheque');

comment on column lancamentos_conecta.forma_pagamento is 'Como foi pago ou recebido. Lista fechada, opcional. 0041.';
comment on column lancamentos_conecta.cheque_numero is 'Número do cheque, só dígitos, só quando a forma é cheque. 0041.';
