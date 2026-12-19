import { CalendarCog, CalendarHeart, ChevronRight, CircleUserRound, Download, Link2, LogOut, Palette, ShieldCheck, Users, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useSessao } from '../../sessao';

const ITENS: [string, string, LucideIcon][] = [
  ['/mais/usuarios', 'Usuários', Users],
  ['/mais/convites', 'Convites', Link2],
  ['/mais/niveis', 'Níveis de acesso', ShieldCheck],
  ['/mais/tipos', 'Tipos de registro', Palette],
  ['/mais/aniversarios', 'Aniversários dos Mestres', CalendarHeart],
  ['/mais/informacoes', 'Gerar informações do ano', CalendarCog],
  ['/mais/exportar', 'Exportar dados', Download],
];

export default function Mais() {
  const { usuario, sair } = useSessao();
  return (
    <section>
      <h1>Mais</h1>
      <nav className="lista-linhas" aria-label="Administração">
        <Link className="linha" to="/conta">
          <CircleUserRound aria-hidden size={20} />
          <span className="cresce">Minha conta e biometria<small>{usuario?.nome}</small></span>
          <ChevronRight aria-hidden />
        </Link>
      </nav>
      <nav className="lista-linhas" aria-label="Cadastros" style={{ marginTop: '1rem' }}>
        {ITENS.map(([para, rotulo, Icone]) => (
          <Link key={para} className="linha" to={para}>
            <Icone aria-hidden size={20} />
            <span className="cresce">{rotulo}</span>
            <ChevronRight aria-hidden />
          </Link>
        ))}
      </nav>
      <p style={{ marginTop: '1.5rem' }}><button className="secundario" onClick={sair}><LogOut aria-hidden /> Sair</button></p>
    </section>
  );
}
