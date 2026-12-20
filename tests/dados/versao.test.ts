import { describe, expect, it } from 'vitest';
import { VERSAO_APP, appDesatualizado } from '../../src/app/versao';

describe('contrato de versão app × banco', () => {
  it('bloqueia só quando o banco exige uma versão maior do que a do app', () => {
    expect(appDesatualizado(VERSAO_APP + 1)).toBe(true);
    expect(appDesatualizado(VERSAO_APP)).toBe(false);
    expect(appDesatualizado(VERSAO_APP - 1)).toBe(false);
  });
  it('sem leitura do banco (offline, linha ausente), não bloqueia', () => {
    expect(appDesatualizado(null)).toBe(false);
    expect(appDesatualizado(Number.NaN)).toBe(false);
  });
  it('a migração mais recente que mexe em versao_minima usa o mesmo número do app', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    const dir = 'supabase/migrations';
    const valores = readdirSync(dir).sort()
      .map((f) => readFileSync(`${dir}/${f}`, 'utf8').match(/\('versao_minima',\s*'(\d+)'\)/)?.[1])
      .filter(Boolean);
    expect(Number(valores.at(-1))).toBe(VERSAO_APP);
  });
});
