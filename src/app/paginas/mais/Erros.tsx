import { Trash2 } from 'lucide-react';
import { limparErros, listarErros, type ErroDoApp } from '../../../dados/erros';
import { plural } from '../../../dominio/plural';
import { useConfirmacao } from '../../componentes/Confirmacao';
import EstadoCarga from '../../componentes/EstadoCarga';
import { Voltar } from '../../componentes/Voltar';
import { useAcao, useCarregar } from '../../useCarregar';

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });

/** A partir deste tamanho a mensagem costuma passar das 3 linhas da lista: os detalhes a repetem inteira. */
const MENSAGEM_CURTA = 120;
const temDetalhes = (e: ErroDoApp) => !!e.pilha || !!e.agente || e.mensagem.length > MENSAGEM_CURTA;

/** O que o app registrou quando uma tela quebrou no aparelho de alguém: para investigar depois. Só o nível Edição. */
export default function Erros() {
  const carga = useCarregar(listarErros);
  const erros = carga.dados ?? [];
  const acao = useAcao();
  const [dialogo, confirmar] = useConfirmacao();

  async function limpar() {
    if (erros.length === 0) return;
    const ok = await confirmar({
      titulo: `Limpar ${plural(erros.length, 'erro')}?`,
      texto: 'A lista é só para investigar problemas. Limpar não muda nada no calendário e não dá para desfazer.',
      acao: 'Limpar',
    });
    if (!ok) return;
    // até o mais novo da lista: o que chegar enquanto isso fica
    await acao.executar(async () => { await limparErros(erros[0].criado_em); await carga.recarregar(); },
      'Lista de erros limpa.', 'Não foi possível limpar. Tente de novo.');
  }

  return (
    <section>
      {dialogo}
      <Voltar para="/mais" />
      <header className="cabecalho">
        <h1>Erros do app</h1>
        {erros.length > 0 && (
          <button type="button" className="perigo" onClick={limpar} disabled={acao.ocupado}><Trash2 aria-hidden /> Limpar</button>
        )}
      </header>
      <p className="sutil">Quando uma tela quebra no aparelho de alguém, o app guarda aqui a mensagem, quem estava usando, a tela e a versão. Em “ver detalhes” fica a pilha do erro, para quem for investigar.</p>
      {acao.erro && <p className="erro" role="alert">{acao.erro}</p>}
      <EstadoCarga carregando={carga.carregando} erro={carga.erro} vazio={erros.length === 0} oQue="os erros"
        textoVazio="Nenhum erro registrado." aoTentarDeNovo={carga.tentarDeNovo}>
        <div className="lista-linhas erros-app">
          {erros.map((e) => (
            <div key={e.id} className="linha">
              <span className="cresce">
                {/* a mensagem pode ter 2.000 letras: na lista aparecem 3 linhas, e inteira em "ver detalhes" */}
                <span className="mensagem">{e.mensagem}</span>
                <small>
                  <span className="num">{quando(e.criado_em)}</span>
                  {' · '}{e.quem || (e.usuario ? 'pessoa sem cadastro' : 'pessoa não informada')}
                  {' · '}{e.tela || 'tela não informada'}
                  {e.versao_app !== null && <>{' · '}versão {e.versao_app}</>}
                </small>
                {temDetalhes(e) && (
                  <details>
                    <summary>ver detalhes</summary>
                    {e.mensagem.length > MENSAGEM_CURTA && <pre>{e.mensagem}</pre>}
                    {e.pilha && <pre aria-label="Pilha do erro">{e.pilha}</pre>}
                    {e.agente && <small>Aparelho: {e.agente}</small>}
                  </details>
                )}
              </span>
            </div>
          ))}
        </div>
      </EstadoCarga>
    </section>
  );
}
