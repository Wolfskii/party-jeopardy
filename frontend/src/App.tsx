import { ConnectionBanner, usePartyConnection } from 'party-kit/client';
import { Phone } from './screens/Phone';
import { Tv } from './screens/Tv';
import type { RoomState } from './shared/types';

/** Party Jeopardy on its own (development). In a party, party-kit's lobby app shows these screens. */
export function App() {
  const code = new URLSearchParams(location.search).get('code')?.toUpperCase();
  const conn = usePartyConnection<RoomState>(code ? 'player' : 'host', code, { storagePrefix: 'pjy' });
  return (
    <>
      <ConnectionBanner connected={conn.connected} restoring={conn.restoring && !!conn.state} />
      {code ? <Phone conn={conn} code={code} /> : <Tv conn={conn} />}
    </>
  );
}
