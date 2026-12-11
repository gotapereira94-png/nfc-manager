# Passagem do projeto — NFC Manager (STARTAP)

Guia para quem vai continuar o sistema. **Não coloque aqui senhas, chaves secretas nem dados de clientes ou usuários**: este repositório é público.

## Links

| O quê | Onde |
|---|---|
| Site (produção) | https://gotapereira94-png.github.io/nfc-manager/ |
| Código | https://github.com/gotapereira94-png/nfc-manager |
| Banco / login / funções | Supabase → organização **STARTAP** → projeto **nfc-manager** (região São Paulo, plano Free) |
| Publicação | GitHub Actions → workflow **Publicar no GitHub Pages** (`.github/workflows/deploy.yml`) |

Para ter acesso: peça ao dono para te convidar no **GitHub** (Settings → Collaborators) e no **Supabase** (Organization → Team → Invite).

## Como o sistema está montado

- **Frontend:** React + TypeScript + Vite + Tailwind v4, em `src/`. Publicado no GitHub Pages a cada envio para a branch `main` (leva ~1 min).
- **Banco:** Supabase (PostgreSQL + Auth). Todas as regras (permissões, baixa de estoque, cálculos) estão no banco, em `supabase/migrations`.
- **Variáveis do GitHub** (Settings → Secrets and variables → Actions → *Variables*): `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (chave pública *publishable*). Nunca use a `service_role` no frontend.
- **Edge Function `admin-users`** (Supabase → Edge Functions): cria logins pelo botão "Novo vendedor". Código em `supabase/functions/admin-users/index.ts`.

## Migrações já aplicadas no Supabase (nesta ordem)

| Arquivo | O que faz |
|---|---|
| `0001_schema.sql` a `0006_finance_reports.sql` | Estrutura original: produtos, estoque, vendas, pagamentos, auditoria, relatórios e financeiro |
| `bootstrap_admin.sql` | Promove o primeiro administrador (já executado) |
| `0007_seller_stock.sql` | Estoque por vendedor: entregas e devoluções; saldo em mãos = entregue − devolvido − vendido |
| `0008_payment_methods_pix_dinheiro.sql` | Formas de pagamento aceitas: somente Pix e Dinheiro (bloqueado no banco) |
| `0009_seller_stock_admins.sql` | Administradores também podem ter estoque próprio |
| `0010_sale_commission.sql` | Comissão por venda (%): guarda percentual e valor; entra no lucro bruto como custo |

Ao criar uma migração nova: numere em sequência (`0010_...`), rode no **SQL Editor** do Supabase e envie o arquivo para o repositório.

Testes do banco (PostgreSQL local): `00_supabase_stub.sql` + migrações + `supabase/tests/01_integrity.sql` e `03_seller_stock.sql`.

## Regras de negócio combinadas com o dono

- Perfis: **Administrador** (vê tudo) e **Sócio-operador** (no banco o papel continua `vendedor`; vê só as próprias vendas e o próprio estoque).
- Formas de pagamento: **Pix** e **Dinheiro**.
- Na venda, o campo de cliente se chama **Estabelecimento**.
- Estoque: o total da empresa é `products.stock_qty`. Entregar a um sócio não baixa o total; a **venda** baixa. "Escritório" = total − o que está com as pessoas; no Dashboard essa parte aparece com o nome do administrador.
- Catálogo atual: Cartão WhatsApp (Cartões NFC, custo R$ 19 / preço R$ 120) e as placas Google azul, Google preta, Wi-Fi, Pix e Menu (Placas NFC, custo R$ 13 / preço R$ 90).
- Telas: modo claro/escuro (menu lateral); Dashboard com gráfico mensal (12 meses) e rosca "Onde está o estoque"; Financeiro sem "Recebimentos por forma" e sem "Contas a receber".

## Pendências

- [ ] Cadastrar o telefone de cada usuário (Vendedores → Editar).
- [ ] Criar o login do sócio-operador que ainda falta.
- [ ] Supabase → Authentication → Sign In / Providers → Email: desligar **"Allow new users to sign up"** (só o admin deve criar contas).
- [ ] Se o botão "Novo vendedor" der erro 401: Edge Functions → `admin-users` → Settings → desligar **"Verify JWT with legacy secret"** (a função já confere se quem chama é administrador).

## Como fazer mudanças

1. Clone o repositório e rode `npm install`, `cp .env.example .env` (preencha com a URL e a chave pública do Supabase) e `npm run dev`.
2. Antes de mexer, rode `git pull` — várias mudanças foram feitas direto pelo GitHub.
3. Confira com `npm run build` e envie para `main`. O site atualiza sozinho.
