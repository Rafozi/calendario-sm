import { Bug, DatabaseBackup, CalendarCog, CalendarHeart, ChevronRight, CircleUserRound, Download, FileUp, Link2, LogOut, Palette, ShieldCheck, Smartphone, Users, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { avisoDeBackup } from '../../../dados/appConfig';
import { useSessao } from '../../sessao';
import { useUltimoBackup } from '../../useVersaoMinima';

const ITENS: [string, string, LucideIcon][] = [
  ['/mais/usuarios', 'Usuários', Users],
  ['/mais/convites', 'Convites', Link2],
  ['/mais/niveis', 'Perfis de acesso', ShieldCheck],
  ['/mais/tipos', 'Tipos de registro', Palette],
  ['/mais/aniversarios', 'Aniversários dos Mestres', CalendarHeart],
  ['/mais/informacoes', 'Gerar informações do ano', CalendarCog],
  ['/mais/importar-regional', 'Importar regional', FileUp],
  ['/mais/exportar', 'Exportar dados', Download],
  ['/mais/erros', 'Erros do app', Bug],
];

export default function Mais() {
  const { usuario, sair } = useSessao();
  // backup agendado: avisa quando nunca rodou ou passou de 8 dias (sem resposta do banco, não avisa)
  const ultimoBackup = useUltimoBackup();
  const backup = ultimoBackup === undefined ? null : avisoDeBackup(ultimoBackup);
  return (
    <section>
      <h1>Mais</h1>
      <nav className="lista-linhas" aria-label="Administração">
        <Link className="linha" to="/conta">
          <CircleUserRound aria-hidden size={20} />
          <span className="cresce">Minha conta e biometria<small>{usuario?.nome}</small></span>
          <ChevronRight aria-hidden />
        </Link>
        <Link className="linha" to="/instalar">
          <Smartphone aria-hidden size={20} />
          <span className="cresce">Como instalar no celular<small>iPhone e Android</small></span>
          <ChevronRight aria-hidden />
        </Link>
      </nav>
      <nav className="lista-linhas mt-1" aria-label="Cadastros">
        {ITENS.map(([para, rotulo, Icone]) => (
          <Link key={para} className="linha" to={para}>
            <Icone aria-hidden size={20} />
            <span className="cresce">{rotulo}</span>
            <ChevronRight aria-hidden />
          </Link>
        ))}
      </nav>
      {backup && <p className="sutil nota-backup" role="status"><DatabaseBackup aria-hidden size={16} /> {backup}</p>}
      <p className="mt-2"><button type="button" className="secundario" onClick={sair}><LogOut aria-hidden /> Sair</button></p>
    </section>
  );
}
