-- "Sessão do Quadrimestre" passa a se chamar "Sessão do Quadro de Mestres" (pedido do núcleo em 19/12/2026).
-- Renomeia o tipo, os títulos e motivos dos registros já gravados e as descrições das premissas.
update tipos_registro set nome = 'Sessão do Quadro de Mestres' where nome = 'Sessão do Quadrimestre';

update registros
set titulo = replace(titulo, 'Quadrimestre', 'Quadro de Mestres'),
    descricao = replace(descricao, 'Quadrimestre', 'Quadro de Mestres')
where titulo like '%Quadrimestre%' or descricao like '%Quadrimestre%';

update premissas
set descricao = replace(descricao, 'Quadrimestre', 'Quadro de Mestres')
where descricao like '%Quadrimestre%';
