-- Auditoria 7 (21/12/2026). Pode ser aplicada mais de uma vez.
-- 1. erros_app: o app grava aqui o erro que derrubou uma tela (mensagem, tela, versão, quem estava logado).
--    Qualquer pessoa logada grava o próprio erro; só o nível Edição lê e limpa.
-- 2. app_config.ultimo_backup: o script do backup semanal grava a hora; o app avisa o editor se passar de 8 dias.
-- 3. app_config.versao_banco: número da última migração aplicada. TODA migração daqui em diante grava o próprio
--    número (docs/operacao/versao.md); o app compara com VERSAO_BANCO_ESPERADA e avisa o editor se o banco ficou atrás.
-- 4. Registro calculado (lua, feriado, comemorativa, aniversário) não é mais apagado nem tem título/data
--    trocados por chamada direta à API: só pelas rotinas do app (funções abaixo).
-- 5. "Uma sessão por dia" não pode trocar de modelo (trocando, deixaria de ser protegida contra exclusão).
--
-- O item 4 muda o que o app publicado antes (VERSAO_APP 20) fazia direto na tabela (Excluir ano e Gerar informações).
-- Por isso esta migração sobe versao_minima para 23: o app antigo pede para atualizar e não gera.

-- ---------- 1. erros_app ----------
create table if not exists erros_app (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  usuario uuid default auth.uid() references auth.users(id) on delete set null,
  tela text check (tela is null or char_length(tela) <= 200),
  mensagem text not null check (char_length(mensagem) between 1 and 2000),
  pilha text check (pilha is null or char_length(pilha) <= 8000),
  versao_app int,
  agente text check (agente is null or char_length(agente) <= 400)
);
create index if not exists erros_app_criado_em_idx on erros_app (criado_em desc);
create index if not exists erros_app_usuario_idx on erros_app (usuario, criado_em);

alter table erros_app enable row level security;

drop policy if exists erros_app_inserir on erros_app;
create policy erros_app_inserir on erros_app for insert to authenticated with check (usuario = auth.uid());
drop policy if exists erros_app_ler on erros_app;
create policy erros_app_ler on erros_app for select to authenticated using (sou_editor());
drop policy if exists erros_app_excluir on erros_app;
create policy erros_app_excluir on erros_app for delete to authenticated using (sou_editor());

revoke all on erros_app from anon, authenticated;
-- só estas colunas vêm do app: id, criado_em e usuario são sempre os valores padrão (ninguém grava em nome de outro)
grant insert (tela, mensagem, pilha, versao_app, agente) on erros_app to authenticated;
grant select, delete on erros_app to authenticated;
grant all on erros_app to service_role;

-- Teto por pessoa: no máximo 50 erros por dia. Passou disso, a linha é ignorada sem erro (o app também limita).
create or replace function erros_app_teto() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.usuario is not null and (
    select count(*) from erros_app where usuario = new.usuario and criado_em > now() - interval '1 day'
  ) >= 50 then
    return null;
  end if;
  return new;
end $$;

drop trigger if exists erros_app_teto on erros_app;
create trigger erros_app_teto before insert on erros_app
  for each row execute function erros_app_teto();

-- ---------- 2 e 3. app_config ----------
-- ultimo_backup começa vazio (nenhum backup registrado) e não é zerado se a migração rodar de novo.
-- Só o service_role grava em app_config (migração 21); o app só lê.
insert into app_config (chave, valor) values ('ultimo_backup', '')
  on conflict (chave) do nothing;

insert into app_config (chave, valor) values ('versao_banco', '23')
  on conflict (chave) do update set valor = excluded.valor;

insert into app_config (chave, valor) values ('versao_minima', '23')
  on conflict (chave) do update set valor = excluded.valor;

-- ---------- 4. registros calculados ----------
-- Ano para o qual o Gerar criou o registro, lido da chave (igual a `anoDaChave` em src/dominio/chaves.ts):
-- `<tipo>:2027-01-02`, `<tipo>:2027:1`, `lua:2027-01-07`, `aniversario:<id>:2027`. Null se a chave não tem ano.
create or replace function ano_da_chave(chave text) returns int language sql immutable as $$
  select (substring(
    case when split_part(chave, ':', 1) = 'aniversario' then split_part(chave, ':', 3) else split_part(chave, ':', 2) end
    from '^(\d{4})(?:$|-)'))::int
$$;

-- As rotinas abaixo ligam `app.rotina_calculados` só durante a própria transação; o gatilho libera quando está
-- ligado. Uma chamada direta à tabela pela API (role authenticated) não tem como ligar. O service_role (backup,
-- restauração, testes) e as migrações não passam por esta trava.
create or replace function registros_calculados_so_leitura() returns trigger language plpgsql as $$
declare
  v_rotina boolean := coalesce(current_setting('app.rotina_calculados', true), '') = '1';
  v_direto boolean := current_user = 'authenticated';
