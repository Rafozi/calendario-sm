-- Aniversário só com dia que o mês tem (31/02, 31/04 etc. eram aceitos e caíam no último dia do mês sem aviso).
-- 29/02 continua permitido: nos anos não bissextos o app mostra em 28/02.
-- Antes de travar, corrige o que já estiver gravado com dia além do fim do mês.
update aniversarios
set dia = case when mes = 2 then 29 when mes in (4, 6, 9, 11) then 30 else 31 end
where dia > case when mes = 2 then 29 when mes in (4, 6, 9, 11) then 30 else 31 end;

alter table aniversarios add constraint aniversarios_dia_do_mes
  check (dia <= case when mes = 2 then 29 when mes in (4, 6, 9, 11) then 30 else 31 end);
