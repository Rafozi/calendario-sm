-- "Instrutiva: a primeira do ano de 2 semanas a 1 mês depois do Caráter Instrutivo" passa a ser
-- desejável (pedido do núcleo em 20/12/2026): o Gerar tenta atender, sem gerar aviso.
update premissas
set forca = 'desejavel'
where modelo = 'ordem_primeiras' and parametros ? 'intervaloMin' and forca = 'preferencia';