begin
  if tg_op = 'DELETE' then
    if old.origem = 'calculado' and v_direto and not v_rotina then
      raise exception 'Feriados, luas, datas comemorativas e aniversários são calculados pelo app e não podem ser excluídos.';
    end if;
    return old;
  end if;
  if old.origem = 'calculado' and (
    new.tipo_id is distinct from old.tipo_id or new.hora is distinct from old.hora
    or new.descricao is distinct from old.descricao or new.origem is distinct from old.origem
    or new.chave_geracao is distinct from old.chave_geracao or new.status is distinct from old.status
    or new.premissa_id is distinct from old.premissa_id or new.lote_id is distinct from old.lote_id
    or ((new.titulo is distinct from old.titulo or new.data is distinct from old.data) and v_direto and not v_rotina)
  ) then
    raise exception 'Feriados, luas, datas comemorativas e aniversários são calculados pelo app e não podem ser editados.';
  end if;
  return new;
end $$;

-- o nome começa com "registros_c", antes de "registros_normalizar" (ver migração 19)
drop trigger if exists registros_calculados_so_leitura on registros;
create trigger registros_calculados_so_leitura before update or delete on registros
  for each row execute function registros_calculados_so_leitura();

-- "Excluir ano": apaga tudo o que o Gerar criou para o ano (pelo ano da chave), de uma vez só. Devolve quantos.
-- Roda com as permissões de quem chama: a RLS continua valendo (só o nível Edição apaga).
create or replace function excluir_geracao_do_ano(p_ano int) returns int
language plpgsql set search_path = public as $$
declare v_apagados int;
begin
  if current_user = 'authenticated' and not sou_editor() then raise exception 'Só o nível Edição pode excluir o ano gerado.'; end if;
  if p_ano is null or p_ano < 1900 or p_ano > 2200 then raise exception 'Ano inválido.'; end if;
  perform set_config('app.rotina_calculados', '1', true);
  delete from registros
    where chave_geracao like '%:' || p_ano::text || '%' and ano_da_chave(chave_geracao) = p_ano;
  get diagnostics v_apagados = row_count;
  perform set_config('app.rotina_calculados', '', true);
  return v_apagados;
end $$;

-- "Gerar informações": atualiza data e título das informações calculadas que mudaram.
-- p_mudancas: [{ "id": "<uuid>", "data": "2027-03-05", "titulo": "…" }, …]. Devolve quantas mudaram.
create or replace function atualizar_informacoes_calculadas(p_mudancas jsonb) returns int
language plpgsql set search_path = public as $$
declare v_mudados int;
begin
  if current_user = 'authenticated' and not sou_editor() then raise exception 'Só o nível Edição pode atualizar as informações.'; end if;
  perform set_config('app.rotina_calculados', '1', true);
  update registros r set data = m.data, titulo = m.titulo
    from jsonb_to_recordset(coalesce(p_mudancas, '[]'::jsonb)) as m(id uuid, data date, titulo text)
    where r.id = m.id and r.origem = 'calculado';
  get diagnostics v_mudados = row_count;
  perform set_config('app.rotina_calculados', '', true);
  return v_mudados;
end $$;

-- "Gerar informações": apaga do ano gerado os aniversários de quem saiu do cadastro. Só aniversários.
create or replace function excluir_aniversarios_calculados(p_ids uuid[]) returns int
language plpgsql set search_path = public as $$
declare v_apagados int;
begin
  if current_user = 'authenticated' and not sou_editor() then raise exception 'Só o nível Edição pode atualizar as informações.'; end if;
  perform set_config('app.rotina_calculados', '1', true);
  delete from registros
    where id = any(coalesce(p_ids, '{}'::uuid[])) and origem = 'calculado' and chave_geracao like 'aniversario:%';
  get diagnostics v_apagados = row_count;
  perform set_config('app.rotina_calculados', '', true);
  return v_apagados;
end $$;

revoke execute on function excluir_geracao_do_ano(int) from public, anon;
revoke execute on function atualizar_informacoes_calculadas(jsonb) from public, anon;
revoke execute on function excluir_aniversarios_calculados(uuid[]) from public, anon;
grant execute on function excluir_geracao_do_ano(int) to authenticated, service_role;
grant execute on function atualizar_informacoes_calculadas(jsonb) to authenticated, service_role;
grant execute on function excluir_aniversarios_calculados(uuid[]) to authenticated, service_role;

-- ---------- 5. "Uma sessão por dia" ----------
-- Continua editável (ligar/desligar, força, descrição), mas não muda de modelo nem é excluída.
create or replace function premissas_uma_sessao_fixa() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.modelo = 'uma_sessao_por_dia' then
      raise exception 'A premissa "Uma sessão por dia" não pode ser excluída. Se quiser, desligue-a.';
    end if;
    return old;
  end if;
  if old.modelo = 'uma_sessao_por_dia' and new.modelo is distinct from old.modelo then
    raise exception 'A premissa "Uma sessão por dia" não pode mudar de modelo. Se quiser, desligue-a.';
  end if;
  return new;
end $$;

drop trigger if exists premissas_uma_sessao_fixa on premissas;
create trigger premissas_uma_sessao_fixa before update or delete on premissas
  for each row execute function premissas_uma_sessao_fixa();
