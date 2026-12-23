import { describe, expect, it } from 'vitest';
import { VERSAO_APP, VERSAO_BANCO_ESPERADA, appDesatualizado, bancoAtrasado } from '../../src/app/versao';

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
  // "não passa", e não "é igual": o app pode estar um passo à frente enquanto a migração que sobe a exigência não
  // chega (a 30 não sobe; ver docs/operacao/versao.md)
  it('a migração mais recente que mexe em versao_minima não exige mais do que a versão do app', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    const dir = 'supabase/migrations';
    const valores = readdirSync(dir).sort()
      .map((f) => readFileSync(`${dir}/${f}`, 'utf8').match(/\('versao_minima',\s*'(\d+)'\)/)?.[1])
      .filter(Boolean);
    expect(Number(valores.at(-1))).toBeLessThanOrEqual(VERSAO_APP);
  });
});

describe('banco atrás do app (falta aplicar a migração)', () => {
  it('avisa quando o banco responde um número menor, ou não tem a linha', () => {
    expect(bancoAtrasado(VERSAO_BANCO_ESPERADA - 1)).toBe(true);
    expect(bancoAtrasado(null)).toBe(true);
    expect(bancoAtrasado(Number.NaN)).toBe(true);
  });
  it('não avisa com o banco na versão esperada ou mais novo', () => {
    expect(bancoAtrasado(VERSAO_BANCO_ESPERADA)).toBe(false);
    expect(bancoAtrasado(VERSAO_BANCO_ESPERADA + 5)).toBe(false);
  });
  it('sem resposta do banco (sem internet, falha), não avisa nem bloqueia', () => {
    expect(bancoAtrasado(undefined)).toBe(false);
  });
});
