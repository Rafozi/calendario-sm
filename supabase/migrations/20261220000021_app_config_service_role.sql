-- O projeto não concede acesso automático ao service_role (ver migração 4): os testes e scripts de operação
-- precisam ler app_config com a chave de serviço.
grant all on app_config to service_role;
