import { expect, test } from 'vitest';
import { SEM_INTERNET_ENTRAR, SENHA_ENTRAR, SERVIDOR_ENTRAR, chaveDoIntervalo, ehErroDeRede, mensagemDeEntrada } from '../../src/app/erroDeRede';

test('só falha de rede vira "sem conexão"', () => {
  expect(ehErroDeRede(new TypeError('Failed to fetch'), true)).toBe(true);
  expect(ehErroDeRede({ message: 'TypeError: Failed to fetch', code: '' }, true)).toBe(true);
  expect(ehErroDeRede({ message: 'Load failed' }, true)).toBe(true);
  expect(ehErroDeRede({ message: 'permission denied for table registros', code: '42501' }, true)).toBe(false);
  expect(ehErroDeRede(new Error('qualquer'), false)).toBe(true);
  expect(ehErroDeRede(new TypeError("Cannot read properties of undefined (reading 'id')"), true)).toBe(false);
  expect(ehErroDeRede(new TypeError('NetworkError when attempting to fetch resource.'), true)).toBe(true);
});

test('chave da cópia offline é por mês, não por dia', () => {
  expect(chaveDoIntervalo('2025-12-20', '2029-02-28')).toBe(chaveDoIntervalo('2025-12-21', '2029-03-01').replace('2029-03', '2029-02'));
  expect(chaveDoIntervalo('2025-12-20', '2029-02-27')).toBe(chaveDoIntervalo('2025-12-21', '2029-02-28'));
});

// Auditoria 7: a biblioteca de login chama de AuthRetryableFetchError tanto a falta de rede (status 0) quanto a
// resposta 500 do servidor; pelo nome, o 500 aparecia como "Sem conexão".
test('Entrar: servidor com erro não é "Sem conexão"; sem resposta é; 400 é senha', () => {
  const retentavel = (status: number) => Object.assign(new Error('{}'), { name: 'AuthRetryableFetchError', status });
  expect(mensagemDeEntrada(retentavel(500), true)).toBe(SERVIDOR_ENTRAR);
  expect(mensagemDeEntrada(retentavel(503), true)).toBe(SERVIDOR_ENTRAR);
  expect(mensagemDeEntrada({ name: 'AuthApiError', status: 429, message: 'rate limit' }, true)).toBe(SERVIDOR_ENTRAR);
  expect(mensagemDeEntrada(retentavel(0), true)).toBe(SEM_INTERNET_ENTRAR);
  expect(mensagemDeEntrada(new TypeError('Failed to fetch'), true)).toBe(SEM_INTERNET_ENTRAR);
  expect(mensagemDeEntrada({ name: 'AuthApiError', status: 400, message: 'Invalid login credentials' }, false)).toBe(SEM_INTERNET_ENTRAR);
  expect(mensagemDeEntrada({ name: 'AuthApiError', status: 400, message: 'Invalid login credentials' }, true)).toBe(SENHA_ENTRAR);
});
