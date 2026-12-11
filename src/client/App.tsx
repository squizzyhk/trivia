/**
 * Frozen root App component — minimal pathname router for the five surfaces:
 * `/`, `/host`, `/display`, `/play`, `/dev`.
 */

import { DevPlayground } from './surfaces/dev/DevPlayground';
import { DisplayPage } from './surfaces/display/DisplayPage';
import { HomePage } from './surfaces/home/HomePage';
import { HostPage } from './surfaces/host/HostPage';
import { TeamPage } from './surfaces/team/TeamPage';

export interface AppProps {
  /** Optional pathname override (defaults to `window.location.pathname`). */
  pathname?: string;
}

function normalizePath(raw: string): string {
  const trimmed = raw.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

export function App({ pathname }: AppProps = {}) {
  const resolved = normalizePath(
    pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/'),
  );

  switch (resolved) {
    case '/host':
      return <HostPage />;
    case '/display':
      return <DisplayPage />;
    case '/play':
      return <TeamPage />;
    case '/dev':
      return <DevPlayground />;
    case '/':
    default:
      return <HomePage />;
  }
}

export default App;
