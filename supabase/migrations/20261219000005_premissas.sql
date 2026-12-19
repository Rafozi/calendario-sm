create type forca_premissa as enum ('obrigatoria', 'preferencia');

create table premissas (
  id uuid primary key default gen_random_uuid(),
  modelo text not null check (modelo in ('recorrencia_mensal', 'data_fixa_anual', 'intervalo', 'dia_semana',
    'condicao_livre', 'frequencia_minima', 'janela_primeira', 'ordem_primeiras', 'proximidade_alvo', 'excecao_limitada')),
  tipo_alvo_id uuid references tipos_registro(id) on delete cascade,
  parametros jsonb not null default '{}'::jsonb,
  forca forca_premissa not null,
  ativa boolean not null default true,
  descricao text not null check (length(trim(descricao)) > 0),
  ordem int not null default 0
);

alter table registros add constraint registros_premissa_fk
  foreign key (premissa_id) references premissas(id) on delete set null;

alter table premissas enable row level security;
create policy premissas_editor on premissas for all to authenticated using (sou_editor()) with check (sou_editor());
grant select, insert, update, delete on premissas to authenticated;
grant all on premissas to service_role;
revoke all on premissas from anon;

-- Premissas iniciais (spec §6.5). Força e parâmetros são ajustáveis depois.
with t as (
  select
    (select id from tipos_registro where nome = 'Sessão de Escala') escala,
    (select id from tipos_registro where nome = 'Transmissão da Assistência') transmissao,
    (select id from tipos_registro where nome = 'Sessão de Escala Anual') anual,
    (select id from tipos_registro where nome = 'Sessão de Casal') casal,
    (select id from tipos_registro where nome = 'Sessão Instrutiva') instrutiva,
    (select id from tipos_registro where nome = 'Sessão de Caráter Instrutivo') ci,
    (select id from tipos_registro where nome = 'Sessão da Direção') direcao,
    (select id from tipos_registro where nome = 'Sessão do Quadrimestre') quad,
    (select id from tipos_registro where nome = 'Sessão Extra (irmandade)') extra
)
insert into premissas (ordem, modelo, tipo_alvo_id, parametros, forca, descricao)
select v.ordem, v.modelo, v.tipo_alvo_id, v.parametros, v.forca::forca_premissa, v.descricao
from t, lateral (values
  (10, 'recorrencia_mensal', t.escala,
    jsonb_build_object('diaSemana', 6, 'ocorrencias', jsonb_build_array(1, 3), 'tiposAceitos', jsonb_build_array(t.transmissao)),
    'obrigatoria', 'Escala: 1º e 3º sábado de cada mês.'),
  (20, 'proximidade_alvo', t.transmissao,
    jsonb_build_object('tipoOrigemId', t.escala, 'dia', 22, 'tolerancia', 3, 'meses', jsonb_build_array(1, 3, 5, 7, 9, 11)),
    'obrigatoria', 'Transmissão da Assistência: nos meses ímpares, a Escala a até 3 dias do dia 22 vira Transmissão; sem Escala na janela, cria-se uma Transmissão extra.'),
  (30, 'data_fixa_anual', t.anual,
    jsonb_build_object('datas', jsonb_build_array(
      jsonb_build_object('dia', 6, 'mes', 1, 'nome', 'Escala Anual de 06/01'),
      jsonb_build_object('dia', 10, 'mes', 2, 'nome', 'Escala Anual de 10/02'),
      jsonb_build_object('dia', 27, 'mes', 3, 'nome', 'Escala Anual de 27/03'),
      jsonb_build_object('dia', 23, 'mes', 6, 'nome', 'Escala Anual de 23/06'),
      jsonb_build_object('dia', 22, 'mes', 7, 'nome', 'Escala Anual de 22/07'),
      jsonb_build_object('dia', 10, 'mes', 9, 'nome', 'Escala Anual de 10/09'),
      jsonb_build_object('dia', 1, 'mes', 11, 'nome', 'Escala Anual de 01/11'),
      jsonb_build_object('dia', 24, 'mes', 12, 'nome', 'Escala Anual de 24/12'))),
    'obrigatoria', 'Escalas Anuais: 06/01, 10/02, 27/03, 23/06, 22/07, 10/09, 01/11 e 24/12.'),
  (40, 'recorrencia_mensal', t.casal,
    jsonb_build_object('diaSemana', 6, 'ocorrencias', jsonb_build_array(5), 'apenasReservar', true),
    'obrigatoria', 'Casal: todos os 5º sábados ficam reservados (pendentes) na geração do ano.'),
  (41, 'dia_semana', t.casal, jsonb_build_object('dias', jsonb_build_array(6), 'ocorrencias', jsonb_build_array(5)),
    'obrigatoria', 'Casal: sempre num 5º sábado.'),
  (42, 'frequencia_minima', t.casal, jsonb_build_object('quantidade', 1, 'periodo', 'semestre'),
    'obrigatoria', 'Casal: 1 por semestre.'),
  (50, 'frequencia_minima', t.extra,
    jsonb_build_object('quantidade', 1, 'periodo', 'bimestre',
      'excetoSe', jsonb_build_object('tipoId', t.transmissao, 'naoNoSabado', jsonb_build_array(1, 3))),
    'preferencia', 'Extra irmandade: 1 a cada 2 meses, exceto quando houver Transmissão extra no período.'),
  (51, 'dia_semana', t.extra, jsonb_build_object('dias', jsonb_build_array(4)),
    'preferencia', 'Extra irmandade: numa quinta-feira.'),
  (60, 'frequencia_minima', t.ci, jsonb_build_object('quantidade', 1, 'periodo', 'ano'),
    'obrigatoria', 'Caráter Instrutivo: pelo menos 1 por ano.'),
  (61, 'janela_primeira', t.ci, jsonb_build_object('de', '01-01', 'ate', '06-30'),
    'preferencia', 'Caráter Instrutivo: de preferência no 1º semestre.'),
  (62, 'dia_semana', t.ci, jsonb_build_object('dias', jsonb_build_array(5, 6)),
    'preferencia', 'Caráter Instrutivo: numa sexta ou sábado.'),
  (63, 'condicao_livre', t.ci, jsonb_build_object('exige', 'fim_de_semana'),
    'preferencia', 'Caráter Instrutivo: num fim de semana livre.'),
  (70, 'janela_primeira', t.instrutiva, jsonb_build_object('de', '02-20', 'ate', '03-10'),
    'preferencia', 'Instrutiva: a primeira do ano entre o fim de fevereiro e o começo de março.'),
  (71, 'ordem_primeiras', null,
    jsonb_build_object('sequencia', jsonb_build_array(t.ci, t.instrutiva), 'intervaloMin', 14, 'intervaloMax', 31),
    'preferencia', 'Instrutiva: a primeira do ano de 2 semanas a 1 mês depois do Caráter Instrutivo.'),
  (80, 'intervalo', t.instrutiva, jsonb_build_object('minimo', 60, 'maximo', 80),
    'obrigatoria', 'Instrutiva: de 60 a 80 dias entre uma e outra.'),
  (81, 'intervalo', t.instrutiva, jsonb_build_object('minimo', 60, 'maximo', 75),
    'preferencia', 'Instrutiva: intervalo ideal de 60 a 75 dias.'),
  (90, 'dia_semana', t.instrutiva, jsonb_build_object('dias', jsonb_build_array(0)),
    'obrigatoria', 'Instrutiva: sempre num domingo.'),
  (91, 'condicao_livre', t.instrutiva, jsonb_build_object('exige', 'dia_anterior'),
    'preferencia', 'Instrutiva: com o sábado anterior livre.'),
  (92, 'excecao_limitada', t.instrutiva,
    jsonb_build_object('tiposSituacao', jsonb_build_array(t.escala), 'maximoPorAno', 1),
    'preferencia', 'Instrutiva: logo depois de uma Escala, no máximo 1 vez por ano.'),
  (100, 'janela_primeira', t.direcao, jsonb_build_object('de', '01-01', 'ate', '02-28'),
    'obrigatoria', 'Direção: a primeira do ano entre janeiro e fevereiro.'),
  (101, 'janela_primeira', t.direcao, jsonb_build_object('de', '02-01', 'ate', '02-15'),
    'preferencia', 'Direção: a primeira de preferência no começo de fevereiro.'),
  (102, 'intervalo', t.direcao, jsonb_build_object('minimo', 75, 'maximo', 105),
    'preferencia', 'Direção: a cada cerca de 3 meses.'),
  (103, 'dia_semana', t.direcao, jsonb_build_object('dias', jsonb_build_array(6)),
    'preferencia', 'Direção: num sábado.'),
  (104, 'condicao_livre', t.direcao, jsonb_build_object('exige', 'proprio_dia'),
    'preferencia', 'Direção: num sábado livre.'),
  (110, 'dia_semana', t.quad, jsonb_build_object('dias', jsonb_build_array(4)),
    'obrigatoria', 'Quadrimestre: numa quinta-feira.'),
  (111, 'janela_primeira', t.quad, jsonb_build_object('de', '01-01', 'ate', '02-15'),
    'preferencia', 'Quadrimestre: o primeiro em janeiro ou no começo de fevereiro.'),
  (112, 'intervalo', t.quad, jsonb_build_object('minimo', 45, 'maximo', 75),
    'preferencia', 'Quadrimestre: cerca de 1 a cada 2 meses.'),
  (120, 'ordem_primeiras', null,
    jsonb_build_object('sequencia', jsonb_build_array(t.quad, t.direcao, t.ci)),
    'obrigatoria', 'Ordem das primeiras do ano: Quadrimestre → Direção → Caráter Instrutivo.'),
  (130, 'frequencia_minima', null,
    jsonb_build_object('quantidade', 1, 'periodo', 'mes', 'alvo', 'fim_de_semana_livre'),
    'obrigatoria', 'Fim de semana livre: pelo menos 1 sábado e domingo livres por mês.')
) as v(ordem, modelo, tipo_alvo_id, parametros, forca, descricao);
