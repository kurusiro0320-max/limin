const $ = id => document.getElementById(id);
const token = document.querySelector('meta[name="local-token"]').content;
let history = [], controller = null, busy = false;
const STORE = 'lumio.chat.history.v1';
let chats = [], currentId = null;
try {
  const saved = JSON.parse(localStorage.getItem(STORE) || '[]');
  if (Array.isArray(saved)) chats = saved.filter(c => c && typeof c.id === 'string' &&
    typeof c.title === 'string' && Array.isArray(c.messages) &&
    c.messages.every(m => m && ['user', 'assistant'].includes(m.role) && typeof m.content === 'string'));
} catch {}
function persist() {
  chats.sort((a, b) => b.updated - a.updated);
  try {
    localStorage.setItem(STORE, JSON.stringify(chats));
    $('storage-note').textContent = '履歴はこのブラウザに保存されます。';
  } catch {
    $('storage-note').textContent = '保存容量が不足しているか、ブラウザの保存機能が無効です。';
  }
}
function saveChat() {
  if (!history.length) return;
  if (!currentId) currentId = globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random();
  const title = history.find(m => m.role === 'user')?.content.trim().replace(/\s+/g, ' ').slice(0, 32) || 'チャット';
  const entry = { id: currentId, title, messages: history.map(m => ({ ...m })), updated: Date.now() };
  chats = chats.filter(c => c.id !== currentId);
  chats.unshift(entry); persist(); renderList();
}
function menu(open) {
  $('sidebar').hidden = !open;
  $('backdrop').hidden = !open;
  $('open-menu').setAttribute('aria-expanded', String(open));
  if (open) { renderList(); $('close-menu').focus(); }
  else $('open-menu').focus();
}
function stopRequest() {
  if (controller) controller.abort();
  controller = null; busy = false;
}
function blankChat() {
  stopRequest(); history = []; currentId = null;
  $('thread').replaceChildren(); $('prompt').value = '';
  $('app').classList.replace('active', 'empty');
  resize();
}
function openChat(id) {
  const chat = chats.find(c => c.id === id);
  if (!chat) return;
  blankChat(); currentId = id;
  history = chat.messages.map(m => ({ ...m }));
  $('app').classList.replace('empty', 'active');
  for (const m of history) add(m.role, m.content);
  menu(false); $('prompt').focus(); scrollBottom();
}
function renderList() {
  const list = $('history-list');
  list.replaceChildren();
  if (!chats.length) {
    const empty = document.createElement('p');
    empty.className = 'history-empty'; empty.textContent = 'まだチャットはありません。';
    list.append(empty); return;
  }
  for (const chat of chats) {
    const row = document.createElement('div'); row.className = 'history-row';
    const open = document.createElement('button'); open.className = 'history-item';
    open.type = 'button'; open.textContent = chat.title;
    if (chat.id === currentId) open.setAttribute('aria-current', 'true');
    open.addEventListener('click', () => openChat(chat.id));
    const remove = document.createElement('button'); remove.className = 'history-delete';
    remove.type = 'button'; remove.textContent = '×'; remove.title = '履歴を削除';
    remove.setAttribute('aria-label', chat.title + ' を削除');
    remove.addEventListener('click', () => {
      if (!confirm('このチャットの履歴を削除しますか？')) return;
      if (currentId === chat.id) blankChat();
      chats = chats.filter(c => c.id !== chat.id); persist(); renderList();
    });
    row.append(open, remove); list.append(row);
  }
}

