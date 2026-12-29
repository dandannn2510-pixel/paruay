// Preview the built POS only on this computer. The demo needs no cloud credentials.
import { preview } from 'vite';
const server = await preview({
  configFile: false,
  preview: { host: '127.0.0.1', port: 4173, strictPort: true, open: false },
});
server.printUrls();
