import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { exportarTudo, TABELAS } from '../../scripts/backup.mjs';
import { TABELAS_BACKUP } from '../../src/dados/tabelasBackup';
import { admin } from './ambiente';

describe('backup semanal', () => {
  it('a lista de tabelas do script é a mesma do app', () => {
    expect([...TABELAS]).toEqual([...TABELAS_BACKUP]);
  });

  it('exporta todas as tabelas do banco', async () => {
    const backup = await exportarTudo(admin);
    expect(backup.versao).toBe(1);
    expect(Number.isNaN(Date.parse(backup.gerado_em))).toBe(false);
    for (const t of TABELAS_BACKUP) expect(Array.isArray(backup.tabelas[t]), t).toBe(true);
    expect(backup.tabelas.niveis).toHaveLength(4);
    expect(backup.tabelas.premissas.length).toBeGreaterThanOrEqual(29);
  });

  it('criptografa e abre de volta com a mesma senha', () => {
    const args = ['-aes-256-cbc', '-pbkdf2', '-iter', '200000', '-pass', 'pass:x'];
    const fechado = execFileSync('sh', ['-c', `printf '{}' | gzip -9 | openssl enc ${args.join(' ')} -salt`]);
    expect(fechado.includes(Buffer.from('{}'))).toBe(false);
    const aberto = execFileSync('sh', ['-c', `openssl enc -d ${args.join(' ')} | gunzip`], { input: fechado });
    expect(JSON.parse(aberto.toString())).toEqual({});
  });
});
