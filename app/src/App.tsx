import { Notifications } from './ui/Notifications';
import { Confirmation } from './ui/Confirmation';
import { SessionProvider, useSession } from './etat/Session';
import { DonneesProvider } from './etat/Donnees';
import { Connexion } from './screens/Connexion';
import { Coque } from './screens/Coque';

export function App() {
  return (
    <Notifications>
      <Confirmation>
        <SessionProvider>
          <Ecran />
        </SessionProvider>
      </Confirmation>
    </Notifications>
  );
}

function Ecran() {
  const { etat } = useSession();
  switch (etat.ecran) {
    case 'chargement':
      return <div id="login-screen"><div className="spinner" /></div>;
    case 'accueil':
      return <Connexion key={etat.erreur} erreurInitiale={etat.erreur} />;
    case 'connecte':
      return <DonneesProvider><Coque /></DonneesProvider>;
  }
}
