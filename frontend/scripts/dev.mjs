import { spawn } from 'node:child_process';
import { createServer } from 'vite';

const cli = './node_modules/tailwindcss/lib/cli.js';
const args = ['-i', './src/styles.css', '-o', './src/tailwind.css'];
const initial = spawn(process.execPath, [cli, ...args], { stdio: 'inherit' });
const code = await new Promise(resolve => initial.on('exit', resolve));
if (code !== 0) process.exit(code ?? 1);
// Vite selects the next free port; Wails discovers the printed URL automatically.
let watcher;
let server;
async function stop() { watcher?.kill(); await server?.close(); process.exit(0); }
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.on('exit', () => watcher?.kill());

try {
  server = await createServer({ server: { host: '127.0.0.1', port: 5173, strictPort: false } });
  await server.listen();
  server.printUrls();
  // Start the watcher only after Vite has started successfully.
  watcher = spawn(process.execPath, [cli, ...args, '--watch=always'], { stdio: 'inherit' });
} catch (error) {
  watcher?.kill();
  await server?.close();
  console.error(error);
  process.exit(1);
}
