-- =====================================================================
-- NFC Manager — promover o PRIMEIRO administrador
-- 1) Crie seu usuário em Authentication > Users > Add user (com e-mail e senha).
-- 2) Troque o e-mail abaixo pelo seu e execute este script uma única vez.
-- =====================================================================
update public.profiles
   set role = 'admin', active = true
 where email = 'SEU-EMAIL@exemplo.com';

select id, full_name, email, role, active from public.profiles where role = 'admin';
