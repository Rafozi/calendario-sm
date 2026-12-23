-- A Transmissão da Assistência que cai num dia de Sessão de Escala (1º ou 3º sábado do mês) passa a se chamar
-- "Sessão de Escala com Transmissão da Assistência" (pedido do dono em 23/12/2026). O Gerar já grava assim daqui em
-- diante; esta migração acerta as que já estavam no calendário. Só troca o título que ainda é o nome do tipo: quem
-- escreveu outro título à mão fica como está. A Transmissão extra (em outro sábado) continua com o nome dela.
update registros r
set titulo = 'Sessão de Escala com Transmissão da Assistência'
from tipos_registro t
where t.id = r.tipo_id
  and t.nome = 'Transmissão da Assistência'
  and r.titulo = t.nome
  and extract(dow from r.data) = 6
  and (extract(day from r.data)::int - 1) / 7 + 1 in (1, 3);

-- ---------- versão ----------
insert into app_config (chave, valor) values ('versao_banco', '31')
  on conflict (chave) do update set valor = excluded.valor;
