const express = require('express'), http = require('http'), path = require('path'), crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 15, START_DICE = 5;
const COLORS = [
  '#e63946', // Rouge
  '#3a86ff', // Bleu roi
  '#2ec4b6', // Turquoise / Cyan
  '#ff9f1c', // Orange
  '#9b5de5', // Violet
  '#06d6a0', // Vert menthe
  '#f15bb5', // Rose vif
  '#fee440', // Jaune
  '#8ac926', // Vert lime
  '#b56576', // Rose poudré / Corail
  '#00bbf9', // Bleu ciel
  '#a47148', // Marron
  '#e0aaff', // Lavande
  '#ff595e', // Corail rouge
  '#6a4c93'  // Indigo
];

const app = express();
const fs = require('fs');
const pub = path.join(__dirname, 'public');
const indexFile = [path.join(pub, 'index.html'), path.join(__dirname, 'index.html')].find(f => fs.existsSync(f));
if (!indexFile) console.error('ERREUR : index.html introuvable (attendu dans public/ ou à côté de server.js)');
if (fs.existsSync(pub)) app.use(express.static(pub));
app.get('/', (_, res) => indexFile ? res.sendFile(indexFile) : res.status(500).send('index.html manquant sur le serveur'));
app.get('/health', (_, res) => res.send('ok'));
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
const rooms = new Map();

