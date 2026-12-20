-- Decisões do núcleo em 20/12/2026:
-- 1. Uma sessão por dia vale para todas as sessões. Uma premissa geral acusa duas sessões no mesmo dia entre tipos
--    que não têm "Dia livre: o próprio dia" (Escala, Escala Anual, Casal). Escala no dia da Escala Anual: suspender a Escala.
-- 2. A Escala Anual é data fixa. Uma Escala a até 2 dias de uma Escala Anual pode ser suspensa (preferência, com botão).
-- 3. Casal: uma por semestre, no 5º sábado de um mês com 5 sábados. Se o semestre só tem um, ela nasce confirmada;
--    se tem mais, todos ficam reservados e o editor escolhe.

alter table premissas drop constraint if exists premissas_modelo_check;
alter table premissas add constraint premissas_modelo_check check (modelo in ('recorrencia_mensal', 'data_fixa_anual',
  'intervalo', 'dia_semana', 'condicao_livre', 'frequencia_minima', 'janela_primeira', 'ordem_primeiras',
  'proximidade_alvo', 'excecao_limitada', 'uma_sessao_por_dia', 'suspensao_perto'));

insert into premissas (ordem, modelo, tipo_alvo_id, parametros, forca, descricao)
select 5, 'uma_sessao_por_dia', null, '{}'::jsonb, 'obrigatoria',
  'Uma sessão por dia: duas sessões no mesmo dia viram alerta. Escala no dia da Escala Anual: suspenda a Escala.'
where not exists (select 1 from premissas where modelo = 'uma_sessao_por_dia');

insert into premissas (ordem, modelo, tipo_alvo_id, parametros, forca, descricao)
select 11, 'suspensao_perto', e.id, jsonb_build_object('tipoReferenciaId', a.id, 'dias', 2), 'preferencia',
  'Escala a até 2 dias de uma Escala Anual pode ser suspensa.'
from tipos_registro e, tipos_registro a
where e.nome = 'Sessão de Escala' and a.nome = 'Sessão de Escala Anual'
  and not exists (select 1 from premissas p where p.modelo = 'suspensao_perto' and p.tipo_alvo_id = e.id);

update premissas p set descricao =
  'Casal: no 5º sábado de um mês com 5 sábados, 1 por semestre. Se o semestre só tem um, nasce confirmada; se tem mais, todos ficam reservados para você escolher.'
from tipos_registro t
where p.tipo_alvo_id = t.id and t.nome = 'Sessão de Casal' and p.modelo = 'recorrencia_mensal'
  and (p.parametros->>'apenasReservar')::boolean is true;
