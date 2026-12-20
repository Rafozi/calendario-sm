import { X } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { buscarPorNome } from '../../dominio/busca';
import { hojeBrasil, somarDias } from '../../dominio/datas';
import { anteriores, proximos } from '../../dominio/lista';
import type { Registro } from '../../dominio/tipos';
import { useDadosCalendario } from '../useDadosCalendario';
import RegistroItem from './RegistroItem';
import { plural } from '../../dominio/plural';

/** Busca de registros pelo nome, de 3 anos atrás a 2 anos à frente (o banco já limita o que cada nível vê). */
export default function BuscaRegistros({ aoEscolher, aoFechar }: { aoEscolher(r: Registro): void; aoFechar(): void }) {
  const hoje = hojeBrasil();
  const [termo, setTermo] = useState('');
  const adiado = useDeferredValue(termo);
  const campo = useRef<HTMLInputElement>(null);
  const [de, ate] = useMemo(() => [somarDias(hoje, -1100), somarDias(hoje, 800)], [hoje]);
  const { tipos, registros, carregando } = useDadosCalendario(de, ate);
  const porTipo = useMemo(() => new Map(tipos.map((t) => [t.id, t])), [tipos]);

  useEffect(() => { campo.current?.focus(); }, []);

  const achados = useMemo(() => buscarPorNome(registros, adiado, hoje), [registros, adiado, hoje]);
  // mesma ordem da busca: próximos do mais perto ao mais longe, depois anteriores do mais recente
  const grupos = useMemo(() => [...proximos(achados, hoje), ...anteriores(achados, hoje)], [achados, hoje]);
  const buscando = termo.trim().length > 0;

  return (
    <div className="busca" role="search">
      <div className="busca-campo">
        <input ref={campo} type="search" value={termo} onChange={(e) => setTermo(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') aoFechar(); }}
          placeholder="Buscar pelo nome" aria-label="Buscar registro pelo nome" enterKeyHint="search" autoComplete="off" />
        <button type="button" className="fantasma icone" onClick={aoFechar} aria-label="Fechar busca"><X aria-hidden /></button>
      </div>
      <div aria-live="polite">
        {!buscando ? null
          : carregando ? <p className="sutil busca-status">Carregando…</p>
          : achados.length === 0 ? <p className="sutil busca-status">Nada encontrado para “{termo.trim()}”.</p>
          : (
            <>
              <p className="sutil busca-status">{achados.length === 50 ? 'Mostrando os 50 primeiros' : plural(achados.length, 'encontrado')}</p>
              {/* o mês atual pode aparecer duas vezes (próximos e anteriores): a chave leva a posição */}
              {grupos.map((g, i) => (
                <section key={`${i}:${g.chave}`} className="busca-grupo">
                  <h3>{g.titulo}</h3>
                  <div className="lista-linhas">
                    {g.itens.map((r) => (
                      <RegistroItem key={r.id} registro={r} tipo={porTipo.get(r.tipo_id)} hoje={hoje} aoClicar={() => aoEscolher(r)} />
                    ))}
                  </div>
                </section>
              ))}
            </>
          )}
      </div>
    </div>
  );
}
