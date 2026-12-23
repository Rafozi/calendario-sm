-- Graus e perfis de acesso (23/12/2026). Pode ser aplicada mais de uma vez.
--
-- O que muda:
-- 1. Os quatro níveis viram os perfis: 1 Mestre Representante (administra), 2 Quadro de Mestre, 3 Corpo do Conselho e
--    4 Irmandade (os três de visualização). Os ids não mudam; "meses à frente" e "ver não confirmados" ficam como estavam.
-- 2. Cada perfil de visualização ganha a lista dos tipos de registro que NÃO vê (`niveis.tipos_ocultos`). É a lista dos
--    ocultos, e não a dos visíveis, para um tipo criado depois nascer visível para todos.
-- 3. Cada pessoa tem um grau (`usuarios.grau`), e o grau define o perfil: um gatilho deriva `nivel_id` do grau.
--    Quem já existia fica sem grau ("Grau não informado") e com o perfil que tinha.
-- 4. `usuarios.admin`: acesso de administrador sem mudar de grau. Quem já era do nível de edição vira administrador.
--    `sou_editor()` passa a valer para o perfil de edição OU para quem é administrador; como toda política e toda
--    rotina do banco usa `sou_editor()`, o administrador vê e edita tudo, sem horizonte e sem tipos ocultos.
-- 5. O banco não deixa o calendário ficar sem nenhum administrador ativo.
-- 6. Convites: `convites.grau_fixo`. Vazio = link geral (a pessoa escolhe o grau no cadastro, menos Mestre
--    Representante). 'mestre_representante' = link do Mestre Representante (uso único, 24 h). `convites.nivel_id`
--    deixa de mandar e passa a aceitar vazio; convite antigo que ainda vale é tratado como link geral.
--    O cadastro por link geral com o grau Mestre Representante, ou sem grau, é recusado aqui no banco.
-- 7. A leitura de registros esconde, de quem não é administrador, os tipos ocultos do perfil.
--
-- Não mexe em versao_minima: a ordem é publicar o app primeiro e aplicar a migração depois. O app anterior continua
-- abrindo com este banco (docs/operacao/versao.md explica o que ele deixa de conseguir fazer).

-- ---------- 1 e 2. perfis ----------
alter table niveis add column if not exists tipos_ocultos uuid[] not null default '{}';

-- um de cada vez e pelo id: `nome` é único, e reaplicar não pode esbarrar num nome já trocado
update niveis set nome = 'Mestre Representante' where id = 1 and nome <> 'Mestre Representante';
update niveis set nome = 'Quadro de Mestre' where id = 2 and nome <> 'Quadro de Mestre';
update niveis set nome = 'Corpo do Conselho' where id = 3 and nome <> 'Corpo do Conselho';
update niveis set nome = 'Irmandade' where id = 4 and nome <> 'Irmandade';

-- o perfil que administra não aceita restrição
update niveis set tipos_ocultos = '{}' where tipo = 'edicao' and tipos_ocultos <> '{}';
alter table niveis drop constraint if exists niveis_edicao_sem_restricao;
alter table niveis add constraint niveis_edicao_sem_restricao
  check (tipo <> 'edicao' or (tipos_ocultos = '{}' and horizonte_meses is null));

-- pelo app só se mudam os parâmetros: nome e tipo do perfil são fixos
revoke update on niveis from authenticated;
grant update (horizonte_meses, ve_nao_confirmados, tipos_ocultos) on niveis to authenticated;

-- ---------- 3 e 4. grau e administrador ----------
create or replace function nivel_do_grau(p_grau text) returns smallint language sql immutable as $$
  select (case p_grau
    when 'mestre_representante' then 1
    when 'quadro_de_mestre' then 2
    when 'corpo_do_conselho' then 3
    when 'corpo_instrutivo' then 4
    when 'quadro_de_socios' then 4
  end)::smallint
$$;

alter table usuarios add column if not exists grau text;
alter table usuarios drop constraint if exists usuarios_grau_valido;
alter table usuarios add constraint usuarios_grau_valido check (grau is null or grau in
  ('mestre_representante', 'quadro_de_mestre', 'corpo_do_conselho', 'corpo_instrutivo', 'quadro_de_socios'));

-- Só na primeira vez (quando a coluna nasce): quem era do nível de edição vira administrador. Reaplicar a migração
-- não devolve o acesso de administrador a quem o perdeu depois.
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'usuarios' and column_name = 'admin') then
    alter table usuarios add column admin boolean not null default false;
    update usuarios set admin = true where nivel_id = 1;
  end if;
end $$;

create or replace function sou_editor() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select n.tipo = 'edicao' or u.admin from usuarios u join niveis n on n.id = u.nivel_id
    where u.id = auth.uid() and u.ativo), false)
$$;

-- Antes de gravar um usuário: o perfil acompanha o grau, e o calendário não fica sem administrador.
create or replace function usuarios_grau_e_admin() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_administra boolean;
  v_administrava boolean;
