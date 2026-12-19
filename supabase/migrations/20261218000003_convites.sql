create function convites_normalizar() returns trigger language plpgsql as $$
begin
  if (select tipo from niveis where id = new.nivel_id) = 'edicao' then
    new.max_usos := 1;
    new.expira_em := least(new.expira_em, now() + interval '24 hours');
  end if;
  if new.criado_por is null then
    new.criado_por := (select id from usuarios where id = auth.uid());
  end if;
  return new;
end $$;
create trigger convites_normalizar before insert on convites
  for each row execute function convites_normalizar();

create function motivo_convite(c convites) returns text language sql stable as $$
  select case
    when c.revogado then 'revogado'
    when c.max_usos is not null and c.usos >= c.max_usos then 'esgotado'
    when c.expira_em <= now() then 'expirado'
    else 'ok' end
$$;

create function verificar_convite(p_token text)
returns table (valido boolean, motivo text, nivel_nome text)
language plpgsql stable security definer set search_path = public as $$
declare c convites; v_motivo text;
begin
  select * into c from convites where token = p_token;
  if not found then
    return query select false, 'inexistente'::text, null::text;
    return;
  end if;
  v_motivo := motivo_convite(c);
  return query select v_motivo = 'ok', v_motivo, (select nome from niveis where id = c.nivel_id);
end $$;
grant execute on function verificar_convite(text) to anon, authenticated;

create function ao_criar_usuario() returns trigger language plpgsql security definer set search_path = public as $$
declare
  c convites;
  v_token text := new.raw_user_meta_data ->> 'convite_token';
  v_nome text := trim(coalesce(new.raw_user_meta_data ->> 'nome', ''));
begin
  if v_token is null then raise exception 'CONVITE_OBRIGATORIO'; end if;
  select * into c from convites where token = v_token for update;
  if not found then raise exception 'CONVITE_INEXISTENTE'; end if;
  if motivo_convite(c) <> 'ok' then raise exception 'CONVITE_%', upper(motivo_convite(c)); end if;
  if v_nome = '' then raise exception 'NOME_OBRIGATORIO'; end if;
  insert into usuarios (id, nome, email, nivel_id, convite_id) values (new.id, v_nome, new.email, c.nivel_id, c.id);
  update convites set usos = usos + 1 where id = c.id;
  return new;
end $$;
create trigger ao_criar_usuario after insert on auth.users
  for each row execute function ao_criar_usuario();
