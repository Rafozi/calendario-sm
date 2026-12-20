-- A Transmissão da Assistência precisa do próprio dia livre (decisão do núcleo em 20/12/2026):
-- se o sábado perto do dia 22 já tiver outra sessão (ex.: Escala Anual), o Gerar leva a Transmissão
-- para o sábado livre mais perto no mês. Antes essa regra ficava só no código; agora é uma premissa editável.
insert into premissas (ordem, modelo, tipo_alvo_id, parametros, forca, descricao)
select 21, 'condicao_livre', t.id, jsonb_build_object('exige', 'proprio_dia'), 'obrigatoria',
  'Transmissão da Assistência: o dia precisa estar livre de outras sessões (se cair numa Escala Anual, muda de dia).'
from tipos_registro t
where t.nome = 'Transmissão da Assistência'
  and not exists (select 1 from premissas p where p.tipo_alvo_id = t.id and p.modelo = 'condicao_livre'
    and p.parametros->>'exige' = 'proprio_dia');
