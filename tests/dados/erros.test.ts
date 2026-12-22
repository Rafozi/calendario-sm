import { beforeEach, expect, test, vi } from 'vitest';

const banco = vi.hoisted(() => ({ sessao: true, gravadas: [] as Record<string, unknown>[], erroAoGravar: null as unknown, lanca: false }));
vi.mock('../../src/dados/supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: banco.sessao ? { user: { id: 'u1' } } : null } }) },
    from: (tabela: string) => ({
      insert: async (linha: Record<string, unknown>) => {
        if (banco.lanca) throw new Error('rede caiu no meio');
        banco.gravadas.push({ tabela, ...linha });
        return { error: banco.erroAoGravar };
      },
    }),
  },
}));
import { VERSAO_APP } from '../../src/app/versao';
import { MAX_POR_SESSAO, descreverErro, registrarErro, reiniciarRegistroDeErros, telaDoEndereco } from '../../src/dados/erros';

beforeEach(() => {
  reiniciarRegistroDeErros();
  banco.sessao = true; banco.gravadas = []; banco.erroAoGravar = null; banco.lanca = false;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

test('tela: só o caminho, sem a consulta, sem ids e sem o token do convite', () => {
  expect(telaDoEndereco('#/registrar/0b5c1f0e-1d2a-4c3b-9e8f-7a6b5c4d3e2f?data=2027-01-02')).toBe('/registrar/:id');
  expect(telaDoEndereco('#/convite/abc123def456')).toBe('/convite/:token');
  expect(telaDoEndereco('#/?mes=2027-02&dia=2027-02-10')).toBe('/');
  expect(telaDoEndereco('')).toBe('/');
  expect(telaDoEndereco('#/mais/tipos')).toBe('/mais/tipos');
  expect(telaDoEndereco(`#/${'x'.repeat(500)}`).length).toBe(200);
});

test('descrição do erro: nome e mensagem, pilha com a dos componentes, tudo dentro dos limites da tabela', () => {
  const e = new TypeError('x is not a function');
  const d = descreverErro(e, '\n    at Tela\n    at App');
  expect(d.mensagem).toBe('TypeError: x is not a function');
  expect(d.pilha).toContain('Componentes:');
  expect(d.pilha).toContain('at Tela');
  expect(descreverErro({ message: 'permission denied', code: '42501' })).toEqual({ mensagem: 'permission denied', pilha: null });
  expect(descreverErro('texto solto').mensagem).toBe('texto solto');
  expect(descreverErro(undefined).mensagem).toBe('undefined');
  expect(descreverErro(new Error('m'.repeat(5000))).mensagem.length).toBe(2000);
  const longo = new Error('x'); longo.stack = 'p'.repeat(20_000);
  expect(descreverErro(longo).pilha!.length).toBe(8000);
});

test('grava mensagem, pilha e versão; quem grava o usuário é o banco', async () => {
  await registrarErro(new Error('quebrou'));
  expect(banco.gravadas).toHaveLength(1);
  const [linha] = banco.gravadas;
  expect(linha.tabela).toBe('erros_app');
  expect(linha.mensagem).toBe('Error: quebrou');
  expect(linha.versao_app).toBe(VERSAO_APP);
  expect(Object.keys(linha).sort()).toEqual(['agente', 'mensagem', 'pilha', 'tabela', 'tela', 'versao_app']);
});

test('mesma mensagem só uma vez, e no máximo 5 por sessão', async () => {
  await registrarErro(new Error('repetido'));
  await registrarErro(new Error('repetido'));
  expect(banco.gravadas).toHaveLength(1);
  for (let i = 0; i < 10; i++) await registrarErro(new Error(`diferente ${i}`));
  expect(banco.gravadas).toHaveLength(MAX_POR_SESSAO);
});

test('sem login não grava; falha de rede e de download de parte do app não são registradas', async () => {
  banco.sessao = false;
  await registrarErro(new Error('sem sessão'));
  banco.sessao = true;
  await registrarErro(new TypeError('Failed to fetch'));
  await registrarErro(new TypeError('Failed to fetch dynamically imported module: /assets/Premissas-abc.js'));
  await registrarErro({ message: 'Load failed' });
  expect(banco.gravadas).toEqual([]);
});

test('erro sem login não gasta a cota da sessão: depois de entrar, os 5 ainda valem', async () => {
  banco.sessao = false;
  for (let i = 0; i < 10; i++) await registrarErro(new Error(`antes de entrar ${i}`));
  expect(banco.gravadas).toEqual([]);
  banco.sessao = true;
  for (let i = 0; i < 10; i++) await registrarErro(new Error(`depois de entrar ${i}`));
  expect(banco.gravadas).toHaveLength(MAX_POR_SESSAO);
  // o mesmo erro, que não foi gravado por falta de login, é gravado quando acontece de novo com login
  reiniciarRegistroDeErros(); banco.gravadas = []; banco.sessao = false;
  await registrarErro(new Error('o mesmo'));
  banco.sessao = true;
  await registrarErro(new Error('o mesmo'));
  expect(banco.gravadas).toHaveLength(1);
});

test('nunca lança: banco recusando ou a gravação quebrando', async () => {
  banco.erroAoGravar = { message: 'new row violates row-level security policy' };
  await expect(registrarErro(new Error('a'))).resolves.toBeUndefined();
  banco.lanca = true;
  await expect(registrarErro(new Error('b'))).resolves.toBeUndefined();
});
