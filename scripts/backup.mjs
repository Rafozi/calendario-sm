// Backup completo do banco em JSON (stdout). Uso no GitHub Actions (.github/workflows/backup.yml):
//   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/backup.mjs > backup.json
// Exportar NÃO anota a hora do backup. Isso é um segundo passo, só depois de o arquivo cifrado estar guardado:
//   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/backup.mjs --marcar [hora ISO; padrão: agora]
// Mesma forma do Exportar do app (interface Backup em src/dados/tabelasBackup.ts).
import { createClient } from '@supabase/supabase-js';
import { pathToFileURL } from 'node:url';

// Cópia de TABELAS_BACKUP (src/dados/tabelasBackup.ts), na ordem de restauração.
// O teste tests/integracao/backup.test.ts confere que as duas listas são iguais.
export const TABELAS = ['niveis', 'tipos_registro', 'aniversarios', 'convites', 'usuarios', 'premissas', 'lotes_importacao', 'registros', 'ordem_do_dia'];
// Coluna que identifica a linha, quando não é `id` (cópia de CHAVE_BACKUP em src/dados/tabelasBackup.ts).
export const CHAVES = { ordem_do_dia: 'data' };
export const chaveDe = (tabela) => CHAVES[tabela] ?? 'id';

const LOTE = 1000;

/** Lê a tabela inteira, de 1000 em 1000 linhas, ordenada pela chave (`id`, ou `data` na ordem do dia). */
async function lerTabela(cliente, tabela) {
  const linhas = [];
  for (let de = 0; ; de += LOTE) {
    const { data, error } = await cliente.from(tabela).select('*').order(chaveDe(tabela)).range(de, de + LOTE - 1);
    // banco anterior à migração 28 (sem a tabela da ordem do dia): o backup sai sem ela
    if (error && tabela === 'ordem_do_dia' && (error.code === 'PGRST205' || error.code === '42P01')) return [];
    if (error) throw new Error(`Erro ao ler ${tabela}: ${error.message}`);
    linhas.push(...data);
    if (data.length < LOTE) return linhas;
  }
}

/** Todas as tabelas do backup. `cliente` precisa ser service_role (ignora o RLS). */
export async function exportarTudo(cliente) {
  const tabelas = {};
  for (const t of TABELAS) tabelas[t] = await lerTabela(cliente, t);
  return { versao: 1, gerado_em: new Date().toISOString(), tabelas };
}

/** Contas do Auth (só para referência: a restauração não recria contas). */
export async function listarContas(cliente) {
  const contas = [];
  for (let page = 1; ; page++) {
    const { data, error } = await cliente.auth.admin.listUsers({ page, perPage: LOTE });
    if (error) throw new Error(`Erro ao listar contas: ${error.message}`);
    contas.push(...data.users.map((u) => ({ id: u.id, email: u.email, created_at: u.created_at })));
    if (data.users.length < LOTE) return contas;
  }
}

/**
 * Anota em `app_config.ultimo_backup` a hora deste backup: o app avisa o editor quando passa de 8 dias sem
 * (migração 23). Só o service_role grava nessa tabela. Devolve a hora gravada.
 * Chamar só com o backup concluído (exportado, cifrado e guardado): veja `--marcar` no fim do arquivo.
 */
export async function marcarBackup(cliente, quando = new Date().toISOString()) {
  if (Number.isNaN(new Date(quando).getTime())) throw new Error(`Hora de backup inválida: ${quando}`);
  const { error } = await cliente.from('app_config').upsert({ chave: 'ultimo_backup', valor: quando }, { onConflict: 'chave' });
  if (error) throw new Error(`Erro ao anotar a hora do backup: ${error.message}`);
  return quando;
}

export function clienteDoAmbiente() {
  const url = process.env.SUPABASE_URL;
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !chave) {
    throw new Error('Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente.');
  }
  return createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const cliente = clienteDoAmbiente();
    if (process.argv[2] === '--marcar') {
      // Passo à parte, chamado pelo workflow só DEPOIS de o arquivo cifrado estar guardado. Antes a hora era anotada
      // aqui embaixo, logo depois de exportar: se a cifragem ou o envio falhassem, o app mostrava um backup em dia
      // que não existia (auditoria 8).
      const quando = await marcarBackup(cliente, process.argv[3] || undefined);
      console.error(`Hora do backup anotada: ${quando}.`);
    } else {
      const backup = await exportarTudo(cliente);
      backup.auth_usuarios = await listarContas(cliente);
      process.stdout.write(JSON.stringify(backup));
      const resumo = TABELAS.map((t) => `${t}: ${backup.tabelas[t].length}`).join(', ');
      console.error(`Backup gerado (${resumo}; contas: ${backup.auth_usuarios.length}).`);
    }
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
}
