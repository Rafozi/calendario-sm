import { useState } from 'react';
import { listarTipos } from '../../../dados/cadastros';
import { listarRegistrosParaExportar, montarBackup } from '../../../dados/exportar';
import { anoDePlanejamento, deISO, hojeBrasil } from '../../../dominio/datas';
import { nomeArquivo, registrosParaCsv } from '../../../dominio/exportar';
import { Voltar } from '../../componentes/Voltar';
import { SEM_CONEXAO, comRede, ehErroDeRede } from '../../erroDeRede';

const TODOS = 'todos';

function baixar(conteudo: string, nome: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = document.createElement('a');
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Exportar() {
  const anoAtual = deISO(hojeBrasil()).ano;
  const anos = [anoAtual - 1, anoAtual, anoAtual + 1, anoAtual + 2];
  const [ano, setAno] = useState(String(anoDePlanejamento()));
  const [incluirDescartados, setIncluirDescartados] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  async function executar(acao: () => Promise<void>) {
    setOcupado(true); setErro('');
    // sem internet falha na hora, em vez de ficar em "Preparando…" até a renovação do login desistir
    try { await comRede(acao); }
    catch (e) { setErro(ehErroDeRede(e) ? SEM_CONEXAO : 'Não foi possível exportar. Confira a internet e tente de novo.'); }
    finally { setOcupado(false); }
  }

  const baixarCsv = () => executar(async () => {
    const [de, ate] = ano === TODOS ? ['0001-01-01', '9999-12-31'] : [`${ano}-01-01`, `${ano}-12-31`];
    const [registros, tipos] = await Promise.all([listarRegistrosParaExportar(de, ate), listarTipos()]);
    const lista = incluirDescartados ? registros : registros.filter((r) => r.status !== 'descartado');
    baixar(registrosParaCsv(lista, tipos), nomeArquivo(`calendario-${ano}`, hojeBrasil(), 'csv'), 'text/csv;charset=utf-8');
  });

  const baixarBackup = () => executar(async () => {
    const b = await montarBackup();
    baixar(JSON.stringify(b, null, 2), nomeArquivo('backup-calendario', hojeBrasil(), 'json'), 'application/json');
  });

  return (
    <section>
      <Voltar para="/mais" />
      <h1>Exportar dados</h1>

      <h2>Planilha (CSV)</h2>
      <label>Ano
        <select value={ano} onChange={(e) => setAno(e.target.value)}>
          {anos.map((a) => <option key={a} value={String(a)}>{a}</option>)}
          <option value={TODOS}>Todos os anos</option>
        </select>
      </label>
      <label className="marcar">
        <input type="checkbox" checked={incluirDescartados} onChange={(e) => setIncluirDescartados(e.target.checked)} />
        Incluir descartados
      </label>
      <button type="button" onClick={baixarCsv} disabled={ocupado}>Baixar CSV</button>

      <h2>Backup completo (JSON)</h2>
      <p>Todas as tabelas que você vê no app, para guardar ou restaurar.</p>
      <button type="button" onClick={baixarBackup} disabled={ocupado}>Baixar backup</button>

      {ocupado && <p className="carregando" role="status">Preparando…</p>}
      {erro && <p className="erro" role="alert">{erro}</p>}
    </section>
  );
}
