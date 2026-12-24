import { useCallback, useEffect, useState } from 'react';
import { Layout } from './components/Layout.tsx';
import { useAuth } from './hooks/useAuth.ts';
import { HomePage } from './pages/HomePage.tsx';
import { MatchesPage } from './pages/MatchesPage.tsx';
import { MatchCentrePage } from './pages/MatchCentrePage.tsx';
import { ScorerPage } from './pages/ScorerPage.tsx';
import { TournamentsPage } from './pages/TournamentsPage.tsx';
import { TeamsPage } from './pages/TeamsPage.tsx';
import { GroundsPage, PlayersPage, RankingsPage } from './pages/PlayersPage.tsx';
import { AdminPage, ProfilePage } from './pages/ProfileAndAdminPages.tsx';

export default function App() {
  const [path, setPath] = useState<string>(() => window.location.pathname || '/');
  const { appUser, isAdmin, signIn, signOut } = useAuth();

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((nextPath: string) => {
    if (nextPath !== window.location.pathname) {
      window.history.pushState({}, '', nextPath);
      setPath(nextPath);
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const matchCentre = path.match(/^\/matches\/([^/]+)$/);
  const scorerMatch = path.match(/^\/scorer\/matches\/([^/]+)(?:\/setup)?$/);
  const tournamentDetail = path.match(/^\/tournaments\/([^/]+)$/);
  const teamDetail = path.match(/^\/teams\/([^/]+)$/);
  const playerDetail = path.match(/^\/players\/([^/]+)$/);

  let page = <HomePage navigate={navigate} />;

  if (path === '/live') {
    page = <MatchesPage defaultStatus="LIVE" navigate={navigate} />;
  } else if (path === '/results') {
    page = <MatchesPage defaultStatus="COMPLETED" navigate={navigate} />;
  } else if (path === '/upcoming') {
    page = <MatchesPage defaultStatus="UPCOMING" navigate={navigate} />;
  } else if (path === '/matches') {
    page = <MatchesPage defaultStatus="ALL" navigate={navigate} />;
  } else if (matchCentre) {
    page = <MatchCentrePage matchId={matchCentre[1]} navigate={navigate} />;
  } else if (scorerMatch) {
    page = <ScorerPage matchId={scorerMatch[1]} navigate={navigate} appUser={appUser} onSignIn={() => void signIn()} />;
  } else if (path === '/scorer') {
    page = <ScorerPage navigate={navigate} appUser={appUser} onSignIn={() => void signIn()} />;
  } else if (tournamentDetail) {
    page = <TournamentsPage tournamentId={tournamentDetail[1]} navigate={navigate} appUser={appUser} onSignIn={() => void signIn()} />;
  } else if (path === '/tournaments' || path.startsWith('/organizer')) {
    page = <TournamentsPage navigate={navigate} appUser={appUser} onSignIn={() => void signIn()} />;
  } else if (teamDetail) {
    page = <TeamsPage teamId={teamDetail[1]} navigate={navigate} appUser={appUser} onSignIn={() => void signIn()} />;
  } else if (path === '/teams' || path === '/my-teams') {
    page = <TeamsPage navigate={navigate} appUser={appUser} onSignIn={() => void signIn()} />;
  } else if (playerDetail) {
    page = <PlayersPage playerId={playerDetail[1]} navigate={navigate} />;
  } else if (path === '/players') {
    page = <PlayersPage navigate={navigate} />;
  } else if (path === '/rankings') {
    page = <RankingsPage navigate={navigate} />;
  } else if (path === '/grounds') {
    page = <GroundsPage />;
  } else if (path === '/profile' || path === '/dashboard' || path === '/login' || path === '/register') {
    page = <ProfilePage appUser={appUser} onSignIn={() => void signIn()} navigate={navigate} />;
  } else if (path.startsWith('/admin')) {
    page = <AdminPage isAdmin={isAdmin} />;
  }

  return (
    <Layout
      currentPath={path}
      navigate={navigate}
      appUser={appUser}
      isAdmin={isAdmin}
      onSignIn={() => void signIn()}
      onSignOut={() => void signOut()}
    >
      {page}
    </Layout>
  );
}
