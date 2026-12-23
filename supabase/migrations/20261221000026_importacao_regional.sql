-- Fase 5 (22/12/2026): importar o calendário regional por planilha. Pode ser aplicada mais de uma vez.
-- 1. Tipo novo "Informação Regional" (código regional_info, categoria informação): aniversários de núcleos e avisos.
--    Aparece no dia, nunca gera alerta e não ocupa o dia. O "evento regional" continua sendo o tipo de código regional.
-- 2. Modelo de premissa novo, evento_regional: sessão do núcleo no mesmo dia de um evento regional vira alerta, e o
--    Gerar evita sugerir sessão nesses dias. Uma só no cadastro; pode ser desligada, não pode ser excluída.
-- 3. Tabela lotes_importacao: cada planilha gravada é um lote; registros.lote_id aponta para ele.
-- 4. Funções importar_regional (grava lote e registros de uma vez só) e desfazer_lote_importacao.
--
-- Um app publicado antes não conhece o modelo evento_regional (já quebrou a tela de Premissas uma vez). Por isso esta
-- migração sobe versao_minima para 26: o app antigo pede para atualizar e não gera.

-- ---------- 1. tipo "Informação Regional" ----------
-- se alguém já criou à mão um tipo de informação com este nome, ele passa a ser o do código
update tipos_registro set codigo = 'regional_info'
  where nome = 'Informação Regional' and codigo is null and categoria = 'informacao'
    and not exists (select 1 from tipos_registro where codigo = 'regional_info');
insert into tipos_registro (codigo, nome, categoria, cor, e_sessao)
  select 'regional_info', 'Informação Regional', 'informacao', '#7c3aed', false
  where not exists (select 1 from tipos_registro where codigo = 'regional_info')
  on conflict do nothing;

-- ---------- 2. premissa "evento regional no mesmo dia de uma sessão" ----------
alter table premissas drop constraint if exists premissas_modelo_check;
alter table premissas add constraint premissas_modelo_check check (modelo in ('recorrencia_mensal', 'data_fixa_anual',
  'intervalo', 'dia_semana', 'condicao_livre', 'frequencia_minima', 'janela_primeira', 'ordem_primeiras',
  'proximidade_alvo', 'excecao_limitada', 'uma_sessao_por_dia', 'suspensao_perto', 'evento_regional'));

-- só uma no cadastro: duas dariam o mesmo alerta em dobro
create unique index if not exists premissas_evento_regional_unica on premissas (modelo) where modelo = 'evento_regional';

insert into premissas (ordem, modelo, tipo_alvo_id, parametros, forca, descricao)
select 6, 'evento_regional', null, '{}'::jsonb, 'obrigatoria',
  'Evento regional no mesmo dia de uma sessão do núcleo: vira alerta, e o Gerar evita sugerir sessão nesse dia.'
where not exists (select 1 from premissas where modelo = 'evento_regional');

-- As duas regras gerais (uma sessão por dia, evento regional) continuam editáveis (ligar/desligar, força, descrição),
-- mas não mudam de modelo nem são excluídas.
create or replace function premissas_uma_sessao_fixa() returns trigger language plpgsql as $$
declare
  v_nome text := case old.modelo
    when 'uma_sessao_por_dia' then 'Uma sessão por dia'
    when 'evento_regional' then 'Evento regional no mesmo dia de uma sessão'
  end;
begin
  if tg_op = 'DELETE' then
    if v_nome is not null then
      raise exception 'A premissa "%" não pode ser excluída. Se quiser, desligue-a.', v_nome;
    end if;
    return old;
  end if;
  if v_nome is not null and new.modelo is distinct from old.modelo then
    raise exception 'A premissa "%" não pode mudar de modelo. Se quiser, desligue-a.', v_nome;
  end if;
  return new;
end $$;

drop trigger if exists premissas_uma_sessao_fixa on premissas;
create trigger premissas_uma_sessao_fixa before update or delete on premissas
  for each row execute function premissas_uma_sessao_fixa();

