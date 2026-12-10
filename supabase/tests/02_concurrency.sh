#!/bin/bash
# Dois vendedores tentam vender a ÚLTIMA unidade ao mesmo tempo. Só um pode conseguir.
# Uso (após 01_integrity.sql): DB=nfc_test ./02_concurrency.sh
DB=${DB:-nfc_test}
PSQL="psql -X -q -t -A -d $DB"
P=$($PSQL -c "select id from products where sku='CP-01'")
$PSQL -c "update profiles set active = true where email = 'v2@teste.local'"
$PSQL -c "set request.jwt.claim.sub='aaaaaaaa-0000-0000-0000-000000000001'; set role authenticated; select stock_register('$P','entrada',1,'teste concorrência')" >/dev/null
sale() { # $1 = vendedor, $2 = espera antes do commit
  $PSQL 2>&1 <<SQL
begin;
set local role authenticated;
set local request.jwt.claim.sub = '$1';
select 'VENDEU ' || create_sale('[{"product_id":"$P","quantity":1}]', 'online', 'pix');
select pg_sleep($2);
commit;
SQL
}
sale bbbbbbbb-0000-0000-0000-000000000001 2 > /tmp/concA.txt &
sleep 0.5
sale bbbbbbbb-0000-0000-0000-000000000002 0 > /tmp/concB.txt &
wait
cat /tmp/concA.txt /tmp/concB.txt
OK=$(cat /tmp/concA.txt /tmp/concB.txt | grep -c '^VENDEU')
STOCK=$($PSQL -c "select stock_qty from products where id='$P'")
echo "vendas concluídas: $OK | estoque final: $STOCK"
[ "$OK" = "1" ] && [ "$STOCK" = "0" ] && echo "CONCORRÊNCIA OK" || { echo "FALHOU"; exit 1; }
