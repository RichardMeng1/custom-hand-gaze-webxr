import https from 'https';
import fs from 'fs';
import path from 'path';
import { WebSocketServer } from 'ws';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3009;

// Read self-signed cert
const certPath = path.join(__dirname, 'cert.pem');
const keyPath = path.join(__dirname, 'key.pem');

if (!fs.existsSync(certPath) || !fs.existsSync(keyPath)) {
  console.error('Missing cert.pem or key.pem. Generate them with:');
  console.error('  cd manifold-ws-test');
  console.error('  openssl req -x509 -newkey rsa:2048 -keyout key.pem -out cert.pem -days 365 -nodes -subj "/CN=localhost"');
  process.exit(1);
}

const MIME = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
};

// HTTPS server (serves control.html locally + needed for wss://)
const server = https.createServer({
  key: fs.readFileSync(keyPath),
  cert: fs.readFileSync(certPath),
}, (req, res) => {
  let filePath = req.url === '/' ? '/control.html' : req.url.split('?')[0];
  filePath = path.join(__dirname, filePath);
  const ext = path.extname(filePath);

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'text/plain' });
    res.end(data);
  });
});

// WebSocket server on top of HTTPS
const wss = new WebSocketServer({ server });

wss.on('connection', (ws, req) => {
  const origin = req.headers.origin || 'unknown';
  console.log(`Client connected (origin: ${origin}). Total: ${wss.clients.size}`);

  ws.on('message', (raw) => {
    // Broadcast to all OTHER clients
    const msg = raw.toString();
    for (const client of wss.clients) {
      if (client !== ws && client.readyState === 1) {
        client.send(msg);
      }
    }
    console.log('Broadcast:', msg);
  });

  ws.on('close', () => {
    console.log(`Client disconnected. Total: ${wss.clients.size}`);
  });
});

server.listen(PORT, () => {
  console.log('');
  console.log('=== WebSocket Test Server (wss://) ===');
  console.log('');
  console.log(`  Controller: https://localhost:${PORT}/control.html`);
  console.log(`  WebSocket:  wss://localhost:${PORT}`);
  console.log('');
  console.log('IMPORTANT: Before connecting from Manifold, visit');
  console.log(`  https://localhost:${PORT}`);
  console.log('in your browser and accept the self-signed certificate.');
  console.log('');
});
