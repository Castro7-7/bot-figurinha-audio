// Xadrez online do DN BOT — DN Castro Lab ☣️
// Roda no servidor do bot, com trava por jogador: cada um recebe seu link
// privado com chave própria. Quem não tem a chave não entra nem joga.
import crypto from 'node:crypto';

const salas = new Map();
let aoTerminar = null;
export function setXadrezPayout(fn) { aoTerminar = fn; }
const FEN_INICIAL = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function criarSalaXadrez(nome1, nome2, opcoes = {}) {
  const sala = crypto.randomBytes(6).toString('hex');
  const chave1 = String(crypto.randomInt(1000, 10000));
  let chave2 = String(crypto.randomInt(1000, 10000));
  while (chave2 === chave1) chave2 = String(crypto.randomInt(1000, 10000));
  const minutos = [3, 5, 10, 15].includes(opcoes.minutos) ? opcoes.minutos : 10;
  salas.set(sala, {
    fen: FEN_INICIAL, tempos: { w: minutos * 60, b: minutos * 60 }, minutos,
    p1: nome1, p2: nome2, chave1, chave2, criadoEm: Date.now(), espectadores: new Map(), fim: null,
    prontos: { w: false, b: false }, comecou: false, jogadas: [], ultima: null,
    ofertaEmpate: null, revanche: { w: false, b: false },
    aposta: opcoes.aposta || 0, grupoJid: opcoes.grupoJid || null,
    user1: opcoes.user1 || null, user2: opcoes.user2 || null, pago: false,
  });
  // Limpa salas com mais de 6 horas
  for (const [id, s] of salas) if (Date.now() - s.criadoEm > 6 * 60 * 60 * 1000) salas.delete(id);
  return { sala, chave1, chave2 };
}

function ladoDaChave(s, chave) {
  if (chave && chave === s.chave1) return 'w';
  if (chave && chave === s.chave2) return 'b';
  return null;
}

