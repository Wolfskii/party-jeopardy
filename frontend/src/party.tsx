import '@fontsource/anton';
import '@fontsource/caveat-brush';
import type { PartyGameUi } from 'party-kit/client';
import { Phone } from './screens/Phone';
import { Tv } from './screens/Tv';
import css from './styles/app.css?inline';

/** Party Jeopardy's screens for party-kit's party app (the server side is `jeopardyGame` in the backend). */
export const jeopardyUi: PartyGameUi = { id: 'party-jeopardy', css, Tv, Phone };
