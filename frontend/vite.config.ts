import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { networkInterfaces } from 'os'

// The PC's LAN address, so the QR code on the TV works even when the host page is opened on localhost.
function lanIp(): string {
  const skip = /vEthernet|WSL|VirtualBox|VMware|Docker|Hyper-V|Loopback|Tailscale|ZeroTier/i
  const found: string[] = []
  for (const [name, list] of Object.entries(networkInterfaces())) {
    if (skip.test(name)) continue
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) found.push(a.address)
  }
  return found.find((a) => a.startsWith('192.168.')) ?? found.find((a) => a.startsWith('10.')) ?? found[0] ?? ''
}

export default defineConfig({
  plugins: [react()],
  define: { __LAN_IP__: JSON.stringify(lanIp()) },
  server: {
    port: Number(process.env.VITE_PORT) || 5173,
    strictPort: !!process.env.VITE_PORT,
    host: true,
    proxy: {
      '/socket.io': { target: `http://localhost:${process.env.BACKEND_PORT || 3000}`, ws: true }
    }
  }
});
