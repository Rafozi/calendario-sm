import { Component, type ErrorInfo, type ReactNode } from 'react';
import { registrarErro } from '../../dados/erros';
import { atualizarERecarregar, haVersaoNovaEsperando } from '../atualizarApp';

const MARCA = 'calmr:recarregou-por-erro';

/** Falha ao baixar uma parte do app (em geral: saiu uma versão nova e os arquivos antigos sumiram). */
export function ehErroDeCarregamento(e: unknown): boolean {
  const msg = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  return /ChunkLoadError|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i.test(msg);
}

interface Estado { erro: unknown }

/**
 * Sem isto, um erro de tela deixa a página em branco, e no iPhone instalado não há botão de recarregar.
 * Erro de carregamento recarrega sozinho uma única vez (marcador na sessionStorage evita laço).
 */
export default class FronteiraDeErro extends Component<{ children: ReactNode }, Estado> {
  state: Estado = { erro: null };

  static getDerivedStateFromError(erro: unknown): Estado { return { erro }; }

  componentDidCatch(erro: unknown, info: ErrorInfo) {
    console.error('Erro na tela', erro, info.componentStack);
    // guarda no banco para investigar depois (mensagem, tela, versão); nunca lança nem atrasa a tela de erro
    void registrarErro(erro, { pilhaDosComponentes: info.componentStack });
    // Uma única tentativa automática (marcador na sessionStorage evita laço): erro de carregamento de
    // parte do app, ou qualquer erro com uma versão nova já baixada esperando (o app antigo pode não
    // entender dados gravados pela versão nova, ex.: um modelo de premissa novo).
    const tentar = () => {
      try {
        if (!sessionStorage.getItem(MARCA)) { sessionStorage.setItem(MARCA, '1'); void atualizarERecarregar(); }
      } catch { /* sem sessionStorage: mostra a tela de erro */ }
    };
    if (ehErroDeCarregamento(erro)) tentar();
    else void haVersaoNovaEsperando().then((sim) => { if (sim) tentar(); });
  }

  componentDidMount() {
    // carregou bem depois de uma recarga automática: libera para a próxima vez
    setTimeout(() => { try { if (!this.state.erro) sessionStorage.removeItem(MARCA); } catch { /* ignora */ } }, 10000);
  }

  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <section className="erro-tela" role="alert">
        <h1>Algo deu errado</h1>
        <p>A tela não pôde ser mostrada. Atualizar o app costuma resolver.</p>
        <button type="button" className="botao" onClick={() => void atualizarERecarregar()}>Atualizar o app</button>
      </section>
    );
  }
}