function inline(parent, text) {
  const pattern = /(\x60[^\x60\n]+\x60|\*\*[^\n]+?\*\*|__[^\n]+?__|\*[^*\n]+\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    parent.append(document.createTextNode(text.slice(last, match.index)));
    const value = match[0];
    let node;
    if (value.startsWith('\x60')) {
      node = document.createElement('code'); node.textContent = value.slice(1, -1);
    } else if (value.startsWith('**') || value.startsWith('__')) {
      node = document.createElement('strong'); inline(node, value.slice(2, -2));
    } else if (value.startsWith('*')) {
      node = document.createElement('em'); node.textContent = value.slice(1, -1);
    } else {
      const split = value.indexOf('](');
      node = document.createElement('a'); node.textContent = value.slice(1, split);
      node.href = value.slice(split + 2, -1); node.target = '_blank'; node.rel = 'noopener noreferrer';
    }
    parent.append(node); last = match.index + value.length;
  }
  parent.append(document.createTextNode(text.slice(last)));
}
function markdown(parent, text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let list = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*\x60\x60\x60/.test(line)) {
      const codeLines = [];
      while (++i < lines.length && !/^\s*\x60\x60\x60\s*$/.test(lines[i])) codeLines.push(lines[i]);
      const pre = document.createElement('pre'), code = document.createElement('code');
      code.textContent = codeLines.join('\n'); pre.append(code); parent.append(pre); list = null;
      continue;
    }
    const heading = line.match(/^\s*(#{1,6})\s+(.+)$/);
    const bullet = line.match(/^\s*(?:([-*+])|\d+\.)\s+(.+)$/);
    if (bullet) {
      const tag = bullet[1] ? 'ul' : 'ol';
      if (!list || list.tagName.toLowerCase() !== tag) {
        list = document.createElement(tag); parent.append(list);
      }
      const li = document.createElement('li'); inline(li, bullet[2]); list.append(li); continue;
    }
    list = null;
    if (!line.trim()) continue;
    const quote = line.match(/^\s*>\s?(.*)$/);
    const node = document.createElement(heading ? 'h' + heading[1].length : quote ? 'blockquote' : 'p');
    inline(node, heading ? heading[2] : quote ? quote[1] : line);
    parent.append(node);
  }
}
function add(role, text, plain = false) {
  const outer = document.createElement('article');
  outer.className = 'message ' + role;
  const bubble = document.createElement('div'); bubble.className = 'bubble';
  if (plain) bubble.textContent = text; else markdown(bubble, text);
  outer.append(bubble); $('thread').append(outer); scrollBottom();
  return outer;
}
function scrollBottom() { $('thread').scrollTop = $('thread').scrollHeight; }
function resize() {
  const input = $('prompt');
  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight, 180) + 'px';
  $('send').disabled = busy || !input.value.trim();
}
function activate() {
  if (!$('app').classList.contains('empty')) return;
  const area = document.querySelector('.composer-area');
  const before = area.getBoundingClientRect();
  $('app').classList.replace('empty', 'active');
  const after = area.getBoundingClientRect();
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches && area.animate) {
    area.animate([{ transform: 'translateY(' + (before.top - after.top) + 'px)' },
      { transform: 'translateY(0)' }], { duration: 280, easing: 'ease-out' });
  }
}
async function send() {
  const input = $('prompt'), text = input.value.trim();
  if (!text || busy) return;
  activate();
  history.push({ role: 'user', content: text });
  saveChat();
  add('user', text);
  input.value = ''; busy = true; resize();
  const status = document.createElement('div'); status.className = 'status';
  status.textContent = '回答を生成しています…'; $('thread').append(status); scrollBottom();
  const current = new AbortController(); controller = current;
  try {
    const response = await fetch('/api/chat', { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Local-Token': token },
      body: JSON.stringify({ messages: history }), signal: current.signal });
    if (!response.ok) {
      let detail;
      try { detail = (await response.json()).error; } catch {}
      throw Error(detail || '接続に失敗しました。サーバーを確認してください。');
    }
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let buffer = '', received = false;
    function event(line) {
      if (controller !== current) return;
      if (!line.trim()) return;
      const data = JSON.parse(line);
      if (data.type === 'wait') status.textContent = data.seconds + ' 秒ほど待機して再試行します…';
      if (data.type === 'error') throw Error(data.text);
      if (data.type === 'reply') {
        received = true;
        history.push({ role: 'assistant', content: data.text });
        saveChat();
        add('assistant', data.text);
        if (data.truncated) add('error', '回答が長いため途中で終了しました。続きを依頼できます。', true);
      }
    }
    for (;;) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split('\n'); buffer = lines.pop();
      for (const line of lines) event(line);
      if (done) break;
    }
    if (buffer) event(buffer);
    if (!received) throw Error('回答を受信できませんでした。');
  } catch (e) {
    if (controller !== current) return;
    if (e.name !== 'AbortError') {
      history.pop();
      if (history.length) saveChat();
      else {
        chats = chats.filter(c => c.id !== currentId); currentId = null;
        persist(); renderList();
      }
      add('error', e.message, true);
    }
  } finally {
    status.remove();
    if (controller === current) {
      controller = null; busy = false; resize(); input.focus(); scrollBottom();
    }
  }
}
$('form').addEventListener('submit', e => { e.preventDefault(); send(); });
$('prompt').addEventListener('input', resize);
$('prompt').addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
    e.preventDefault(); send();
  }
});
$('new-chat').addEventListener('click', () => {
  blankChat(); menu(false); $('prompt').focus();
});
$('open-menu').addEventListener('click', () => menu(true));
$('close-menu').addEventListener('click', () => menu(false));
$('backdrop').addEventListener('click', () => menu(false));
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('sidebar').hidden) menu(false);
  if (e.key === 'Tab' && !$('sidebar').hidden) {
    const buttons = [...$('sidebar').querySelectorAll('button')];
    const first = buttons[0], last = buttons.at(-1);
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
});
renderList();
resize();
