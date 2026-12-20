-- Quando uma Escala Anual cai num 1º ou 3º sábado, fica só a Escala Anual (decisão do núcleo em 20/12/2026).
-- A premissa da Escala passa a aceitar a Escala Anual no dia: o "Gerar" não cria a Escala
-- e a conferência não acusa a falta dela.
update premissas p
set parametros = jsonb_set(p.parametros, '{tiposAceitos}',
      coalesce(p.parametros->'tiposAceitos', '[]'::jsonb) || to_jsonb(a.id::text)),
    descricao = 'Escala: 1º e 3º sábado de cada mês. Se cair numa Escala Anual, fica só a Escala Anual.'
from tipos_registro e, tipos_registro a
where e.nome = 'Sessão de Escala' and a.nome = 'Sessão de Escala Anual'
  and p.modelo = 'recorrencia_mensal' and p.tipo_alvo_id = e.id
  and not coalesce(p.parametros->'tiposAceitos', '[]'::jsonb) @> to_jsonb(a.id::text);
