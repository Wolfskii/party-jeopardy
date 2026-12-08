declare const __LAN_IP__: string;

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
const lanIp = (): string => (typeof __LAN_IP__ === 'string' ? __LAN_IP__ : '');

/** True when the host page is on localhost and no LAN address is known, so phones cannot reach it. */
export function joinUrlUnreachable(): boolean {
  return LOCAL_HOSTS.includes(window.location.hostname) && !lanIp();
}

/** The URL phones open to join. On localhost the PC's LAN address (found by Vite at startup) replaces the host. */
export function getJoinUrl(roomCode: string): string {
  const url = new URL(window.location.href);
  if (LOCAL_HOSTS.includes(url.hostname) && lanIp()) url.hostname = lanIp();
  url.search = '';
  url.hash = '';
  url.searchParams.set('code', roomCode.toUpperCase());
  return url.toString();
}
