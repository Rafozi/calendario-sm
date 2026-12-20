-- "Instrutiva: com o sábado anterior livre" continua valendo, mas como desejável:
-- o Gerar prefere datas com o sábado livre, sem gerar aviso quando não dá.
update premissas p
set forca = 'desejavel'
from tipos_registro t
where t.nome = 'Sessão Instrutiva' and p.tipo_alvo_id = t.id
  and p.modelo = 'condicao_livre' and p.parametros->>'exige' = 'dia_anterior';