begin
  -- pela API só o administrador altera outra pessoa (a política já barra; aqui é a segunda tranca)
  if tg_op = 'UPDATE' and auth.uid() is not null and not sou_editor() then
    raise exception 'Só o administrador pode alterar usuários.';
  end if;

  if new.grau is not null then
    new.nivel_id := nivel_do_grau(new.grau);
  elsif tg_op = 'UPDATE' and old.grau is null and old.nivel_id = 1 and new.nivel_id <> 1 and new.admin = old.admin then
    -- o app anterior troca o perfil direto (só de quem não tem grau): tirar do perfil que administra tira o acesso
    new.admin := false;
  elsif new.nivel_id = 1 then
    -- sem grau e no perfil que administra (quem já existia): é administrador. Para tirar, informe o grau antes.
    if tg_op = 'UPDATE' and old.admin and not new.admin and old.nivel_id = 1 and old.grau is null then
      raise exception 'Informe o grau desta pessoa antes de tirar o acesso de administrador.';
    end if;
    new.admin := true;
  end if;

  if tg_op = 'UPDATE' then
    v_administra := new.ativo and (new.admin or new.nivel_id = 1);
    v_administrava := old.ativo and (old.admin or old.nivel_id = 1);
    if v_administrava and not v_administra then
      -- um de cada vez: dois administradores tirando o acesso um do outro ao mesmo tempo não zeram a lista
      perform pg_advisory_xact_lock(hashtext('usuarios_ultimo_admin'));
      if not exists (select 1 from usuarios u
                     where u.id <> new.id and u.ativo and (u.admin or u.nivel_id = 1)) then
        raise exception 'O calendário não pode ficar sem nenhum administrador ativo. Dê o acesso de administrador a outra pessoa antes.';
      end if;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists usuarios_grau_e_admin on usuarios;
create trigger usuarios_grau_e_admin before insert or update on usuarios
  for each row execute function usuarios_grau_e_admin();

-- ---------- 6. convites ----------
alter table convites alter column nivel_id drop not null;
alter table convites add column if not exists grau_fixo text;
alter table convites drop constraint if exists convites_grau_fixo_valido;
alter table convites add constraint convites_grau_fixo_valido
  check (grau_fixo is null or grau_fixo = 'mestre_representante');

-- o link do Mestre Representante vale para 1 pessoa e por 24 h (era a regra do convite de Edição)
create or replace function convites_normalizar() returns trigger language plpgsql as $$
begin
  if new.grau_fixo = 'mestre_representante' then
    new.nivel_id := 1;
    new.max_usos := 1;
    new.expira_em := least(new.expira_em, now() + interval '24 hours');
  else
    -- link geral: o perfil vem do grau que a pessoa escolhe, não do convite
    new.nivel_id := null;
  end if;
  if new.criado_por is null then
    new.criado_por := (select id from usuarios where id = auth.uid());
  end if;
  return new;
end $$;

-- A resposta ganha `grau_fixo` e `geral`, então a função é recriada (mudar as colunas da resposta exige isso).
-- `nivel_nome` continua para o app anterior: só vem preenchido no link do Mestre Representante.
drop function if exists verificar_convite(text);
create function verificar_convite(p_token text)
returns table (valido boolean, motivo text, nivel_nome text, grau_fixo text, geral boolean)
language plpgsql stable security definer set search_path = public as $$
declare c convites; v_motivo text;
begin
  select * into c from convites where token = p_token;
  if not found then
    return query select false, 'inexistente'::text, null::text, null::text, null::boolean;
    return;
  end if;
  v_motivo := motivo_convite(c);
  return query select v_motivo = 'ok', v_motivo,
    (select n.nome from niveis n where n.id = nivel_do_grau(c.grau_fixo)), c.grau_fixo, c.grau_fixo is null;
end $$;
revoke all on function verificar_convite(text) from public;
grant execute on function verificar_convite(text) to anon, authenticated, service_role;

create or replace function ao_criar_usuario() returns trigger language plpgsql security definer set search_path = public as $$
declare
  c convites;
  v_token text := new.raw_user_meta_data ->> 'convite_token';
  v_nome text := trim(coalesce(new.raw_user_meta_data ->> 'nome', ''));
  v_grau text := nullif(trim(coalesce(new.raw_user_meta_data ->> 'grau', '')), '');
begin
  if v_token is null then raise exception 'CONVITE_OBRIGATORIO'; end if;
  select * into c from convites where token = v_token for update;
  if not found then raise exception 'CONVITE_INEXISTENTE'; end if;
  if motivo_convite(c) <> 'ok' then raise exception 'CONVITE_%', upper(motivo_convite(c)); end if;
  if v_nome = '' then raise exception 'NOME_OBRIGATORIO'; end if;
  if c.grau_fixo is not null then
    -- link do Mestre Representante: vale o grau do link, seja o que for que o cadastro mandou
    v_grau := c.grau_fixo;
  elsif v_grau is null then
    raise exception 'GRAU_OBRIGATORIO';
  elsif v_grau not in ('quadro_de_mestre', 'corpo_do_conselho', 'corpo_instrutivo', 'quadro_de_socios') then
    -- link geral: Mestre Representante (ou um grau que não existe) é recusado
    raise exception 'GRAU_NAO_PERMITIDO';
  end if;
  insert into usuarios (id, nome, email, grau, nivel_id, convite_id)
    values (new.id, v_nome, new.email, v_grau, nivel_do_grau(v_grau), c.id);
  update convites set usos = usos + 1 where id = c.id;
  return new;
end $$;

-- ---------- 7. leitura de registros ----------
drop policy if exists registros_ler on registros;
create policy registros_ler on registros for select to authenticated using (
  sou_editor() or exists (
    select 1 from usuarios u join niveis n on n.id = u.nivel_id
    where u.id = auth.uid() and u.ativo
      and (n.horizonte_meses is null
           or registros.data <= (hoje_brasil() + make_interval(months => n.horizonte_meses))::date)
      and (registros.status is null
           or registros.status = 'confirmado'
           or (registros.status = 'pendente' and n.ve_nao_confirmados))
      and not (registros.tipo_id = any (n.tipos_ocultos))
  )
);

-- ---------- versão ----------
insert into app_config (chave, valor) values ('versao_banco', '30')
  on conflict (chave) do update set valor = excluded.valor;
