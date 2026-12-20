-- Decisões do núcleo em 20/12/2026, garantidas também no banco (e não só na tela):
-- 1. "Uma sessão por dia" vale para todos: a premissa não pode ser desligada, trocada de modelo nem excluída.
-- 2. Feriados, luas, datas comemorativas e aniversários (origem 'calculado') não são editáveis. A rotina
--    "Gerar informações" só atualiza título e data; excluir continua permitido (aniversário que saiu do cadastro).

create or replace function premissas_uma_sessao_fixa() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.modelo = 'uma_sessao_por_dia' then
      raise exception 'A premissa "Uma sessão por dia" vale sempre e não pode ser excluída.';
    end if;
    return old;
  end if;
  if old.modelo = 'uma_sessao_por_dia' and (new.ativa is not true or new.modelo <> old.modelo) then
    raise exception 'A premissa "Uma sessão por dia" vale sempre e não pode ser desligada.';
  end if;
  return new;
end $$;

drop trigger if exists premissas_uma_sessao_fixa on premissas;
create trigger premissas_uma_sessao_fixa before update or delete on premissas
  for each row execute function premissas_uma_sessao_fixa();

create or replace function registros_calculados_so_leitura() returns trigger language plpgsql as $$
begin
  if old.origem = 'calculado' and (
    new.tipo_id is distinct from old.tipo_id or new.hora is distinct from old.hora
    or new.descricao is distinct from old.descricao or new.origem is distinct from old.origem
    or new.chave_geracao is distinct from old.chave_geracao or new.status is distinct from old.status
    or new.premissa_id is distinct from old.premissa_id or new.lote_id is distinct from old.lote_id
  ) then
    raise exception 'Feriados, luas, datas comemorativas e aniversários são calculados pelo app e não podem ser editados.';
  end if;
  return new;
end $$;

-- o nome começa com "registros_c", antes de "registros_normalizar": os gatilhos BEFORE rodam em ordem alfabética,
-- então a comparação vê o status como veio do cliente
drop trigger if exists registros_calculados_so_leitura on registros;
create trigger registros_calculados_so_leitura before update on registros
  for each row execute function registros_calculados_so_leitura();
