-- Escala e Transmissão no mesmo dia (pedido do dono em 23/12/2026). Pode ser aplicada mais de uma vez.
--
-- Regra nova: quando a Transmissão da Assistência cai num dia de Sessão de Escala, ficam DOIS registros no dia, a
-- Escala confirmada e a Transmissão a confirmar. Quando o administrador confirma a Transmissão, as duas viram um
-- registro só, "Sessão de Escala com Transmissão da Assistência". Antes, o Gerar trocava a Escala pela Transmissão.
--
-- O que faz:
-- 1. Gatilho em registros: ao confirmar (ou criar confirmado, ou mover já confirmado) um registro de um tipo que
--    deriva de outro por uma premissa "proximidade" ativa (Transmissão deriva da Escala), se o dia tem um registro
--    do tipo de origem valendo, esse registro é apagado e o confirmado ganha o nome combinado (só se o título ainda
--    era o nome do tipo). Desfazer a confirmação (voltar para "a confirmar") faz o contrário: o título volta a ser o
--    nome do tipo e a Escala do dia volta, confirmada.
-- 2. Acerta o que já existe: a Transmissão a confirmar que estava com o nome combinado volta para o nome dela, e a
--    Transmissão a confirmar num 1º ou 3º sábado sem Escala ganha a Escala confirmada do dia.

-- ---------- 1. gatilho ----------
create or replace function registros_juntar_derivado() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_origem uuid; v_nome text; v_nome_origem text; v_combinado text; v_premissa uuid;
begin
  if new.status is distinct from 'confirmado' and not (tg_op = 'UPDATE' and old.status = 'confirmado') then
    return new;
  end if;
  select (p.parametros ->> 'tipoOrigemId')::uuid into v_origem
  from premissas p
  where p.ativa and p.modelo = 'proximidade_alvo' and p.tipo_alvo_id = new.tipo_id
    and p.parametros ->> 'tipoOrigemId' ~ '^[0-9a-f-]{36}$'
  order by p.ordem, p.id limit 1;
  if v_origem is null then return new; end if;
  select nome into v_nome from tipos_registro where id = new.tipo_id;
  select nome into v_nome_origem from tipos_registro where id = v_origem;
  if v_nome is null or v_nome_origem is null then return new; end if;
  v_combinado := v_nome_origem || ' com ' || v_nome;

  if new.status = 'confirmado' then
    -- confirmou agora, nasceu confirmado ou mudou de dia já confirmado: junta com a de origem que estiver no dia
    if tg_op = 'INSERT' or old.status is distinct from 'confirmado' or old.data <> new.data then
      delete from registros
      where tipo_id = v_origem and data = new.data and status in ('pendente', 'confirmado') and id <> new.id;
      if found and new.titulo = v_nome then new.titulo := v_combinado; end if;
    end if;
  elsif new.status = 'pendente' and new.titulo = v_combinado then
    -- desfez a confirmação de uma sessão junta: voltam as duas
    new.titulo := v_nome;
    if not exists (select 1 from registros
                   where tipo_id = v_origem and data = new.data and status in ('pendente', 'confirmado')) then
      select id into v_premissa from premissas
      where ativa and modelo = 'recorrencia_mensal' and tipo_alvo_id = v_origem order by ordem, id limit 1;
      insert into registros (tipo_id, data, titulo, descricao, status, origem, premissa_id, chave_geracao, data_gerada)
      values (v_origem, new.data, v_nome_origem, v_nome_origem || ': volta ao desfazer a confirmação da ' || v_nome || '.',
              'confirmado', 'motor', v_premissa, v_origem::text || ':' || new.data::text, new.data)
      on conflict (chave_geracao) do update set status = 'confirmado';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists registros_juntar_derivado on registros;
create trigger registros_juntar_derivado before insert or update on registros
  for each row execute function registros_juntar_derivado();

-- ---------- 2. o que já existe ----------
update registros r
set titulo = t.nome
from tipos_registro t
where t.id = r.tipo_id and t.nome = 'Transmissão da Assistência'
  and r.status = 'pendente' and r.titulo = 'Sessão de Escala com Transmissão da Assistência';

insert into registros (tipo_id, data, titulo, descricao, status, origem, premissa_id, chave_geracao, data_gerada)
select e.id, r.data, e.nome,
  e.nome || ': ' || ((extract(day from r.data)::int - 1) / 7 + 1) || 'º sábado de '
    || (array['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'])[extract(month from r.data)::int]
    || '.',
  'confirmado', 'motor',
  (select p.id from premissas p where p.ativa and p.modelo = 'recorrencia_mensal' and p.tipo_alvo_id = e.id order by p.ordem, p.id limit 1),
  e.id::text || ':' || r.data::text, r.data
from registros r
join tipos_registro t on t.id = r.tipo_id and t.nome = 'Transmissão da Assistência'
join tipos_registro e on e.nome = 'Sessão de Escala'
where r.status = 'pendente'
  and extract(dow from r.data) = 6
  and (extract(day from r.data)::int - 1) / 7 + 1 in (1, 3)
  and not exists (select 1 from registros x where x.tipo_id = e.id and x.data = r.data and x.status in ('pendente', 'confirmado'))
on conflict (chave_geracao) do update set status = 'confirmado';

-- ---------- versão ----------
insert into app_config (chave, valor) values ('versao_banco', '32')
  on conflict (chave) do update set valor = excluded.valor;
