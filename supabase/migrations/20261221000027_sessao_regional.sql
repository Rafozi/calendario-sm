-- Sessão Regional (22/12/2026): terceiro tipo da região, ao lado do evento e da informação. Pode ser aplicada mais de uma vez.
-- 1. Tipo novo "Sessão Regional" (código regional_sessao, categoria evento, e_sessao = false): é sessão da região, não do
--    núcleo. Por isso não conta para as regras de sessão do núcleo (uma por dia, dia livre, intervalos). Para a premissa
--    "evento regional no mesmo dia de uma sessão" vale como evento regional: gera alerta e o Gerar evita o dia.
-- 2. importar_regional aceita o jeito "sessao": grava com este tipo, confirmado, origem regional.
--
-- Não mexe em versao_minima: o app anterior mostra o tipo novo como qualquer outro tipo de evento e continua certo
-- (registro de origem regional já gerava o alerta e já era evitado pelo Gerar).

-- ---------- 1. tipo "Sessão Regional" ----------
-- se alguém já criou à mão um tipo de evento com este nome, ele passa a ser o do código (e deixa de contar como sessão do núcleo)
update tipos_registro set codigo = 'regional_sessao', e_sessao = false
  where nome = 'Sessão Regional' and codigo is null and categoria = 'evento'
    and not exists (select 1 from tipos_registro where codigo = 'regional_sessao');
insert into tipos_registro (codigo, nome, categoria, cor, e_sessao)
  select 'regional_sessao', 'Sessão Regional', 'evento', '#5a1ea6', false
  where not exists (select 1 from tipos_registro where codigo = 'regional_sessao')
  on conflict do nothing;

-- ---------- 2. importar_regional com o jeito "sessao" ----------
-- Igual à da migração 26, com o terceiro jeito.
-- p_linhas: [{ "data": "2027-03-05", "hora": "19:30" | null, "titulo": "…", "descricao": "…" | null,
--              "jeito": "evento" | "sessao" | "informacao" }, …]
create or replace function importar_regional(p_arquivo text, p_mapeamento jsonb, p_linhas jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  v_evento uuid; v_info uuid; v_sessao uuid; v_lote uuid; v_total int; v_gravados int;
begin
  if current_user = 'authenticated' and not sou_editor() then raise exception 'Só o nível Edição pode importar o calendário regional.'; end if;
  if p_linhas is null or jsonb_typeof(p_linhas) <> 'array' then raise exception 'Planilha inválida.'; end if;
  v_total := jsonb_array_length(p_linhas);
  if v_total = 0 then raise exception 'Nenhuma linha para gravar.'; end if;
  if v_total > 2000 then raise exception 'Planilha grande demais: no máximo 2000 linhas por vez.'; end if;
  if exists (select 1 from jsonb_array_elements(p_linhas) as l(x)
      where coalesce(l.x->>'jeito', '') not in ('evento', 'sessao', 'informacao')
         or l.x->>'data' is null or length(trim(coalesce(l.x->>'titulo', ''))) = 0) then
    raise exception 'Há linha sem data, sem título ou sem jeito (evento, sessão ou informação). Nada foi gravado.';
  end if;
  select id into v_evento from tipos_registro where codigo = 'regional';
  select id into v_info from tipos_registro where codigo = 'regional_info';
  select id into v_sessao from tipos_registro where codigo = 'regional_sessao';
  if v_evento is null or v_info is null or v_sessao is null then raise exception 'Os tipos regionais não estão cadastrados.'; end if;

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
  select case n.jeito when 'evento' then v_evento when 'sessao' then v_sessao else v_info end, n.data, n.hora, n.titulo, n.descricao,
    case when n.jeito in ('evento', 'sessao') then 'confirmado'::status_registro end, 'regional', v_lote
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

revoke execute on function importar_regional(text, jsonb, jsonb) from public, anon;
grant execute on function importar_regional(text, jsonb, jsonb) to authenticated, service_role;

-- ---------- versão ----------
insert into app_config (chave, valor) values ('versao_banco', '27')
  on conflict (chave) do update set valor = excluded.valor;
