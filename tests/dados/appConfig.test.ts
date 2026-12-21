import { expect, test, vi } from 'vitest';
vi.mock('../../src/dados/supabase', () => ({ supabase: {} }));
import { DIAS_SEM_BACKUP, avisoDeBackup, backupAtrasado, diasDesdeOBackup, lerConfig } from '../../src/dados/appConfig';

const AGORA = new Date('2026-12-21T12:00:00Z');
const haDias = (n: number, maisMs = 0) => new Date(AGORA.getTime() - n * 86_400_000 - maisMs).toISOString();

test('lerConfig: tira das linhas de app_config o que o app usa', () => {
  expect(lerConfig([
    { chave: 'versao_minima', valor: '23' }, { chave: 'versao_banco', valor: '24' }, { chave: 'ultimo_backup', valor: ' 2026-12-20T09:00:00Z ' },
  ])).toEqual({ versaoMinima: 23, versaoBanco: 24, ultimoBackup: '2026-12-20T09:00:00Z' });
});

test('lerConfig: linha ausente ou valor ilegível vira null; backup vazio continua vazio (nunca rodou)', () => {
  expect(lerConfig([])).toEqual({ versaoMinima: null, versaoBanco: null, ultimoBackup: null });
  expect(lerConfig([{ chave: 'versao_banco', valor: 'abc' }, { chave: 'versao_minima', valor: '' }, { chave: 'ultimo_backup', valor: '' }]))
    .toEqual({ versaoMinima: null, versaoBanco: null, ultimoBackup: '' });
});

test('backup atrasado: nunca rodou, data ilegível ou mais de 8 dias', () => {
  expect(DIAS_SEM_BACKUP).toBe(8);
  expect(backupAtrasado('', AGORA)).toBe(true);
  expect(backupAtrasado(null, AGORA)).toBe(true);
  expect(backupAtrasado('não é data', AGORA)).toBe(true);
  expect(backupAtrasado(haDias(8, 1000), AGORA)).toBe(true);
  expect(backupAtrasado(haDias(30), AGORA)).toBe(true);
});

test('backup em dia: até 8 dias exatos (o semanal com um dia de folga) e relógio adiantado', () => {
  expect(backupAtrasado(haDias(0), AGORA)).toBe(false);
  expect(backupAtrasado(haDias(7), AGORA)).toBe(false);
  expect(backupAtrasado(haDias(8), AGORA)).toBe(false);
  expect(backupAtrasado(haDias(-1), AGORA)).toBe(false);
});

test('dias desde o backup: inteiros, nunca negativos, null sem data', () => {
  expect(diasDesdeOBackup(haDias(9, 3_600_000), AGORA)).toBe(9);
  expect(diasDesdeOBackup(haDias(0, 3_600_000), AGORA)).toBe(0);
  expect(diasDesdeOBackup(haDias(-2), AGORA)).toBe(0);
  expect(diasDesdeOBackup('', AGORA)).toBeNull();
  expect(diasDesdeOBackup('x', AGORA)).toBeNull();
});

test('texto do aviso: só quando atrasado', () => {
  expect(avisoDeBackup(haDias(3), AGORA)).toBeNull();
  expect(avisoDeBackup(haDias(12), AGORA)).toBe('Último backup: há 12 dias. Confira em GitHub → Actions → Backup.');
  expect(avisoDeBackup('', AGORA)).toBe('Nenhum backup registrado ainda. Confira em GitHub → Actions → Backup.');
});