// ---------- utilitaires ----------
const rnd = () => 1 + Math.floor(Math.random() * 6);
const alive = r => r.players.filter(p => p.dice > 0);
const byId = (r, id) => r.players.find(p => p.id === id);
const log = (r, t) => { r.log.push(t); if (r.log.length > 60) r.log.shift(); };
const send = (ws, o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
function newCode() {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; let s;
  do { s = Array.from({ length: 5 }, () => c[Math.floor(Math.random() * c.length)]).join(''); } while (rooms.has(s));
  return s;
}
function nextAlive(r, id) {
  const i = r.players.findIndex(p => p.id === id);
  for (let k = 1; k <= r.players.length; k++) {
    const p = r.players[(i + k) % r.players.length];
    if (p.dice > 0) return p;
  }
  return null;
}

const countFace = (r, f) => {
  let n = 0;
  for (const p of alive(r)) {
    for (const d of p.hand) {
      if (d === f || d === 1) n++;
    }
  }
  return n;
};

// ---------- règles ----------
function validBid(r, q, f) {
  if (!Number.isInteger(q) || !Number.isInteger(f) || f < 2 || f > 6 || q < 1) {
    return f === 1 ? 'Impossible de parier sur les 1 (jokers uniquement).' : 'Enchère invalide.';
  }
  const total = alive(r).reduce((s, p) => s + p.dice, 0);
  if (q > total) return 'Quantité impossible.';
  const b = r.bid;
  if (!b) return null;
  if (r.palifico) return f === b.f && q > b.q ? null : 'Palifico : même valeur, quantité plus haute.';
  let ok;
  if (f === b.f) ok = q > b.q;
  else if (f > b.f) ok = q >= b.q;
  else ok = q > b.q;
  return ok ? null : 'Enchère trop basse.';
}

// ---------- état ----------
function view(r, me) {
  const isEliminated = r.phase !== 'lobby' && me.dice === 0;
  return {
    t: 'state', code: r.code, phase: r.phase, me: me.id, host: r.hostId, turn: r.turn,
    bid: r.bid, palifico: r.palifico, round: r.round, winner: r.winner,
    players: r.players.map(p => ({
      id: p.id, name: p.name, dice: p.dice, connected: p.connected, color: p.color,
      hand: isEliminated && p.dice > 0 ? p.hand : undefined
    })),
    hand: me.hand, reveal: r.reveal, log: r.log, chat: r.chat,
  };
}
function broadcast(r) {
  for (const p of r.players) if (p.ws) send(p.ws, view(r, p));
}

function newRound(r, starterId) {
  let s = byId(r, starterId);
  if (!s || s.dice < 1) s = nextAlive(r, starterId) || alive(r)[0];
  for (const p of r.players) p.hand = p.dice > 0 ? Array.from({ length: p.dice }, rnd) : [];
  r.phase = 'playing'; r.round++; r.bid = null; r.reveal = null; r.turn = s.id;
  r.palifico = !!r.nextPalifico && s.dice === 1;
  r.nextPalifico = false;
  log(r, `Manche ${r.round} : ${s.name} commence.` + (r.palifico ? ' PALIFICO : même face obligatoire !' : ''));
  broadcast(r);
}

function resolve(r, actor) {
  const b = r.bid, bidder = byId(r, b.by), n = countFace(r, b.f);
  const loser = n < b.q ? bidder : actor;
  const what = `${n} × ${b.f} (jokers inclus)`;
  let txt = `PARADO ! ${loser.name} perd un dé · ${what}`;

  const reveal = {
    actor: actor.id,
    bid: b,
    count: n,
    loser: loser.id,
    hands: Object.fromEntries(r.players.map(p => [p.id, [...p.hand]]))
  };

  loser.dice--;
  if (loser.dice === 0) txt += ` (${loser.name} est éliminé)`;
  else if (loser.dice === 1 && !loser.palificoUsed && alive(r).length > 2) {
    loser.palificoUsed = true;
    r.nextPalifico = true;
  }

  const starter = loser.dice > 0 ? loser : nextAlive(r, loser.id);
  reveal.text = txt;
  reveal.nextStarter = starter.id;
  r.reveal = reveal;
  r.turn = starter.id;
  log(r, txt);

  if (alive(r).length <= 1) endGame(r);
  else r.phase = 'reveal';

  broadcast(r);
}

function endGame(r) {
  const w = alive(r)[0]; r.phase = 'ended'; r.winner = w.id; r.turn = null;
  log(r, `🏆 ${w.name} remporte la partie !`);
}

// ---------- messages ----------
function handle(ws, m) {
  const err = msg => send(ws, { t: 'error', msg });

  if (m.t === 'create' || m.t === 'join') {
    const name = String(m.name || '').trim().slice(0, 18);
    if (!name) return err('Entre un pseudo.');
    let r, p;
    if (m.t === 'create') {
      r = { code: newCode(), players: [], phase: 'lobby', log: [], chat: [], round: 0, nid: 1, bid: null,
        reveal: null, hostId: null, winner: null, palifico: false, touched: Date.now() };
      rooms.set(r.code, r);
    } else {
      r = rooms.get(String(m.code || '').toUpperCase().trim());
      if (!r) return err('Partie introuvable.');
      p = m.token && r.players.find(x => x.token === m.token);
    }
    if (!p) {
      if (r.phase !== 'lobby') return err('La partie a déjà commencé.');
      if (r.players.length >= MAX_PLAYERS) return err(`Partie pleine (${MAX_PLAYERS} joueurs max).`);
      if (r.players.some(x => x.name.toLowerCase() === name.toLowerCase())) return err('Ce pseudo est déjà pris dans cette partie.');
      const usedColors = new Set(r.players.map(x => x.color));
      const color = COLORS.find(c => !usedColors.has(c)) || COLORS[(r.nid - 1) % COLORS.length];
      p = { id: r.nid++, name, color, token: crypto.randomBytes(12).toString('hex'), dice: START_DICE, hand: [], connected: true, palificoUsed: false, ws: null };
      r.players.push(p);
      if (!r.hostId) r.hostId = p.id;
      log(r, `${name} rejoint la table.`);
    }
    const old = p.ws; p.ws = ws; p.connected = true; ws.ctx = { r, p };
    if (old && old !== ws) old.close();
    r.touched = Date.now();
    send(ws, { t: 'joined', code: r.code, token: p.token });
    return broadcast(r);
  }

  const c = ws.ctx; if (!c) return;
  const { r, p } = c; r.touched = Date.now();
  const isHost = r.hostId === p.id;

  switch (m.t) {
    case 'chat': {
      const text = String(m.text || '').trim().slice(0, 200); if (!text) return;
      r.chat.push({ name: p.name, color: p.color, text }); if (r.chat.length > 80) r.chat.shift();
      return broadcast(r);
    }
    case 'start': {
      if (!isHost || r.phase !== 'lobby') return;
      if (r.players.length < 2) return err('Il faut au moins 2 joueurs.');
      for (const x of r.players) { x.dice = START_DICE; x.palificoUsed = false; }
      r.round = 0; r.winner = null; r.nextPalifico = false;
      log(r, 'La partie commence !');
      return newRound(r, r.players[Math.floor(Math.random() * r.players.length)].id);
    }
    case 'bid': {
      if (r.phase !== 'playing' || r.turn !== p.id) return;
      const q = Number(m.q), f = Number(m.f), e = validBid(r, q, f);
      if (e) return err(e);
      r.bid = { q, f, by: p.id };
      log(r, `${p.name} annonce ${q} × ${f}.`);
      r.turn = nextAlive(r, p.id).id;
      return broadcast(r);
    }
    case 'parado': {
      if (r.phase !== 'playing' || r.turn !== p.id || !r.bid) return;
      return resolve(r, p);
    }
    case 'next_round': {
      if (r.phase !== 'reveal' || !r.reveal) return;
      const starter = byId(r, r.reveal.nextStarter);
      const canAdvance = p.id === r.reveal.nextStarter || (isHost && starter && !starter.connected);
      if (!canAdvance) return;
      return newRound(r, r.reveal.nextStarter);
    }
    case 'kick': {
      const t = byId(r, Number(m.id));
      if (!isHost || !t || t === p) return;
      const w = t.ws; t.ws = null; send(w, { t: 'kicked' }); if (w) w.close();
      log(r, `${t.name} est retiré de la partie.`);
      if (r.phase === 'lobby') r.players = r.players.filter(x => x !== t);
      else {
        const next = nextAlive(r, t.id); t.dice = 0; t.hand = [];
        if (alive(r).length <= 1) endGame(r);
        else newRound(r, next.id === t.id ? alive(r)[0].id : next.id);
      }
      return broadcast(r);
    }
    case 'restart': {
      if (!isHost || r.phase !== 'ended') return;
      r.players = r.players.filter(x => x.connected);
      for (const x of r.players) { x.dice = START_DICE; x.hand = []; x.palificoUsed = false; }
      r.phase = 'lobby'; r.reveal = null; r.winner = null; r.bid = null; r.turn = null; r.round = 0;
      if (!byId(r, r.hostId)) r.hostId = r.players[0].id;
      log(r, 'Nouvelle partie, retour au salon.');
      return broadcast(r);
    }
  }
}

wss.on('connection', ws => {
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    try { handle(ws, m); } catch (e) { console.error(e); }
  });
  ws.on('close', () => {
    const c = ws.ctx; if (!c || c.p.ws !== ws) return;
    const { r, p } = c; p.ws = null; p.connected = false;
    if (r.phase === 'lobby') {
      r.players = r.players.filter(x => x !== p);
      if (!r.players.length) { rooms.delete(r.code); return; }
    }
    if (r.hostId === p.id) { const h = r.players.find(x => x !== p && x.connected); if (h) r.hostId = h.id; }
    broadcast(r);
  });
});

setInterval(() => wss.clients.forEach(c => c.ping()), 25000);
setInterval(() => { for (const [k, r] of rooms) if (Date.now() - r.touched > 3 * 3600e3) rooms.delete(k); }, 600e3);

server.listen(PORT, () => console.log('Parado sur le port ' + PORT));
