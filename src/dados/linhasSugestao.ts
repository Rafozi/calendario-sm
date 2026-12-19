import type { Sugestao } from '../dominio/motor/gerar';

export const paraLinhasSugestao = (s: Sugestao[]) => s.map((x) => ({
  tipo_id: x.tipoId, data: x.data, hora: x.hora, titulo: x.titulo, descricao: x.motivo,
  status: 'pendente' as const, origem: 'motor' as const, premissa_id: x.premissaId, chave_geracao: x.chaveGeracao,
}));
