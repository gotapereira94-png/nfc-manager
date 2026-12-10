-- =====================================================================
-- NFC Manager — 0008: formas de pagamento aceitas = somente Pix e Dinheiro
-- Bloqueia no banco novas vendas e recebimentos com outras formas e tira
-- as outras formas da tela de taxas (Configurações).
-- Os outros valores continuam existindo no tipo do banco para não quebrar
-- o histórico; para voltar a aceitá-los, apague as duas restrições abaixo.
-- =====================================================================
alter table public.sales add constraint sales_payment_method_allowed
  check (payment_method in ('pix', 'dinheiro')) not valid;
alter table public.payments add constraint payments_method_allowed
  check (method in ('pix', 'dinheiro')) not valid;
delete from public.payment_method_fees where method not in ('pix', 'dinheiro');
