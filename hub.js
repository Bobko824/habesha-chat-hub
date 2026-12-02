const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const DIST_DIR = path.join(__dirname, 'build', 'web');

const onlinePresence = {}; // key -> { name, phone, role, lastSeen }
const roomMessages = {};   // roomId -> [ { sender, text, image, time } ]
const callSignals = [];    // [ { id, from, to, isVideo, isVip, time } ]

function normKey(name, phone) {
  const p = String(phone || '').replace(/[^\d+]/g, '').trim();
  if (p.length >= 6) return 'p:' + p;
  return 'u:' + String(name || '').trim().toLowerCase();
}

setInterval(() => {
  const cutoff = Date.now() - 90000;
  for (const k of Object.keys(onlinePresence)) {
    if (onlinePresence[k].lastSeen < cutoff) delete onlinePresence[k];
  }
}, 10000);

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
};

function readBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch (_) { resolve({}); }
    });
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  const urlPath = (req.url || '/').split('?')[0];

  if (urlPath === '/heartbeat' && req.method === 'POST') {
    const body = await readBody(req);
    const name = String(body.name || '').trim();
    const phone = String(body.phone || '').trim();
    if (name && name.toLowerCase() !== 'guest') {
      const key = normKey(name, phone);
      onlinePresence[key] = {
        name,
        phone,
        role: body.role || 'member',
        lastSeen: Date.now(),
      };
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, onlineUsers: Object.values(onlinePresence) }));
  }

  if (urlPath === '/send' && req.method === 'POST') {
    const body = await readBody(req);
    const roomId = String(body.roomId || 'default').trim();
    if (!roomMessages[roomId]) roomMessages[roomId] = [];
    const msg = {
      sender: String(body.sender || 'User').trim(),
      text: String(body.text || ''),
      image: String(body.image || ''),
      time: String(body.time || new Date().toLocaleTimeString()),
    };
    roomMessages[roomId].push(msg);
    if (roomMessages[roomId].length > 120) roomMessages[roomId].shift();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, message: msg }));
  }

  if (urlPath === '/call-signal' && req.method === 'POST') {
    const body = await readBody(req);
    callSignals.push({
      id: 'call_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      from: String(body.from || 'User').trim(),
      to: String(body.to || '').trim(),
      isVideo: !!body.isVideo,
      isVip: !!body.isVip,
      time: new Date().toLocaleTimeString(),
    });
    if (callSignals.length > 50) callSignals.shift();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true }));
  }

  if ((urlPath === '/state' || urlPath === '/sync') && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({
        ok: true,
        onlineUsers: Object.values(onlinePresence),
        rooms: roomMessages,
        callSignals: callSignals.slice(-25),
      }));
    }
    if (false && urlPath === '/sync' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({
      ok: true,
      onlineUsers: Object.values(onlinePresence),
      rooms: roomMessages,
      callSignals: callSignals.slice(-25),
    }));
  }

  const safeRel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  let filePath = path.join(DIST_DIR, safeRel);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }
  if (!fs.existsSync(filePath)) {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Diaspora Chat Hub running.');
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('Diaspora Chat Hub running on port ' + PORT);
});
