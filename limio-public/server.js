const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const PORT = Number(process.env.PORT || 3210);
const PUBLIC = Boolean(process.env.RENDER_EXTERNAL_HOSTNAME || process.env.PUBLIC_HOST);
const hosts = new Set([process.env.RENDER_EXTERNAL_HOSTNAME, process.env.PUBLIC_HOST].filter(Boolean));
if (!PUBLIC) { hosts.add('127.0.0.1:' + PORT); hosts.add('localhost:' + PORT); }
const recent = [];
let active = 0;
function reserve() {
  const now = Date.now();
  while (recent.length && recent[0] <= now - 86400000) recent.shift();
  if (active >= 2 || recent.length >= 60 ||
      recent.filter(t => t > now - 60000).length >= 8) return false;
  recent.push(now); active++; return true;
}
const KEY = (process.env.GROQ_API_KEY || '').trim();
const MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
const token = crypto.randomBytes(32).toString('hex');
const assets = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/style.css': ['style.css', 'text/css']
};

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/healthz') {
    res.writeHead(200); return res.end('ok');
  }
  if (!hosts.has(req.headers.host)) {
    res.writeHead(403); return res.end();
  }
  if (req.method === 'GET' && assets[req.url]) {
    try {
      const [file, type] = assets[req.url];
      let body = await fs.readFile(path.join(__dirname, 'public', file), 'utf8');
      if (file === 'index.html') body = body.replace('__TOKEN__', token);
      res.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY' });
      return res.end(body);
    } catch { res.writeHead(500); return res.end(); }
  }
  if (req.method !== 'POST' || req.url !== '/api/chat' || req.headers['x-local-token'] !== token) {
    res.writeHead(403); return res.end();
  }
  if (PUBLIC && req.headers.origin !== 'https://' + req.headers.host) {
    res.writeHead(403); return res.end();
  }
  let history;
  try {
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 100000) throw Error('入力が大きすぎます');
    }
    history = JSON.parse(raw).messages;
    if (!Array.isArray(history) || !history.length ||
        history.some(m => !['user', 'assistant'].includes(m.role) || typeof m.content !== 'string') ||
        history.at(-1).role !== 'user') throw Error('会話の形式が無効です');
  } catch (e) { res.writeHead(400); return res.end(JSON.stringify({ error: e.message })); }
  if (!reserve()) {
    res.writeHead(429, { 'Content-Type': 'application/json; charset=utf-8', 'Retry-After': '60' });
    return res.end(JSON.stringify({ error: '利用上限に達しました。時間をおいてお試しください。' }));
  }
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' });
  const emit = obj => { if (!res.destroyed) res.write(JSON.stringify(obj) + '\n'); };
  try {
    if (!KEY) throw Error('GROQ_API_KEY を設定してサーバーを再起動してください。');
    const system = { role: 'system', content: 'あなたは日本語で会話するアシスタントです。質問に答え、必要に応じて Markdown で読みやすく整理してください。ローカルファイルの作成や実行はできません。' };
    while (history.length > 1 && Buffer.byteLength(JSON.stringify(history), 'utf8') > 8500) history.shift();
    if (Buffer.byteLength(JSON.stringify(history), 'utf8') > 12000) throw Error('メッセージを短くしてください。');
    for (let attempt = 0; attempt < 3; attempt++) {
      if (res.destroyed) return;
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST', headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: MODEL, messages: [system, ...history], max_completion_tokens: 2048 }),
        signal: AbortSignal.timeout(90000)
      });
      let data;
      try { data = await response.json(); } catch { data = {}; }
      if (response.ok) {
        emit({ type: 'reply', text: data.choices?.[0]?.message?.content || '回答が空でした。',
          truncated: data.choices?.[0]?.finish_reason === 'length' });
        break;
      }
      if (response.status === 429 && attempt < 2) {
        const match = String(data.error?.message || '').match(/try again in ([0-9.]+)s/i);
        const wait = Number(response.headers.get('retry-after')) || (match ? Number(match[1]) : 0);
        if (wait > 0 && wait <= 65) {
          emit({ type: 'wait', seconds: Math.ceil(wait) });
          await new Promise(resolve => setTimeout(resolve, Math.ceil(wait * 1000) + 1000));
          continue;
        }
      }
      throw Error(('Groq HTTP ' + response.status + ': ' + (data.error?.message || '詳細なし')).replaceAll(KEY, '[非表示]'));
    }
  } catch (e) { emit({ type: 'error', text: String(e.message).replaceAll(KEY || '\u0000', '[非表示]') }); }
  finally { active--; res.end(); }
});
server.on('error', e => { console.error(e.message); process.exitCode = 1; });
server.listen(PORT, PUBLIC ? '0.0.0.0' : '127.0.0.1', () => console.log('Listening on port ' + PORT));
