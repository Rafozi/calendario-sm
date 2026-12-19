-- Grants explícitos para a Data API. Projetos novos do Supabase podem não
-- conceder acesso automático às tabelas de `public`; o RLS continua sendo
-- quem decide o que cada usuário lê ou escreve.
grant usage on schema public to anon, authenticated;

grant select, insert, update, delete on
  niveis, usuarios, convites, tipos_registro, registros, aniversarios
to authenticated;

-- anon não lê tabelas; só chama verificar_convite (grant na migração 3).
revoke all on niveis, usuarios, convites, tipos_registro, registros, aniversarios from anon;
