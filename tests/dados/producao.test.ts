import { expect, test } from 'vitest';
import { REF_PRODUCAO, motivoParaNaoRodar, recusarProducao, refDaChave, refDoEndereco } from '../integracao/producao';

const chaveDe = (ref: string) => `x.${Buffer.from(JSON.stringify({ ref, role: 'anon' })).toString('base64url')}.y`;

test('o identificador do projeto sai do endereço e da chave', () => {
  expect(refDoEndereco('https://abcdefghij.supabase.co')).toBe('abcdefghij');
  expect(refDoEndereco('https://ABCdef.supabase.co/')).toBe('abcdef');
  expect(refDoEndereco('http://localhost:54321')).toBeNull();
  expect(refDoEndereco('isto não é endereço')).toBeNull();
  expect(refDoEndereco(undefined)).toBeNull();
  expect(refDaChave(chaveDe('abcdefghij'))).toBe('abcdefghij');
  expect(refDaChave('sb_secret_qualquer')).toBeNull();
  expect(refDaChave(undefined)).toBeNull();
});

test('projeto de testes: roda', () => {
  const ambiente = { SUPABASE_URL: 'https://projetodeteste.supabase.co', SUPABASE_ANON_KEY: chaveDe('projetodeteste'), SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_x' };
  expect(motivoParaNaoRodar(ambiente)).toBeNull();
  expect(() => recusarProducao(ambiente)).not.toThrow();
});

test('endereço de produção: não roda, e a mensagem não mostra endereço nem chave', () => {
  const url = `https://${REF_PRODUCAO}.supabase.co`;
  for (const u of [url, `${url}/`, url.toUpperCase()]) {
    expect(() => recusarProducao({ SUPABASE_URL: u })).toThrow(/PRODUÇÃO/);
  }
  const motivo = motivoParaNaoRodar({ SUPABASE_URL: url })!;
  expect(motivo).not.toContain(REF_PRODUCAO);
  expect(motivo).not.toContain('supabase.co');
});

test('chave de produção com outro endereço (domínio próprio, proxy): não roda', () => {
  const base = { SUPABASE_URL: 'https://banco.exemplo.test' };
  expect(motivoParaNaoRodar({ ...base, SUPABASE_SERVICE_ROLE_KEY: chaveDe(REF_PRODUCAO) })).toMatch(/SUPABASE_SERVICE_ROLE_KEY.*PRODUÇÃO/);
  expect(motivoParaNaoRodar({ ...base, SUPABASE_ANON_KEY: chaveDe(REF_PRODUCAO) })).toMatch(/SUPABASE_ANON_KEY.*PRODUÇÃO/);
  expect(motivoParaNaoRodar({ ...base, SUPABASE_ANON_KEY: chaveDe('outro') })).toBeNull();
});

test('sem endereço: não roda (o .env.test não foi lido)', () => {
  expect(() => recusarProducao({})).toThrow(/SUPABASE_URL/);
});
