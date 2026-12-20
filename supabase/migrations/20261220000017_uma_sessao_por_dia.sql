-- Uma sessão por dia vale para todos os tipos (decisão do núcleo em 20/12/2026).
-- Extra (irmandade) e Caráter Instrutivo ganham a premissa obrigatória "Dia livre: o próprio dia":
-- o Gerar escolhe outro dia se cair numa Escala Anual (ex.: 10/09/2026) e a conferência acusa o choque
-- quando alguém cria um desses registros à mão num dia que já tem sessão.
-- A da Direção, que já existia como preferência, passa a obrigatória.
insert into premissas (ordem, modelo, tipo_alvo_id, parametros, forca, descricao)
select 52, 'condicao_livre', t.id, jsonb_build_object('exige', 'proprio_dia'), 'obrigatoria',
  'Extra irmandade: o dia precisa estar livre de outras sessões (se cair numa Escala Anual, muda de dia).'
from tipos_registro t
where t.nome = 'Sessão Extra (irmandade)'
  and not exists (select 1 from premissas p where p.tipo_alvo_id = t.id and p.modelo = 'condicao_livre'
    and p.parametros->>'exige' = 'proprio_dia');

insert into premissas (ordem, modelo, tipo_alvo_id, parametros, forca, descricao)
select 64, 'condicao_livre', t.id, jsonb_build_object('exige', 'proprio_dia'), 'obrigatoria',
  'Caráter Instrutivo: o dia precisa estar livre de outras sessões (se cair numa Escala Anual, muda de dia).'
from tipos_registro t
where t.nome = 'Sessão de Caráter Instrutivo'
  and not exists (select 1 from premissas p where p.tipo_alvo_id = t.id and p.modelo = 'condicao_livre'
    and p.parametros->>'exige' = 'proprio_dia');

update premissas p set forca = 'obrigatoria',
  descricao = 'Direção: o dia precisa estar livre de outras sessões.'
from tipos_registro t
where p.tipo_alvo_id = t.id and t.nome = 'Sessão da Direção'
  and p.modelo = 'condicao_livre' and p.parametros->>'exige' = 'proprio_dia' and p.forca <> 'obrigatoria';
