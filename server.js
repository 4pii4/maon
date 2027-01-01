const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = __dirname;
const publicDir = path.join(root, 'public');
const stateFile = process.env.YURA_STATE_FILE || path.join(root, 'data', 'state.json');
const portArg = process.argv.indexOf('--port');
const port = Number(portArg >= 0 ? process.argv[portArg + 1] : process.env.PORT || 3000);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8' };
const readState = () => JSON.parse(fs.readFileSync(stateFile, 'utf8'));
let writeQueue = Promise.resolve();

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}

function changeState(req, res, action, args) {
  const state = readState();
  if (action === 'getState') return send(res, 200, { data: state });
  if (action === 'savePreset') {
    if (!args.name || !args.params) return send(res, 400, { error: 'A name and voice parameters are required.' });
    const id = Math.max(0, ...state.presets.map(p => p.id)) + 1;
    state.presets.unshift({ id, name: String(args.name).slice(0, 120), params: args.params, createdAt: new Date().toISOString() });
  } else if (action === 'deletePreset') {
    state.presets = state.presets.filter(p => p.id !== Number(args.id));
  } else if (action === 'savePad') {
    const slot = Number(args.slot);
    if (!Number.isInteger(slot) || slot < 0 || slot > 7 || !args.params) return send(res, 400, { error: 'Invalid sampler pad.' });
    const pad = { slot, label: String(args.label || '').slice(0, 80), level: Number(args.level), duration: Number(args.duration), params: args.params };
    const index = state.pads.findIndex(p => p.slot === slot);
    if (index < 0) state.pads.push(pad); else state.pads[index] = pad;
  } else if (action === 'clearPad') {
    state.pads = state.pads.filter(p => p.slot !== Number(args.slot));
  } else {
    return send(res, 400, { error: 'Unknown action.' });
  }
  writeQueue = writeQueue.then(() => fs.promises.writeFile(stateFile, JSON.stringify(state, null, 2)));
  writeQueue.then(() => send(res, 200, { data: { ok: true }, changedData: true }), () => send(res, 500, { error: 'Could not save changes.' }));
}

const server = http.createServer((req, res) => {
  if (req.url === '/actions' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 100000) req.destroy();
    });
    req.on('end', () => {
      try {
        const { action, args = {} } = JSON.parse(body);
        changeState(req, res, action, args);
      } catch {
        send(res, 400, { error: 'Invalid request.' });
      }
    });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Method not allowed.' });
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const file = path.resolve(publicDir, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(publicDir + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, { error: 'Not found.' });
  res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
  if (req.method === 'HEAD') res.end(); else fs.createReadStream(file).pipe(res);
});
server.listen(port, '0.0.0.0', () => console.log(`Yura Voice Simulator: http://localhost:${port}`));
