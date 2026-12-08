import { Phone } from './screens/Phone';
import { Tv } from './screens/Tv';

export function App() {
  const code = new URLSearchParams(location.search).get('code');
  return code ? <Phone code={code.toUpperCase()} /> : <Tv />;
}
