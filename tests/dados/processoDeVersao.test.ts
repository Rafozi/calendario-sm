/**
 * Prova do processo de `docs/operacao/versao.md`, para ele não depender de memória:
 * - todo modelo de premissa que o banco aceita é conhecido deste app (e vice-versa);
 * - uma migração que acrescenta um modelo também sobe `app_config.versao_minima`, na própria migração;
 * - a última `versao_minima` das migrações é a `VERSAO_APP`, seja qual for a forma de escrever (insert ou update);
 * - toda migração a partir da 23 grava o próprio número em `app_config.versao_banco`, e a última é a
 *   `VERSAO_BANCO_ESPERADA` do app (é assim que o app percebe que o banco ficou atrás).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VERSAO_APP, VERSAO_BANCO_ESPERADA } from '../../src/app/versao';
import { MODELO_INFO, ehModeloConhecido } from '../../src/dominio/motor/formulario';
import { MODELOS } from '../../src/dominio/motor/tipos';

interface Migracao { arquivo: string; numero: number; sql: string }

/** A migração 20 criou o contrato de versão; antes dela não havia `versao_minima` para subir. */
const PRIMEIRA_COM_CONTRATO = 20;

const semComentarios = (sql: string) => sql.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');

/** Lista de modelos do último `check (modelo in (...))` do texto; null se a migração não mexe nisso. */
export function modelosAceitos(sql: string): string[] | null {
  const achados = [...semComentarios(sql).matchAll(/check\s*\(\s*\(?\s*modelo\s+in\s*\(([^)]*)\)/gi)];
  const ultimo = achados.at(-1);
  return ultimo ? [...ultimo[1].matchAll(/'([^']+)'/g)].map((m) => m[1]) : null;
}

/**
 * O valor de `versao_minima` que a migração grava; null se não grava. Reconhece
 * `insert into app_config (chave, valor) values ('versao_minima', 'N')` (com ou sem `on conflict`) e
 * `update app_config set valor = 'N' where chave = 'versao_minima'`. Vale a última ocorrência do texto.
 */
export function versaoMinimaGravada(sql: string): number | null {
  return valorGravado(sql, 'versao_minima');
}

/** O valor de `versao_banco` que a migração grava; null se não grava. Mesmas formas de `versaoMinimaGravada`. */
export function versaoBancoGravada(sql: string): number | null {
  return valorGravado(sql, 'versao_banco');
}

function valorGravado(sql: string, chave: string): number | null {
  const limpo = semComentarios(sql);
  const formas = [
    new RegExp(`\\(\\s*'${chave}'\\s*,\\s*'?(\\d+)'?\\s*\\)`, 'gi'),
    new RegExp(`update\\s+(?:public\\.)?app_config\\s+set\\s+valor\\s*=\\s*'?(\\d+)'?(?:::text)?\\s+where\\s+chave\\s*=\\s*'${chave}'`, 'gi'),
  ];
  const achados = formas.flatMap((f) => [...limpo.matchAll(f)]).sort((a, b) => a.index - b.index);
  const ultimo = achados.at(-1);
  return ultimo ? Number(ultimo[1]) : null;
}

/** A migração 23 criou `versao_banco`; dela em diante toda migração grava o próprio número. */
const PRIMEIRA_COM_VERSAO_BANCO = 23;

/** Migrações (da 23 em diante) que não gravam `versao_banco`, ou gravam um número que não é o delas. */
export function problemasDeVersaoBanco(migracoes: Migracao[]): string[] {
  const problemas: string[] = [];
  for (const m of migracoes) {
    if (m.numero < PRIMEIRA_COM_VERSAO_BANCO) continue;
    const versao = versaoBancoGravada(m.sql);
    if (versao === null) problemas.push(`${m.arquivo}: não grava versao_banco (toda migração grava o próprio número, ${m.numero})`);
    else if (versao !== m.numero) problemas.push(`${m.arquivo}: grava versao_banco ${versao}; deveria ser ${m.numero}`);
  }
  return problemas;
}

/** Migrações que quebram o processo: acrescentam modelo sem subir a versão, ou sobem para um número errado. */
export function problemasDeVersao(migracoes: Migracao[]): string[] {
  const problemas: string[] = [];
  let aceitos: string[] = [];
  for (const m of migracoes) {
    const lista = modelosAceitos(m.sql);
    const versao = versaoMinimaGravada(m.sql);
    if (versao !== null && versao > m.numero) {
      problemas.push(`${m.arquivo}: versao_minima ${versao} é maior do que o número da migração (${m.numero})`);
    }
    if (!lista) continue;
    const novos = lista.filter((x) => !aceitos.includes(x));
    aceitos = lista;
    if (m.numero < PRIMEIRA_COM_CONTRATO || novos.length === 0) continue;
    if (versao === null) {
      problemas.push(`${m.arquivo}: acrescenta o modelo ${novos.join(', ')} e não sobe versao_minima`);
    } else if (versao !== m.numero) {
      problemas.push(`${m.arquivo}: acrescenta o modelo ${novos.join(', ')} e grava versao_minima ${versao}; deveria ser ${m.numero}`);
    }
  }
  return problemas;
}

const DIR = 'supabase/migrations';
const migracoes: Migracao[] = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((arquivo) => ({
  arquivo,
  // 20261220000021_nome.sql → 21
  numero: Number(arquivo.slice(8, 14)),
  sql: readFileSync(`${DIR}/${arquivo}`, 'utf8'),
}));

describe('leitura das migrações (com SQL de exemplo)', () => {
  it('acha a lista de modelos na criação da tabela e no `add constraint`', () => {
    expect(modelosAceitos("create table premissas (modelo text not null check (modelo in ('a', 'b')));")).toEqual(['a', 'b']);
    expect(modelosAceitos(`alter table premissas add constraint premissas_modelo_check check (modelo in ('a',
      'b', 'c'));`)).toEqual(['a', 'b', 'c']);
    expect(modelosAceitos('alter table premissas add column x int;')).toBeNull();
    expect(modelosAceitos("-- check (modelo in ('comentado'))\nselect 1;")).toBeNull();
  });

  it('acha versao_minima nas duas formas de escrever', () => {
    expect(versaoMinimaGravada("insert into app_config (chave, valor) values ('versao_minima', '20')\n  on conflict (chave) do update set valor = excluded.valor;")).toBe(20);
    expect(versaoMinimaGravada("update app_config set valor = '22' where chave = 'versao_minima';")).toBe(22);
    expect(versaoMinimaGravada("UPDATE public.app_config\n  SET valor = '23'\n  WHERE chave = 'versao_minima';")).toBe(23);
    expect(versaoMinimaGravada("-- update app_config set valor = '99' where chave = 'versao_minima';\nselect 1;")).toBeNull();
    expect(versaoMinimaGravada('grant all on app_config to service_role;')).toBeNull();
  });

  const base: Migracao = { arquivo: '18_base.sql', numero: 18, sql: "alter table premissas add constraint c check (modelo in ('a'));" };

  it('migração que acrescenta um modelo sem subir a versão é acusada', () => {
    const esquecida: Migracao = { arquivo: '22_modelo_novo.sql', numero: 22,
      sql: "alter table premissas add constraint c check (modelo in ('a', 'novo'));" };
    expect(problemasDeVersao([base, esquecida])).toEqual(['22_modelo_novo.sql: acrescenta o modelo novo e não sobe versao_minima']);
  });

  it('com a versão na própria migração (insert ou update), passa', () => {
    const lista = "alter table premissas add constraint c check (modelo in ('a', 'novo'));";
    for (const versao of [
      "insert into app_config (chave, valor) values ('versao_minima', '22') on conflict (chave) do update set valor = excluded.valor;",
      "update app_config set valor = '22' where chave = 'versao_minima';",
    ]) {
      expect(problemasDeVersao([base, { arquivo: '22.sql', numero: 22, sql: `${lista}\n${versao}` }])).toEqual([]);
    }
  });

  it('versão com número diferente do da migração é acusada', () => {
    const sql = "alter table premissas add constraint c check (modelo in ('a', 'novo'));\nupdate app_config set valor = '21' where chave = 'versao_minima';";
    expect(problemasDeVersao([base, { arquivo: '22.sql', numero: 22, sql }])).toHaveLength(1);
    const adiantada = "update app_config set valor = '30' where chave = 'versao_minima';";
    expect(problemasDeVersao([base, { arquivo: '22.sql', numero: 22, sql: adiantada }])).toHaveLength(1);
  });

  it('retirar um modelo ou repetir a mesma lista não exige versão nova', () => {
    expect(problemasDeVersao([base, { arquivo: '22.sql', numero: 22, sql: base.sql }])).toEqual([]);
  });

  it('acha versao_banco nas duas formas, sem confundir com versao_minima', () => {
    expect(versaoBancoGravada("insert into app_config (chave, valor) values ('versao_banco', '23')\n  on conflict (chave) do update set valor = excluded.valor;")).toBe(23);
    expect(versaoBancoGravada("update app_config set valor = '24' where chave = 'versao_banco';")).toBe(24);
    expect(versaoBancoGravada("insert into app_config (chave, valor) values ('versao_minima', '23');")).toBeNull();
    expect(versaoBancoGravada("-- update app_config set valor = '99' where chave = 'versao_banco';\nselect 1;")).toBeNull();
    expect(versaoMinimaGravada("update app_config set valor = '24' where chave = 'versao_banco';")).toBeNull();
  });

  it('migração da 23 em diante sem versao_banco, ou com o número errado, é acusada; as anteriores não', () => {
    const grava = (n: number) => `update app_config set valor = '${n}' where chave = 'versao_banco';`;
    expect(problemasDeVersaoBanco([{ arquivo: '22.sql', numero: 22, sql: 'select 1;' }])).toEqual([]);
    expect(problemasDeVersaoBanco([{ arquivo: '24.sql', numero: 24, sql: 'alter table registros add column x int;' }]))
      .toEqual(['24.sql: não grava versao_banco (toda migração grava o próprio número, 24)']);
    expect(problemasDeVersaoBanco([{ arquivo: '24.sql', numero: 24, sql: grava(23) }])).toEqual(['24.sql: grava versao_banco 23; deveria ser 24']);
    expect(problemasDeVersaoBanco([{ arquivo: '23.sql', numero: 23, sql: grava(23) }, { arquivo: '24.sql', numero: 24, sql: grava(24) }])).toEqual([]);
  });
});

describe('migrações do repositório × app', () => {
  const ultimaLista = migracoes.map((m) => modelosAceitos(m.sql)).filter((l) => l !== null).at(-1) ?? [];

  it('as migrações são lidas e numeradas em ordem', () => {
    expect(migracoes.length).toBeGreaterThan(20);
    expect(migracoes.every((m) => Number.isInteger(m.numero) && m.numero > 0)).toBe(true);
    expect(migracoes.map((m) => m.numero)).toEqual([...migracoes.map((m) => m.numero)].sort((a, b) => a - b));
    expect(new Set(migracoes.map((m) => m.numero)).size).toBe(migracoes.length);
  });

  it('todo modelo que o banco aceita é conhecido deste app', () => {
    expect(ultimaLista.length).toBeGreaterThan(0);
    expect(ultimaLista.filter((m) => !ehModeloConhecido(m))).toEqual([]);
    expect(ultimaLista.filter((m) => !Object.hasOwn(MODELO_INFO, m))).toEqual([]);
  });

  it('todo modelo que o app oferece é aceito pelo banco', () => {
    expect(MODELOS.filter((m) => !ultimaLista.includes(m))).toEqual([]);
    expect(Object.keys(MODELO_INFO).sort()).toEqual([...MODELOS].sort());
  });

  it('nenhuma migração acrescenta modelo sem subir versao_minima na própria migração', () => {
    expect(problemasDeVersao(migracoes)).toEqual([]);
  });

  // O app pode estar um passo à frente: a migração 30 (graus e perfis) não sobe versao_minima, porque o app é publicado
  // antes da migração; a exigência sobe depois, numa migração própria (docs/operacao/versao.md). O que não pode é o
  // banco exigir uma versão que nenhum app tem.
  it('a última versao_minima das migrações (insert ou update) não passa da VERSAO_APP', () => {
    const gravadas = migracoes.map((m) => versaoMinimaGravada(m.sql)).filter((v) => v !== null);
    expect(gravadas.length).toBeGreaterThan(0);
    expect(gravadas.at(-1)).toBeLessThanOrEqual(VERSAO_APP);
    // versao_minima nunca desce: um app que já foi bloqueado não pode voltar a gerar com o banco mais novo
    expect(gravadas).toEqual([...gravadas].sort((a, b) => a - b));
  });

  it('o app não está à frente das migrações', () => {
    expect(VERSAO_APP).toBeLessThanOrEqual(migracoes.at(-1)!.numero);
  });

  it('toda migração da 23 em diante grava o próprio número em versao_banco', () => {
    expect(problemasDeVersaoBanco(migracoes)).toEqual([]);
  });

  it('o app espera do banco exatamente a última migração (VERSAO_BANCO_ESPERADA)', () => {
    // migração nova sem subir a constante: o app não perceberia que o banco de produção ficou sem ela
    expect(VERSAO_BANCO_ESPERADA).toBe(migracoes.at(-1)!.numero);
    expect(versaoBancoGravada(migracoes.at(-1)!.sql)).toBe(VERSAO_BANCO_ESPERADA);
  });
});
