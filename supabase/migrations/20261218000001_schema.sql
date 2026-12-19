create type tipo_nivel as enum ('edicao', 'visualizacao');
create type categoria_registro as enum ('evento', 'informacao');
create type status_registro as enum ('pendente', 'confirmado', 'descartado');
create type origem_registro as enum ('manual', 'motor', 'calculado', 'regional');

create table niveis (
  id smallint primary key,
  nome text not null unique,
  tipo tipo_nivel not null,
  horizonte_meses int check (horizonte_meses is null or horizonte_meses >= 0),
  ve_nao_confirmados boolean not null default false
);
insert into niveis values
  (1, 'Edição', 'edicao', null, true),
  (2, 'Visualização Total', 'visualizacao', null, false),
  (3, 'Visualização Parcial 1', 'visualizacao', 3, false),
  (4, 'Visualização Parcial 2', 'visualizacao', 1, false);

create table convites (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  nivel_id smallint not null references niveis(id),
  expira_em timestamptz not null default now() + interval '7 days',
  max_usos int check (max_usos is null or max_usos > 0),
  usos int not null default 0,
  revogado boolean not null default false,
  criado_por uuid,
  criado_em timestamptz not null default now()
);

create table usuarios (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  email text not null,
  nivel_id smallint not null references niveis(id),
  convite_id uuid references convites(id) on delete set null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
alter table convites add constraint convites_criado_por_fk
  foreign key (criado_por) references usuarios(id) on delete set null;

create table tipos_registro (
  id uuid primary key default gen_random_uuid(),
  codigo text unique,
  nome text not null unique,
  categoria categoria_registro not null,
  cor text not null check (cor ~ '^#[0-9a-fA-F]{6}$'),
  e_sessao boolean not null default false,
  check (categoria = 'evento' or e_sessao = false)
);
insert into tipos_registro (codigo, nome, categoria, cor, e_sessao) values
  (null, 'Sessão de Escala', 'evento', '#2563eb', true),
  (null, 'Transmissão da Assistência', 'evento', '#0891b2', true),
  (null, 'Sessão de Escala Anual', 'evento', '#b91c1c', true),
  (null, 'Sessão de Casal', 'evento', '#db2777', true),
  (null, 'Sessão Instrutiva', 'evento', '#16a34a', true),
  (null, 'Sessão de Caráter Instrutivo', 'evento', '#15803d', true),
  (null, 'Sessão da Direção', 'evento', '#ea580c', true),
  (null, 'Sessão do Quadrimestre', 'evento', '#ca8a04', true),
  (null, 'Sessão Extra (irmandade)', 'evento', '#4f46e5', true),
  (null, 'Casamento', 'evento', '#be185d', false),
  ('regional', 'Regional', 'evento', '#7c3aed', false),
  ('lua', 'Fase da Lua', 'informacao', '#64748b', false),
  ('feriado', 'Feriado', 'informacao', '#dc2626', false),
  ('comemorativa', 'Data Comemorativa', 'informacao', '#f59e0b', false),
  ('aniversario', 'Aniversário de Mestre', 'informacao', '#0d9488', false);

create table registros (
  id uuid primary key default gen_random_uuid(),
  tipo_id uuid not null references tipos_registro(id) on delete restrict,
  data date not null,
  hora time,
  titulo text not null check (length(trim(titulo)) > 0),
  descricao text,
  status status_registro,
  origem origem_registro not null default 'manual',
  premissa_id uuid,
  lote_id uuid,
  chave_geracao text unique,
  criado_por uuid default auth.uid(),
  atualizado_em timestamptz not null default now()
);
create index registros_data_idx on registros (data);

create function registros_normalizar() returns trigger language plpgsql as $$
declare v_categoria categoria_registro;
begin
  select categoria into v_categoria from tipos_registro where id = new.tipo_id;
  if v_categoria = 'informacao' then
    new.status := null;
  elsif new.status is null then
    new.status := 'confirmado';
  end if;
  if tg_op = 'UPDATE' then
    new.atualizado_em := now();
  end if;
  return new;
end $$;
create trigger registros_normalizar before insert or update on registros
  for each row execute function registros_normalizar();

create table aniversarios (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  dia smallint not null check (dia between 1 and 31),
  mes smallint not null check (mes between 1 and 12)
);
