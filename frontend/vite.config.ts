import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { partyKit } from 'party-kit/vite';

// partyKit(): LAN address for the QR code, network-visible dev server, proxy to the backend, single React copy.
// Ports default to 5173 / 3000; the party-kit Taskfile runs this game on 5176 / 3102 next to the lobby.
export default defineConfig({
  plugins: [react(), partyKit({ backendPort: Number(process.env.BACKEND_PORT) || 3000, port: Number(process.env.VITE_PORT) || 5173 })]
});