const PAGINA = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Xadrez — DN Castro Lab</title>
<script src="https://cdnjs.cloudflare.com/ajax/libs/chess.js/0.10.3/chess.min.js"></script>
<style>
  * { box-sizing: border-box; margin: 0; font-family: system-ui, sans-serif; }
  body { background: #0b0b10; color: #eee; min-height: 100vh; display: flex; flex-direction: column; align-items: center; padding: 16px; gap: 12px; }
  h1 { font-size: 20px; }
  #status { font-size: 15px; color: #c9a7ff; min-height: 20px; text-align: center; }
  #relogios { display: flex; gap: 12px; width: min(92vw, 480px); justify-content: space-between; }
  .relogio { background: #1a1a24; border-radius: 10px; padding: 8px 14px; font-size: 20px; font-variant-numeric: tabular-nums; }
  .relogio.ativo { outline: 2px solid #a855f7; }
  #tabuleiro { display: grid; grid-template-columns: repeat(8, 1fr); grid-template-rows: repeat(8, 1fr); width: min(92vw, 480px); aspect-ratio: 1; border-radius: 8px; overflow: hidden; }
  .casa { aspect-ratio: 1; display: flex; align-items: center; justify-content: center; font-size: clamp(26px, 8vw, 44px); cursor: pointer; user-select: none; }
  .clara { background: #e8d0b3; } .escura { background: #9a6b4f; }
  .selecionada { outline: 3px solid #a855f7; outline-offset: -3px; }
  .destino { box-shadow: inset 0 0 0 4px rgba(168,85,247,.7); }
  .branca { color: #fafafa; text-shadow: 0 2px 3px #000, 0 0 2px #000; } .preta { color: #141414; text-shadow: 0 1px 2px #fff9, 0 0 2px #fff6; }
  .ultima { box-shadow: inset 0 0 0 100px rgba(250,204,21,.45); }
  .xeque { box-shadow: inset 0 0 0 100px rgba(239,68,68,.65); }
  .mate-final { animation: pulsar-mate .55s ease-in-out infinite alternate; z-index: 2; }
  @keyframes pulsar-mate { from { box-shadow: inset 0 0 0 100px rgba(168,85,247,.25); transform: scale(1); } to { box-shadow: inset 0 0 0 100px rgba(239,68,68,.85); transform: scale(1.12); } }
  #capturadas { width: min(92vw,480px); font-size: 22px; min-height: 28px; display:flex; justify-content:space-between; }
  #jogadas { width: min(92vw,480px); max-height: 110px; overflow-y:auto; background:#14141d; border-radius:10px; padding:10px 14px; font-size:14px; line-height:1.7; color:#ccc; }
  #botoes { display:flex; gap:10px; flex-wrap:wrap; justify-content:center; }
  #botoes button { background:#1f1f2b; color:#eee; border:1px solid #3a3a4d; border-radius:10px; padding:10px 16px; font-size:14px; cursor:pointer; }
  #desistir { background:#2a1215; color:#ff8a8a; border:1px solid #5c1f26; border-radius:10px; padding:10px 22px; font-size:15px; cursor:pointer; }
  #tela-fim { position:fixed; inset:0; display:none; flex-direction:column; align-items:center; justify-content:center; gap:14px; z-index:10; text-align:center; padding:24px; }
  #tela-fim.vitoria { background:radial-gradient(circle at 50% 35%, #3b2a05, #0b0b10 70%); }
  #tela-fim.derrota { background:radial-gradient(circle at 50% 35%, #2a0a12, #0b0b10 70%); }
  #tela-fim.mate { background:radial-gradient(circle at 50% 40%, #4c1d95, #0b0b10 75%); }
  #fim-icone { font-size:96px; animation:flutuar 2s ease-in-out infinite; }
  #fim-titulo { font-size:44px; font-weight:800; letter-spacing:2px; animation:entrar .7s cubic-bezier(.2,1.6,.4,1) both; }
  .vitoria #fim-titulo { color:#fbbf24; text-shadow:0 0 30px #f59e0b88; }
  .derrota #fim-titulo { color:#f87171; text-shadow:0 0 30px #ef444488; }
  .mate #fim-titulo { color:#c4b5fd; text-shadow:0 0 40px #8b5cf6; }
  #fim-texto { font-size:17px; color:#ddd; animation:entrar .7s .15s both; }
  .confete { position:absolute; top:-10px; width:10px; height:16px; animation:cair linear forwards; }
  @keyframes flutuar { 0%,100%{transform:translateY(0) rotate(-3deg)} 50%{transform:translateY(-14px) rotate(3deg)} }
  @keyframes entrar { from{opacity:0; transform:scale(.6) translateY(30px)} to{opacity:1; transform:scale(1) translateY(0)} }
  @keyframes cair { to{transform:translateY(110vh) rotate(720deg); opacity:.7} }
  @keyframes tremer { 0%,100%{transform:translateX(0)} 20%{transform:translateX(-8px)} 40%{transform:translateX(8px)} 60%{transform:translateX(-5px)} 80%{transform:translateX(5px)} }
  .treme { animation:tremer .5s ease-in-out 3; }
</style>
</head>
<body>
<h1>♟️ Xadrez — DN Castro Lab ☣️</h1>
<div id="status">Conectando...</div>
<div id="assistindo" style="font-size:14px;color:#9a8fb5"></div>
<div id="codigo" style="display:flex;gap:8px"><input id="cod" placeholder="Código de jogador" style="background:#1a1a24;color:#eee;border:1px solid #333;border-radius:10px;padding:9px 12px"><button id="btn-cod" style="background:#a855f7;color:#fff;border:0;border-radius:10px;padding:9px 16px;cursor:pointer">Sou jogador</button></div>
<div id="relogios">
  <div class="relogio" id="rel-b">♔ 10:00</div>
  <div class="relogio" id="rel-p">♚ 10:00</div>
</div>
<div id="capturadas"><span id="cap-b"></span><span id="cap-p"></span></div>
<div id="tabuleiro"></div>
<div id="botoes">
  <button id="btn-empate" style="display:none">🤝 Oferecer empate</button>
  <button id="btn-revanche" style="display:none">🔁 Revanche</button>
</div>
<div id="jogadas">Jogadas aparecem aqui</div>
<button id="desistir" style="display:none">🏳️ Desistir</button>
<div id="tela-fim"><div id="fim-icone"></div><div id="fim-titulo"></div><div id="fim-texto"></div></div>
<script>
const params = new URLSearchParams(location.search);
const sala = params.get('sala') || '';
let chave = params.get('chave') || '';
const clienteId = Math.random().toString(36).slice(2);
document.getElementById('btn-cod').onclick = async () => {
  chave = document.getElementById('cod').value.trim();
  await sincronizar();
  if (!meuLado) document.getElementById('status').textContent = '❌ Código errado ou sala expirada. Confere o código do privado.';
};
const jogo = new Chess();
let meuLado = null;
let nome1 = 'Jogador 1', nome2 = 'Jogador 2';
let selecionada = null;
let tempos = { w: 600, b: 600 };
let ultimoTick = Date.now();
let fim = false;
let comecou = false, prontos = { w:false, b:false }, ultima = null, ofertaEmpate = null;
const pecas = { k:'♚', q:'♛', r:'♜', b:'♝', n:'♞', p:'♟' };
const tab = document.getElementById('tabuleiro');
const statusEl = document.getElementById('status');

function desenhar() {
  tab.innerHTML = '';
  const pos = jogo.board();
  const destinos = selecionada ? jogo.moves({ square: selecionada, verbose: true }).map(m => m.to) : [];
  const ordem = meuLado === 'b' ? [...Array(8).keys()].reverse() : [...Array(8).keys()];
  for (const i of ordem) for (const j of (meuLado === 'b' ? [...Array(8).keys()].reverse() : [...Array(8).keys()])) {
    const casa = 'abcdefgh'[j] + (8 - i);
    const div = document.createElement('div');
    div.className = 'casa ' + ((i + j) % 2 ? 'escura' : 'clara');
    if (casa === selecionada) div.classList.add('selecionada');
    if (ultima && (casa === ultima.de || casa === ultima.para)) div.classList.add('ultima');
    if (p && p.type === 'k' && jogo.in_check() && p.color === jogo.turn()) div.classList.add(jogo.in_checkmate() ? 'mate-final' : 'xeque');
    if (jogo.in_checkmate() && ultima && (casa === ultima.de || casa === ultima.para)) div.classList.add('mate-final');
    if (destinos.includes(casa)) div.classList.add('destino');
    const p = pos[i][j];
    if (p) { div.textContent = pecas[p.type]; div.classList.add(p.color === 'w' ? 'branca' : 'preta'); }
    div.onclick = () => clicar(casa);
    tab.appendChild(div);
  }
  const inicial = { p:8, n:2, b:2, r:2, q:1 };
  const conta = { w:{}, b:{} };
  for (const linha of pos) for (const pc of linha) if (pc) conta[pc.color][pc.type] = (conta[pc.color][pc.type] || 0) + 1;
  const faltam = (cor) => Object.entries(inicial).map(([t,n]) => pecas[t].repeat(Math.max(0, n - (conta[cor][t] || 0)))).join('');
  document.getElementById('cap-b').textContent = faltam('b');
  document.getElementById('cap-p').textContent = faltam('w');
  atualizarStatus();
}
function atualizarStatus() {
  if (fim) return;
  if (!meuLado) { statusEl.textContent = nome1 + ' (brancas) x ' + nome2 + ' (pretas) — você está assistindo. Jogador, digita seu código.'; return; }
  if (jogo.in_checkmate()) { if (meuLado && jogo.turn() !== meuLado) avisarFim('mate'); return; }
  if (jogo.in_draw() || jogo.in_stalemate()) { if (meuLado) avisarFim('empate'); return; }
  if (!comecou) {
    statusEl.textContent = meuLado ? '⏳ ESPERANDO OPONENTE entrar...' : '👀 Você está assistindo. Jogador? Digita seu código acima.';
    return;
  }
  if (ofertaEmpate && ofertaEmpate !== meuLado) {
    statusEl.innerHTML = 'O oponente ofereceu empate. <button onclick="avisarFim(\'empate\')" style="background:#a855f7;color:#fff;border:0;border-radius:8px;padding:4px 12px;cursor:pointer">Aceitar</button>';
    return;
  }
  const vez = jogo.turn() === meuLado ? 'Sua vez' : 'Vez do oponente';
  statusEl.textContent = nome1 + ' (brancas) x ' + nome2 + ' (pretas) — ' + vez + (jogo.in_check() ? ' — XEQUE!' : '');
}
async function sincronizar() {
  try {
    const r = await fetch('/xadrez/estado?sala=' + sala + '&chave=' + chave + '&cliente=' + clienteId);
    if (!r.ok) { meuLado = null; desenhar(); return; }
    const d = await r.json();
    if (d.erro) { document.getElementById('status').textContent = '⚠️ Essa sala não existe mais (o servidor reiniciou). Cria outra com "xadrez @pessoa no grupo.'; return; }
    meuLado = d.lado; nome1 = d.p1; nome2 = d.p2;
    document.getElementById('assistindo').textContent = '👀 ' + d.espectadores + ' assistindo';
    if (meuLado) { document.getElementById('codigo')?.remove(); document.getElementById('desistir').style.display = 'block'; document.getElementById('btn-empate').style.display = 'block'; }
    comecou = d.comecou; prontos = d.prontos; ultima = d.ultima; ofertaEmpate = d.ofertaEmpate;
    const lista = document.getElementById('jogadas');
    if (d.jogadas?.length) {
      let txt = '';
      for (let i = 0; i < d.jogadas.length; i += 2) txt += (i/2+1) + '. ' + d.jogadas[i] + ' ' + (d.jogadas[i+1] || '') + '   ';
      lista.textContent = txt; lista.scrollTop = lista.scrollHeight;
    }
    if (d.fim && !fim) { if (d.fim.motivo === 'mate') { desenhar(); setTimeout(() => mostrarFim(d.fim), 2800); fim = 'esperando'; } else mostrarFim(d.fim); }
    if (!d.fim && fim) { fim = false; document.getElementById('tela-fim').style.display = 'none'; }
    if (d.fen !== jogo.fen()) { jogo.load(d.fen); tempos = d.tempos; selecionada = null; }
    desenhar();
  } catch {}
}
function avisarFim(motivo) {
  fetch('/xadrez/fim', { method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ sala, chave, motivo }) }).then(sincronizar);
}
function mostrarFim(f) {
  fim = true;
  const tela = document.getElementById('tela-fim');
  const euVenci = meuLado && f.vencedor === meuLado;
  const nomeVencedor = f.vencedor === 'w' ? nome1 : nome2;
  let classe, icone, titulo, texto;
  if (f.motivo === 'mate') {
    classe = 'mate'; icone = '♚'; titulo = 'XEQUE-MATE!';
    texto = euVenci ? 'Você destruiu o rei dele. Partida perfeita 🏆' : nomeVencedor + ' deu xeque-mate. O rei caiu.';
    if (!euVenci && meuLado) tela.classList.add('treme');
  } else if (!f.vencedor) {
    classe = 'mate'; icone = '🤝'; titulo = 'EMPATE'; texto = 'Ninguém levou essa.';
  } else if (euVenci) {
    classe = 'vitoria'; icone = '🏆'; titulo = 'VITÓRIA!';
    texto = f.motivo === 'desistiu' ? 'O oponente desistiu. Medo tem nome.' : 'O tempo dele acabou. Vitória sua!';
  } else if (meuLado) {
    classe = 'derrota'; icone = '💀'; titulo = 'DERROTA';
    texto = f.motivo === 'desistiu' ? 'Você desistiu. Acontece com os fracos.' : 'Seu tempo acabou. O relógio te venceu.';
  } else {
    classe = 'mate'; icone = '♟️'; titulo = 'FIM DE JOGO'; texto = nomeVencedor + ' venceu a partida.';
  }
  tela.className = classe;
  tela.style.display = 'flex';
  document.getElementById('fim-icone').textContent = icone;
  document.getElementById('fim-titulo').textContent = titulo;
  document.getElementById('fim-texto').textContent = texto;
  document.getElementById('desistir').style.display = 'none'; document.getElementById('btn-empate').style.display = 'none'; document.getElementById('btn-revanche').style.display = meuLado ? 'block' : 'none'; document.getElementById('tela-fim').appendChild(document.getElementById('btn-revanche'));
  if (euVenci || f.motivo === 'mate') {
    const cores = ['#fbbf24','#a855f7','#fff','#f472b6','#34d399'];
    for (let i = 0; i < 60; i++) {
      const c = document.createElement('div');
      c.className = 'confete';
      c.style.left = Math.random() * 100 + 'vw';
      c.style.background = cores[i % cores.length];
      c.style.animationDuration = (2 + Math.random() * 2.5) + 's';
      c.style.animationDelay = (Math.random() * 0.8) + 's';
      tela.appendChild(c);
    }
  }
}
document.getElementById('btn-empate').onclick = () => avisarFim('ofertaEmpate');
document.getElementById('btn-revanche').onclick = () => { avisarFim('revanche'); document.getElementById('fim-texto').textContent = 'Revanche pedida, esperando o oponente aceitar...'; };
document.getElementById('desistir').onclick = () => {
  if (confirm('Desistir da partida mesmo?')) avisarFim('desistiu');
};
function clicar(casa) {
  if (!meuLado || fim || jogo.turn() !== meuLado) return;
  if (selecionada) {
    const mov = jogo.move({ from: selecionada, to: casa, promotion: 'q' });
    if (mov) {
      selecionada = null;
      try { const ctx = new (window.AudioContext || window.webkitAudioContext)(); const o = ctx.createOscillator(); const g = ctx.createGain(); o.frequency.value = mov.captured ? 220 : 440; g.gain.setValueAtTime(0.15, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15); o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.15); } catch {}
      fetch('/xadrez/mover', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sala, chave, fen: jogo.fen(), tempos, san: mov.san, de: mov.from, para: mov.to }) }).then(sincronizar);
      desenhar();
      return;
    }
  }
  const p = jogo.get(casa);
  selecionada = p && p.color === meuLado ? casa : null;
  desenhar();
}
setInterval(() => {
  const agora = Date.now();
  const dt = (agora - ultimoTick) / 1000;
  ultimoTick = agora;
  if (!fim && meuLado && comecou && jogo.history().length) {
    tempos[jogo.turn()] -= dt;
    if (tempos[jogo.turn()] <= 0) {
      tempos[jogo.turn()] = 0;
      if (meuLado && jogo.turn() !== meuLado) avisarFim('tempo');
    }
  }
  const fmt = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  document.getElementById('rel-b').textContent = '♔ ' + fmt(Math.max(0, tempos.w));
  document.getElementById('rel-p').textContent = '♚ ' + fmt(Math.max(0, tempos.b));
  document.getElementById('rel-b').classList.toggle('ativo', jogo.turn() === 'w');
  document.getElementById('rel-p').classList.toggle('ativo', jogo.turn() === 'b');
}, 250);
sincronizar();
setInterval(sincronizar, 1500);
desenhar();
</script>
</body>
</html>`;

export function handleXadrezHttp(req, res) {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/xadrez') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(PAGINA);
    return true;
  }
  if (url.pathname === '/xadrez/estado') {
    const s = salas.get(url.searchParams.get('sala'));
    if (!s) { res.writeHead(404, { 'Content-Type': 'application/json' }); res.end('{"erro":"sala nao existe"}'); return true; }
    const lado = ladoDaChave(s, url.searchParams.get('chave'));
    if (lado) { s.prontos[lado] = true; if (s.prontos.w && s.prontos.b) s.comecou = true; }
    const cliente = url.searchParams.get('cliente');
    if (cliente && !lado) s.espectadores.set(cliente, Date.now());
    for (const [id, t] of s.espectadores) if (Date.now() - t > 10000) s.espectadores.delete(id);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ fen: s.fen, tempos: s.tempos, p1: s.p1, p2: s.p2, lado, espectadores: s.espectadores.size, fim: s.fim, prontos: s.prontos, comecou: s.comecou, jogadas: s.jogadas, ultima: s.ultima, ofertaEmpate: s.ofertaEmpate, aposta: s.aposta, minutos: s.minutos }));
    return true;
  }
  if (url.pathname === '/xadrez/fim' && req.method === 'POST') {
    let corpo = '';
    req.on('data', (c) => { corpo += c; if (corpo.length > 10000) req.destroy(); });
    req.on('end', () => {
      try {
        const d = JSON.parse(corpo);
        const s = salas.get(d.sala);
        const lado = s && ladoDaChave(s, d.chave);
        if (!lado || s.fim) { res.writeHead(403, { 'Content-Type': 'application/json' }); res.end('{"erro":"recusado"}'); return; }
        if (d.motivo === 'ofertaEmpate') { s.ofertaEmpate = lado; res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"ok":true}'); return; }
        if (d.motivo === 'revanche') {
          s.revanche[lado] = true;
          if (s.revanche.w && s.revanche.b) {
            s.fen = FEN_INICIAL; s.tempos = { w: s.minutos * 60, b: s.minutos * 60 };
            s.fim = null; s.jogadas = []; s.ultima = null; s.ofertaEmpate = null;
            s.revanche = { w: false, b: false }; s.prontos = { w: true, b: true }; s.comecou = true; s.pago = false;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"ok":true}'); return;
        }
        if (d.motivo === 'desistiu') s.fim = { vencedor: lado === 'w' ? 'b' : 'w', motivo: 'desistiu' };
        else if (d.motivo === 'mate') s.fim = { vencedor: lado, motivo: 'mate' };
        else if (d.motivo === 'tempo') s.fim = { vencedor: lado, motivo: 'tempo' };
        else if (d.motivo === 'empate') s.fim = { vencedor: null, motivo: 'empate' };
        else { res.writeHead(400); res.end('{}'); return; }
        if (s.aposta && !s.pago && aoTerminar) { s.pago = true; aoTerminar(s).catch(() => {}); }
        res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"ok":true}');
      } catch { res.writeHead(400); res.end('{}'); }
    });
    return true;
  }
  if (url.pathname === '/xadrez/mover' && req.method === 'POST') {
    let corpo = '';
    req.on('data', (c) => { corpo += c; if (corpo.length > 10000) req.destroy(); });
    req.on('end', () => {
      try {
        const d = JSON.parse(corpo);
        const s = salas.get(d.sala);
        const lado = s && ladoDaChave(s, d.chave);
        // Só aceita jogada de quem é a vez na posição atual
        const vezAtual = (s?.fen || '').split(' ')[1];
        if (!lado || vezAtual !== lado || typeof d.fen !== 'string') {
          res.writeHead(403, { 'Content-Type': 'application/json' }); res.end('{"erro":"jogada recusada"}'); return;
        }
        s.fen = d.fen;
        if (d.tempos) s.tempos = d.tempos;
        if (d.san) s.jogadas.push(d.san);
        if (d.de && d.para) s.ultima = { de: d.de, para: d.para };
        s.ofertaEmpate = null;
        res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"ok":true}');
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' }); res.end('{"erro":"ruim"}');
      }
    });
    return true;
  }
  return false;
}
