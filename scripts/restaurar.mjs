// Restaura um backup (JSON aberto) no banco. Uso:
//   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/restaurar.mjs backup.json
// Grava com upsert (insere o que falta, sobrescreve o que existe com o mesmo id; não apaga nada).
// A tabela `usuarios` não é restaurada: depende das contas do Auth, que o backup não recria.
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { TABELAS, chaveDe, clienteDoAmbiente } from './backup.mjs';

const LOTE = 500;
// Colunas que apontam para usuarios (supabase/migrations/): zeradas se a pessoa não existe no destino.
const COLUNAS_USUARIO = { convites: ['criado_por'], lotes_importacao: ['criado_por'], registros: ['criado_por'], ordem_do_dia: ['atualizado_por'] };
// Tabelas que as migrações já preenchem com ids próprios (sementes).
const COM_SEMENTES = ['premissas', 'tipos_registro'];

async function idsDe(cliente, tabela) {
  const ids = new Set();
  for (let de = 0; ; de += 1000) {
    const { data, error } = await cliente.from(tabela).select('id').order('id').range(de, de + 999);
    if (error) throw new Error(`Erro ao ler ${tabela}: ${error.message}`);
    for (const l of data) ids.add(l.id);
    if (data.length < 1000) return ids;
  }
}

async function main() {
  const arquivo = process.argv[2];
  if (!arquivo) throw new Error('Uso: node scripts/restaurar.mjs backup.json');
  const backup = JSON.parse(await readFile(arquivo, 'utf8'));
  if (backup?.versao !== 1 || !backup.tabelas) throw new Error('Arquivo não parece um backup do calendário (versao 1).');
  const cliente = clienteDoAmbiente();
  const ref = new URL(process.env.SUPABASE_URL).hostname.split('.')[0];

  // Projeto recém-criado (sem registros): as sementes das migrações têm ids diferentes dos do
  // backup e bateriam nos nomes únicos (ou duplicariam as premissas). Elas saem antes.
  const projetoNovo = (await idsDe(cliente, 'registros')).size === 0;
  const sobras = {};
  if (projetoNovo) {
    for (const t of COM_SEMENTES) {
      const doBackup = new Set((backup.tabelas[t] ?? []).map((l) => l.id));
      sobras[t] = [...(await idsDe(cliente, t))].filter((id) => !doBackup.has(id));
    }
  }

  console.log(`Backup de ${backup.gerado_em}. Destino: projeto ${ref}.`);
  for (const t of TABELAS) {
    console.log(`  ${t}: ${t === 'usuarios' ? 'não restaurada (contas do Auth)' : `${(backup.tabelas[t] ?? []).length} linhas`}`);
  }
  for (const [t, ids] of Object.entries(sobras)) {
    if (ids.length) console.log(`  Projeto sem registros: ${ids.length} linha(s) de ${t} que não estão no backup serão apagadas.`);
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const resposta = (await rl.question(`Para gravar, digite o ref do projeto (${ref}): `)).trim();
  rl.close();
  if (resposta !== ref) throw new Error('Confirmação não confere. Nada foi gravado.');

  // premissas antes de tipos_registro (premissas.tipo_alvo_id aponta para tipos_registro)
  for (const t of COM_SEMENTES) {
    const ids = sobras[t] ?? [];
    for (let i = 0; i < ids.length; i += LOTE) {
      const { error } = await cliente.from(t).delete().in('id', ids.slice(i, i + LOTE));
      if (error) throw new Error(`Erro ao limpar ${t}: ${error.message}`);
    }
  }

  const usuarios = await idsDe(cliente, 'usuarios');
  for (const t of TABELAS) {
    if (t === 'usuarios') continue;
    const colunas = COLUNAS_USUARIO[t] ?? [];
    const linhas = (backup.tabelas[t] ?? []).map((l) => {
      const copia = { ...l };
      for (const c of colunas) if (copia[c] && !usuarios.has(copia[c])) copia[c] = null;
      return copia;
    });
    for (let i = 0; i < linhas.length; i += LOTE) {
      const { error } = await cliente.from(t).upsert(linhas.slice(i, i + LOTE), { onConflict: chaveDe(t) });
      if (error) throw new Error(`Erro ao gravar ${t}: ${error.message}`);
    }
    console.log(`${t}: ${linhas.length} linhas gravadas.`);
  }
  console.log('Pronto. Contas não são restauradas: as pessoas entram de novo por convite.');
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