-- ---------- 3. lotes de importação ----------
create table if not exists lotes_importacao (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  criado_por uuid default auth.uid() references usuarios(id) on delete set null,
  arquivo_nome text not null check (char_length(arquivo_nome) between 1 and 200),
  mapeamento jsonb not null default '{}'::jsonb,
  quantidade int not null default 0 check (quantidade >= 0)
);
create index if not exists lotes_importacao_criado_em_idx on lotes_importacao (criado_em desc);

alter table lotes_importacao enable row level security;

-- leitura: quem lê registros (qualquer conta ativa); escrita: só o nível Edição
drop policy if exists lotes_importacao_ler on lotes_importacao;
create policy lotes_importacao_ler on lotes_importacao for select to authenticated using (
  sou_editor() or exists (select 1 from usuarios u where u.id = auth.uid() and u.ativo));
drop policy if exists lotes_importacao_inserir on lotes_importacao;
create policy lotes_importacao_inserir on lotes_importacao for insert to authenticated with check (sou_editor());
drop policy if exists lotes_importacao_atualizar on lotes_importacao;
create policy lotes_importacao_atualizar on lotes_importacao for update to authenticated
  using (sou_editor()) with check (sou_editor());
drop policy if exists lotes_importacao_excluir on lotes_importacao;
create policy lotes_importacao_excluir on lotes_importacao for delete to authenticated using (sou_editor());

revoke all on lotes_importacao from anon;
grant select, insert, update, delete on lotes_importacao to authenticated;
grant all on lotes_importacao to service_role;

-- registros.lote_id existe desde a migração 1, sem dono. Agora aponta para o lote; apagar o lote apaga os registros dele.
update registros set lote_id = null
  where lote_id is not null and not exists (select 1 from lotes_importacao l where l.id = registros.lote_id);
alter table registros drop constraint if exists registros_lote_id_fkey;
alter table registros add constraint registros_lote_id_fkey
  foreign key (lote_id) references lotes_importacao(id) on delete cascade;
create index if not exists registros_lote_id_idx on registros (lote_id) where lote_id is not null;

-- ---------- 4. funções ----------
-- Título para comparar duplicados: sem acento, sem maiúsculas e sem espaços. Igual a `tituloNormalizado` em
-- src/dominio/importacao.ts ("N. Samaúma" e "n.samauma" são o mesmo título).
create or replace function titulo_normalizado(t text) returns text language sql immutable as $$
  select regexp_replace(lower(regexp_replace(normalize(coalesce(t, ''), NFD), '[\u0300-\u036f]', '', 'g')), '[\s\u00a0]+', '', 'g')
$$;

