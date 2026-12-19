-- Nomes das Escalas Anuais (informados pelo núcleo em 19/12/2026).
-- Só altera a premissa se ela ainda estiver com os nomes provisórios.
update premissas
set parametros = jsonb_build_object('datas', jsonb_build_array(
      jsonb_build_object('dia', 6,  'mes', 1,  'nome', 'Sessão de Reis'),
      jsonb_build_object('dia', 10, 'mes', 2,  'nome', 'Aniversário Mestre Gabriel'),
      jsonb_build_object('dia', 27, 'mes', 3,  'nome', 'Ressurreição do Mestre'),
      jsonb_build_object('dia', 23, 'mes', 6,  'nome', 'Sessão de São João'),
      jsonb_build_object('dia', 22, 'mes', 7,  'nome', 'Recriação da UDV'),
      jsonb_build_object('dia', 10, 'mes', 9,  'nome', 'Aniversário do Núcleo Samaúma'),
      jsonb_build_object('dia', 1,  'mes', 11, 'nome', 'Confirmação da UDV no Astral Superior'),
      jsonb_build_object('dia', 24, 'mes', 12, 'nome', 'Sessão de Natal')))
where modelo = 'data_fixa_anual'
  and parametros -> 'datas' -> 0 ->> 'nome' = 'Escala Anual de 06/01';
