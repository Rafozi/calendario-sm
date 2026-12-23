-- Data gerada (23/12/2026): a data que o Gerar calculou para cada sugestão fica guardada à parte.
-- Pode ser aplicada mais de uma vez.
--
-- Por quê: ao mudar um registro de dia (arrastar, "Mudar de dia", "Sugerir outro dia", formulário), o app passou a
-- acertar a data citada dentro da descrição ("Sessão Instrutiva em dom, 14/03: …" vira "… em sáb, 20/03: …").
-- Era lendo essa data no começo da descrição que o Refazer sabia avisar "você mudou esta sugestão de dia". Com a
-- descrição acompanhando a data, esse sinal sumiria. Agora o sinal é uma coluna de verdade.
--
-- O que faz:
-- 1. registros.data_gerada (date, pode ser nula): a data que o Gerar calculou ao criar a sugestão.
-- 2. Gatilho: numa gravação vinda do app (papel authenticated), a sugestão do Gerar nasce com data_gerada = data, e
--    nenhuma alteração muda data_gerada (mover não muda; mandar outro valor pela API é ignorado). Registro que não
--    é do Gerar nasce com data_gerada nula. O service_role (backup, restauração, testes) e as migrações gravam o
--    que quiserem.
-- 3. Preenche os registros do Gerar que já existem: pela data inteira da chave (`<tipo>:2027-03-06`); senão pelo
--    começo do motivo que o Gerar escreve na descrição ("… em dom, 14/03: …") com o ano da chave; senão fica nula
--    (o app então usa o método antigo, e diz "não dá para saber" quando não consegue).
--    Efeito colateral: esses registros ganham uma `atualizado_em` nova (só na primeira aplicação).
--
-- Não mexe em versao_minima: o app anterior não lê nem grava a coluna (o gatilho preenche por ele) e segue igual.

alter table registros add column if not exists data_gerada date;

comment on column registros.data_gerada is
  'Data que o Gerar calculou ao criar a sugestão. Mover o registro não muda. Nula em quem não veio do Gerar.';

-- ---------- gatilho ----------
create or replace function registros_data_gerada() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.data_gerada := case when new.origem = 'motor' and new.chave_geracao is not null then new.data else null end;
    else
      new.data_gerada := old.data_gerada;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists registros_data_gerada on registros;
create trigger registros_data_gerada before insert or update on registros
  for each row execute function registros_data_gerada();

-- ---------- registros que já existem ----------
-- texto 'aaaa-mm-dd' para data; nulo se não for uma data de verdade (ex.: 31/02)
create or replace function data_ou_nula(p text) returns date language plpgsql immutable as $$
begin
  return p::date;
exception when others then
  return null;
end $$;

update registros r set data_gerada = c.calculada
from (
  select id, coalesce(
    -- chave com a data inteira: <tipo>:2027-03-06
    data_ou_nula(substring(chave_geracao from ':(\d{4}-\d{2}-\d{2})$')),
    -- começo do motivo, "Sessão Instrutiva em dom, 14/03: …", com o ano da chave (igual a `dataCalculada` no app)
    case when ano_da_chave(chave_geracao) is not null then data_ou_nula(
      ano_da_chave(chave_geracao)::text
      || '-' || (regexp_match(descricao, '^[^:]* em (?:[^\s,:]+, )?(\d{2})/(\d{2}):'))[2]
      || '-' || (regexp_match(descricao, '^[^:]* em (?:[^\s,:]+, )?(\d{2})/(\d{2}):'))[1])
    end
  ) as calculada
  from registros
  where origem = 'motor' and chave_geracao is not null and data_gerada is null
) c
where r.id = c.id and c.calculada is not null;

drop function if exists data_ou_nula(text);

-- ---------- versão ----------
insert into app_config (chave, valor) values ('versao_banco', '29')
  on conflict (chave) do update set valor = excluded.valor;
