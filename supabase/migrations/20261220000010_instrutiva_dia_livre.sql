-- A Instrutiva precisa do próprio dia livre (decisão do núcleo em 20/12/2026):
-- se cair numa Escala Anual (ou em outra sessão), o Gerar escolhe outro domingo
-- e a conferência acusa o choque.
insert into premissas (ordem, modelo, tipo_alvo_id, parametros, forca, descricao)
select 93, 'condicao_livre', t.id, jsonb_build_object('exige', 'proprio_dia'), 'obrigatoria',
  'Instrutiva: o dia precisa estar livre de outras sessões (se cair numa Escala Anual, muda de dia).'
from tipos_registro t
where t.nome = 'Sessão Instrutiva'
  and not exists (select 1 from premissas p where p.tipo_alvo_id = t.id and p.modelo = 'condicao_livre'
    and p.parametros->>'exige' = 'proprio_dia');