-- Grava a planilha: um lote e os registros dele, tudo ou nada (uma linha recusada desfaz o lote inteiro).
-- p_linhas: [{ "data": "2027-03-05", "hora": "19:30" | null, "titulo": "…", "descricao": "…" | null,
--              "jeito": "evento" | "informacao" }, …]
-- Linha que já existe (mesma data e mesmo título normalizado, origem regional), ou repetida dentro do pedido, é pulada.
-- Devolve { "lote_id": uuid | null, "gravados": n, "pulados": n }. Sem nada novo, não cria lote.
-- Roda com as permissões de quem chama: a RLS continua valendo (só o nível Edição grava).
create or replace function importar_regional(p_arquivo text, p_mapeamento jsonb, p_linhas jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  v_evento uuid; v_info uuid; v_lote uuid; v_total int; v_gravados int;
begin
  if current_user = 'authenticated' and not sou_editor() then raise exception 'Só o nível Edição pode importar o calendário regional.'; end if;
  if p_linhas is null or jsonb_typeof(p_linhas) <> 'array' then raise exception 'Planilha inválida.'; end if;
  v_total := jsonb_array_length(p_linhas);
  if v_total = 0 then raise exception 'Nenhuma linha para gravar.'; end if;
  if v_total > 2000 then raise exception 'Planilha grande demais: no máximo 2000 linhas por vez.'; end if;
  if exists (select 1 from jsonb_array_elements(p_linhas) as l(x)
      where coalesce(l.x->>'jeito', '') not in ('evento', 'informacao')
         or l.x->>'data' is null or length(trim(coalesce(l.x->>'titulo', ''))) = 0) then
    raise exception 'Há linha sem data, sem título ou sem jeito (evento ou informação). Nada foi gravado.';
  end if;
  select id into v_evento from tipos_registro where codigo = 'regional';
  select id into v_info from tipos_registro where codigo = 'regional_info';
  if v_evento is null or v_info is null then raise exception 'Os tipos regionais não estão cadastrados.'; end if;

  insert into lotes_importacao (arquivo_nome, mapeamento, quantidade)
    values (left(coalesce(nullif(trim(p_arquivo), ''), 'planilha'), 200), coalesce(p_mapeamento, '{}'::jsonb), 0)
    returning id into v_lote;

  with linhas as (
    select l.data, l.hora, trim(l.titulo) as titulo, nullif(trim(l.descricao), '') as descricao, l.jeito,
      row_number() over (partition by l.data, titulo_normalizado(l.titulo) order by l.ordem) as repeticao
    from rows from (jsonb_to_recordset(p_linhas) as (data date, hora time, titulo text, descricao text, jeito text))
      with ordinality as l(data, hora, titulo, descricao, jeito, ordem)
  )
  insert into registros (tipo_id, data, hora, titulo, descricao, status, origem, lote_id)
  select case when n.jeito = 'evento' then v_evento else v_info end, n.data, n.hora, n.titulo, n.descricao,
    case when n.jeito = 'evento' then 'confirmado'::status_registro end, 'regional', v_lote
  from linhas n
  where n.repeticao = 1
    and not exists (select 1 from registros r where r.origem = 'regional' and r.data = n.data
      and titulo_normalizado(r.titulo) = titulo_normalizado(n.titulo));
  get diagnostics v_gravados = row_count;

  if v_gravados = 0 then
    delete from lotes_importacao where id = v_lote;
    return jsonb_build_object('lote_id', null, 'gravados', 0, 'pulados', v_total);
  end if;
  update lotes_importacao set quantidade = v_gravados where id = v_lote;
  return jsonb_build_object('lote_id', v_lote, 'gravados', v_gravados, 'pulados', v_total - v_gravados);
end $$;

-- "Desfazer lote": apaga os registros do lote (inclusive os editados à mão depois) e o lote. Devolve quantos registros.
create or replace function desfazer_lote_importacao(p_lote uuid) returns int
language plpgsql set search_path = public as $$
declare v_apagados int;
begin
  if current_user = 'authenticated' and not sou_editor() then raise exception 'Só o nível Edição pode desfazer uma importação.'; end if;
  if not exists (select 1 from lotes_importacao where id = p_lote) then raise exception 'Este lote não existe mais.'; end if;
  delete from registros where lote_id = p_lote;
  get diagnostics v_apagados = row_count;
  delete from lotes_importacao where id = p_lote;
  return v_apagados;
end $$;

revoke execute on function importar_regional(text, jsonb, jsonb) from public, anon;
revoke execute on function desfazer_lote_importacao(uuid) from public, anon;
grant execute on function importar_regional(text, jsonb, jsonb) to authenticated, service_role;
grant execute on function desfazer_lote_importacao(uuid) to authenticated, service_role;
grant execute on function titulo_normalizado(text) to authenticated, service_role;

-- ---------- versão ----------
insert into app_config (chave, valor) values ('versao_minima', '26')
  on conflict (chave) do update set valor = excluded.valor;

insert into app_config (chave, valor) values ('versao_banco', '26')
  on conflict (chave) do update set valor = excluded.valor;
