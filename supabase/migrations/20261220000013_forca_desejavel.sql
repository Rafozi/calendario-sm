-- Nova força de premissa: "desejável". O Gerar tenta atender, mas ela nunca vira alerta
-- nem limita uma data (pedido do núcleo em 20/12/2026).
alter type forca_premissa add value if not exists 'desejavel';
