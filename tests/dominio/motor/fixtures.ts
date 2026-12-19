import type { Registro, TipoRegistro } from '../../../src/dominio/tipos';
import type { ContextoAno, Forca, Modelo, Premissa } from '../../../src/dominio/motor/tipos';

export const T = {
  escala: 't-escala', transmissao: 't-transmissao', anual: 't-anual', casal: 't-casal',
  instrutiva: 't-instrutiva', ci: 't-ci', direcao: 't-direcao', quad: 't-quad',
  extra: 't-extra', casamento: 't-casamento', lua: 't-lua',
};
const ev = (id: string, nome: string, e_sessao = true): TipoRegistro =>
  ({ id, codigo: null, nome, categoria: 'evento', cor: '#000000', e_sessao });
export const tipos: TipoRegistro[] = [
  ev(T.escala, 'Sessão de Escala'), ev(T.transmissao, 'Transmissão da Assistência'),
  ev(T.anual, 'Sessão de Escala Anual'), ev(T.casal, 'Sessão de Casal'),
  ev(T.instrutiva, 'Sessão Instrutiva'), ev(T.ci, 'Sessão de Caráter Instrutivo'),
  ev(T.direcao, 'Sessão da Direção'), ev(T.quad, 'Sessão do Quadro de Mestres'),
  ev(T.extra, 'Sessão Extra (irmandade)'), ev(T.casamento, 'Casamento', false),
  { id: T.lua, codigo: 'lua', nome: 'Fase da Lua', categoria: 'informacao', cor: '#000000', e_sessao: false },
];

let seq = 0;
export function reg(tipo_id: string, data: string, extra: Partial<Registro> = {}): Registro {
  seq += 1;
  return {
    id: `r${seq}`, tipo_id, data, hora: null, titulo: 'x', descricao: null,
    status: tipo_id === T.lua ? null : 'confirmado', origem: 'manual',
    chave_geracao: null, atualizado_em: '', ...extra,
  };
}

export function premissa(modelo: Modelo, tipo_alvo_id: string | null, parametros: object,
  forca: Forca = 'obrigatoria', id = `p-${modelo}`): Premissa {
  return { id, modelo, tipo_alvo_id, parametros: parametros as Record<string, unknown>,
    forca, ativa: true, descricao: '', ordem: 0 };
}

export const ctx = (registros: Registro[], premissas: Premissa[] = [], ano = 2027): ContextoAno =>
  ({ ano, premissas, tipos, registros });
