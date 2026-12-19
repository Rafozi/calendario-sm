import type { RascunhoPremissa } from '../dominio/motor/formulario';

export const paraLinhaPremissa = (r: RascunhoPremissa, ordem: number) => ({
  modelo: r.modelo, tipo_alvo_id: r.tipo_alvo_id, parametros: r.parametros,
  forca: r.forca, ativa: r.ativa, descricao: r.descricao.trim(), ordem,
});
