import { useMemo, useState } from 'react';
import { definirAtiva } from '../../dados/premissas';
import { deISO, hojeBrasil } from '../../dominio/datas';
import { validar } from '../../dominio/motor/validar';
import ListaAlertas from '../componentes/ListaAlertas';
import { useContextoAnos } from '../useContextoAnos';

export default function Premissas() {
  const [ano, setAno] = useState(() => deISO(hojeBrasil()).ano);
  const anos = useMemo(() => [ano], [ano]);
  const { premissas, tipos, registros, carregando, erro, recarregar } = useContextoAnos(anos);
  const [erroSalvar, setErroSalvar] = useState('');

  const alertas = useMemo(() => validar({ ano, premissas, tipos, registros }), [ano, premissas, tipos, registros]);
  const obrig = alertas.filter((a) => a.forca === 'obrigatoria').length;
  const grupos = premissas
    .map((p) => ({ p, lista: alertas.filter((a) => a.premissaId === p.id) }))
    .filter((g) => g.lista.length > 0);

  async function alternar(id: string, ativa: boolean) {
    setErroSalvar('');
    try { await definirAtiva(id, ativa); await recarregar(); } catch { setErroSalvar('Não foi possível salvar. Tente de novo.'); }
  }

  return (
    <section>
      <h1 style={{ fontSize: '1.3rem' }}>Premissas</h1>
      <p>
        <button className="secundario" onClick={() => setAno((a) => a - 1)} aria-label="Ano anterior">◀</button>
        {' '}<strong>Ano {ano}</strong>{' '}
        <button className="secundario" onClick={() => setAno((a) => a + 1)} aria-label="Próximo ano">▶</button>
      </p>
      {erro && <p className="erro">{erro}</p>}
      {carregando ? <p className="carregando">Carregando…</p> : (
        <>
          <h2 style={{ fontSize: '1.1rem' }}>Alertas de {ano}</h2>
          {alertas.length === 0
            ? <p>Nenhum alerta em {ano}.</p>
            : <p>{obrig} obrigatórios · {alertas.length - obrig} preferências</p>}
          {grupos.map(({ p, lista }) => (
            <div key={p.id}>
              <h3 style={{ fontSize: '.95rem', marginBottom: 0 }}>{p.descricao}</h3>
              <ListaAlertas alertas={lista} />
            </div>
          ))}
          <h2 style={{ fontSize: '1.1rem' }}>Premissas cadastradas</h2>
          {erroSalvar && <p className="erro">{erroSalvar}</p>}
          {premissas.map((p) => (
            <div key={p.id} className={`premissa${p.ativa ? '' : ' inativa'}`}>
              <input type="checkbox" checked={p.ativa} aria-label={p.descricao}
                onChange={(e) => alternar(p.id, e.target.checked)} />
              <span className={`forca ${p.forca}`}>{p.forca === 'obrigatoria' ? 'Obrigatória' : 'Preferência'}</span>
              <span>{p.descricao}</span>
            </div>
          ))}
          <p style={{ color: '#6b7280' }}>Criar e editar premissas chega numa próxima versão.</p>
        </>
      )}
    </section>
  );
}
