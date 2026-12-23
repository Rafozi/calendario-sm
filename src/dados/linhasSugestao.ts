import type { Sugestao } from '../dominio/motor/gerar';

/**
 * As linhas que o Gerar grava. `data_gerada` é a data que ele calculou: nasce igual a `data` e nunca mais muda (o banco
 * não deixa o app alterar, migração 29). Movida a sugestão, é por ela que o Refazer sabe avisar "você mudou de dia".
 */
export const paraLinhasSugestao = (s: Sugestao[]) => s.map((x) => ({
  tipo_id: x.tipoId, data: x.data, hora: x.hora, titulo: x.titulo, descricao: x.motivo,
  status: x.status, origem: 'motor' as const, premissa_id: x.premissaId, chave_geracao: x.chaveGeracao,
  data_gerada: x.data,
}));
