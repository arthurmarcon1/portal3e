-- =====================================================================
-- 0046 — PDF na alimentação do Conecta
--
-- Roadmap Bica (2026-12-09, prompt 4). Além de áudio e foto, o produtor
-- manda PDF pelo WhatsApp (boleto, nota em PDF, folha). Cai na mesma fila de
-- /admin/alimentacoes, com a mesma conferência: nada vira lançamento sem
-- alguém aprovar.
--
-- 1. `tipo_alimentacao` ganha 'documento' (o PDF).
-- 2. O bucket privado `alimentacoes` passa a aceitar `application/pdf`. O
--    teto de tamanho continua o do bucket; o de 7 MB por arquivo é do app,
--    como já está escrito na tela.
-- =====================================================================

alter type tipo_alimentacao add value if not exists 'documento';

update storage.buckets
   set allowed_mime_types = array['audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/webm',
                                  'image/jpeg', 'image/png', 'image/webp', 'application/pdf']
 where id = 'alimentacoes';
