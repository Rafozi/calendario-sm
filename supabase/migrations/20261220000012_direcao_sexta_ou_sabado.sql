-- A Direção pode ser numa sexta ou num sábado (decisão do núcleo em 20/12/2026).
update premissas p
set parametros = jsonb_set(p.parametros, '{dias}', '[5, 6]'::jsonb),
    descricao = 'Direção: numa sexta ou sábado.'
from tipos_registro t
where t.nome = 'Sessão da Direção' and p.tipo_alvo_id = t.id
  and p.modelo = 'dia_semana' and p.parametros->'dias' = '[6]'::jsonb;
