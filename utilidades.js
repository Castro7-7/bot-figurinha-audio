// Utilidades do DN BOT — DN Castro Lab ☣️
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);
const notas = new Map(); // grupo -> [texto]
const afks = new Map(); // user -> { motivo, desde }
const nivers = new Map(); // grupo:user -> dd/mm
const lembretes = new Map(); // user -> [{id, texto, quando, timer}]
const listas = new Map(); // grupo -> { titulo, vou:Set, naovou:Set, criador }
let lembreteId = 0;
const SIGNOS = [[19, 'Capricórnio'], [18, 'Aquário'], [20, 'Peixes'], [20, 'Áries'], [20, 'Touro'], [20, 'Gêmeos'], [22, 'Câncer'], [22, 'Leão'], [22, 'Virgem'], [22, 'Libra'], [22, 'Escorpião'], [21, 'Sagitário'], [31, 'Capricórnio']];
export async function handleUtilidades(sock, msg, jid, textoBruto, helpers) {
  const { isGroup, saveMedia, quotedMedia, tmp, enqueueSticker } = helpers;
  const cmd = textoBruto.trim();
  const lower = cmd.toLowerCase();
  const arg = cmd.replace(/^"\S+\s*/, '').trim();
  const nome = msg.pushName || 'Alguém';
  const user = msg.key.participant || jid;
  const send = (t, mentions) => sock.sendMessage(jid, { text: t, mentions }, { quoted: msg });
  try {
    if (lower === '"link' && isGroup) {
      const codigo = await sock.groupInviteCode(jid).catch(() => null);
      await send(codigo ? `🔗 https://chat.whatsapp.com/${codigo}` : 'Não consegui pegar o link. O bot precisa ser admin.');
      return true;
    }
    if (lower === '"notas' || lower.startsWith('"anotar') || lower.startsWith('"rmnota')) {
      const lista = notas.get(jid) || [];
      if (lower.startsWith('"anotar')) {
        if (!arg) { await send('Manda: "anotar seu texto'); return true; }
        lista.push(`${arg} — ${nome}`);
        notas.set(jid, lista);
        await send(`📝 Anotado! (${lista.length} nota(s) no grupo)`);
      } else if (lower.startsWith('"rmnota')) {
        const n = parseInt(arg, 10);
        if (lista[n - 1]) { lista.splice(n - 1, 1); await send('🗑️ Nota apagada.'); }
        else await send('Nota não encontrada. Vê em "notas.');
      } else {
        await send(lista.length ? '📝 *Notas do grupo*\n\n' + lista.map((n, i) => `${i + 1}. ${n}`).join('\n') : 'Nenhuma nota. Manda "anotar texto.');
      }
      return true;
    }
    if (lower.startsWith('"afk')) {
      afks.set(user, { motivo: arg || 'sem motivo', desde: Date.now() });
      await send(`💤 *${nome}* saiu: ${arg || 'sem motivo'}. Quem marcar ele vai ser avisado.`);
      return true;
    }
    if (lower.startsWith('"niver')) {
      const m = arg.match(/(\d{1,2})\/(\d{1,2})/);
      if (!m) { await send('Manda: "niver 25/12'); return true; }
      nivers.set(jid + ':' + user, `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}`);
      await send(`🎂 Aniversário de *${nome}* cadastrado: ${m[1]}/${m[2]}`);
      return true;
    }
    if (lower === '"aniversarios' || lower === '"aniversários') {
      const lista = [...nivers.entries()].filter(([k]) => k.startsWith(jid + ':'));
      await send(lista.length ? '🎂 *Aniversários*\n\n' + lista.map(([k, d]) => `@${k.split(':')[1].split('@')[0]} — ${d}`).join('\n') : 'Ninguém cadastrou. Manda "niver dd/mm.', lista.map(([k]) => k.split(':')[1]));
      return true;
    }
    if (lower.startsWith('"baixar') || lower.startsWith('"play')) {
      const ehVideo = lower.startsWith('"playvideo');
      const pedido = arg;
      if (!pedido) { await send('Manda: "baixar link ou "play nome da música'); return true; }
      await send('⏳ Baixando, peraí...');
      const destino = path.join(tmp, 'dl-' + Date.now() + (ehVideo || lower.startsWith('"baixar') ? '.mp4' : '.mp3'));
      const fonte = /^https?:\/\//.test(pedido) ? pedido : `ytsearch1:${pedido}`;
      const base = ['--js-runtimes', 'node', '--extractor-args', 'youtube:player_client=android,ios,web', '--no-playlist', '--max-filesize', '60M'];
      const args = ehVideo || lower.startsWith('"baixar')
        ? [...base, '-f', 'mp4[height<=720]/best[height<=720]/best', '-o', destino, fonte]
        : [...base, '-x', '--audio-format', 'mp3', '-o', destino, fonte];
      try {
        await run('yt-dlp', args, { timeout: 180000 });
      } catch (e1) {
        console.error('download tentativa 1:', e1.message.slice(0, 300));
        const args2 = ehVideo || lower.startsWith('"baixar')
          ? ['--no-playlist', '-f', 'best[height<=480]/best', '-o', destino, fonte]
          : ['--no-playlist', '-f', 'bestaudio/best', '-x', '--audio-format', 'mp3', '-o', destino, fonte];
        try {
          await run('yt-dlp', args2, { timeout: 180000 });
        } catch (e2) {
          if (ehVideo || lower.startsWith('"baixar') || /^https?:\/\//.test(pedido)) throw e2;
          console.error('download tentativa 2:', e2.message.slice(0, 200));
          await run('yt-dlp', ['--no-playlist', '-x', '--audio-format', 'mp3', '-o', destino, `scsearch1:${pedido}`], { timeout: 180000 });
        }
      }
      if (ehVideo || lower.startsWith('"baixar')) {
        await sock.sendMessage(jid, { video: { url: destino } }, { quoted: msg });
      } else {
        await sock.sendMessage(jid, { audio: { url: destino }, mimetype: 'audio/mpeg' }, { quoted: msg });
      }
      await fs.rm(destino, { force: true });
      return true;
    }

    if (lower.startsWith('"imagina') || lower.startsWith('"imagem') || lower.startsWith('"imagine')) {
      if (!arg) { await send('Manda: "imagina um gol rebaixado na lua'); return true; }
      await send('🎨 Criando, peraí...');
      let prompt = arg;
      const keyImg = process.env.GEMINI_API_KEY;
      if (keyImg) {
        try {
          const rAi = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${keyImg}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ contents: [{ parts: [{ text: `Transforme esse pedido em um prompt de geração de imagem em INGLÊS, detalhado e preciso, mantendo EXATAMENTE o que a pessoa pediu, sem adicionar nem tirar elementos. Descreva sujeito, ação, cenário, estilo, iluminação e composição. Se o pedido tiver texto pra aparecer na imagem, mantenha o texto exato entre aspas. Responda SÓ com o prompt, nada mais. Pedido: ${arg}` }] }] }),
          });
          const dAi = await rAi.json();
          const t = dAi?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('').trim();
          if (t) prompt = t.slice(0, 800);
        } catch {}
      }
      const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1024&height=1024&model=flux&nologo=true&enhance=false&seed=${Date.now() % 100000}`;
      const r = await fetch(url);
      if (!r.ok || !(r.headers.get('content-type') || '').startsWith('image')) {
        await send('O gerador tá no limite agora. Tenta de novo daqui a pouco.');
        return true;
      }
      const buf = Buffer.from(await r.arrayBuffer());
      await sock.sendMessage(jid, { image: buf, caption: `🎨 ${arg}` }, { quoted: msg });
      return true;
    }
    if (lower.startsWith('"ytsearch')) {
      const { stdout } = await run('yt-dlp', ['--flat-playlist', '--print', '%(title)s|%(webpage_url)s', `ytsearch5:${arg}`], { timeout: 60000 });
      const linhas = stdout.trim().split('\n').filter(Boolean).map((l, i) => {
        const [titulo, url] = l.split('|');
        return `${i + 1}. ${titulo}\n${url}`;
      });
      await send('🔎 *Resultados*\n\n' + linhas.join('\n\n'));
      return true;
    }
    if (lower === '"moedas') {
      const r = await fetch('https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL,BTC-BRL');
      const d = await r.json();
      const fmt = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
      await send(`💱 *Cotações*\n\n🇺🇸 Dólar: ${fmt(d.USDBRL.bid)}\n🇪🇺 Euro: ${fmt(d.EURBRL.bid)}\n₿ Bitcoin: ${fmt(d.BTCBRL.bid)}`);
      return true;
    }
    if (lower.startsWith('"converter')) {
      const m = arg.match(/([\d.,]+)\s*(\w{3})\s*(\w{3})/i);
      if (!m) { await send('Manda: "converter 100 usd brl'); return true; }
      const valor = parseFloat(m[1].replace(',', '.'));
      const de = m[2].toUpperCase(), para = m[3].toUpperCase();
      const r = await fetch(`https://economia.awesomeapi.com.br/json/last/${de}-${para}`);
      const d = await r.json();
      const taxa = d[de + para]?.bid;
      if (!taxa) { await send('Moeda não encontrada.'); return true; }
      await send(`💱 ${valor} ${de} = *${(valor * taxa).toFixed(2)} ${para}*`);
      return true;
    }
    if (lower.startsWith('"cep')) {
      const cep = arg.replace(/\D/g, '');
      if (cep.length !== 8) { await send('Manda: "cep 01001000'); return true; }
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const d = await r.json();
      await send(d.erro ? 'CEP não encontrado.' : `📍 *${d.logradouro || 'Sem rua'}*\n${d.bairro} — ${d.localidade}/${d.uf}\nCEP ${d.cep}`);
      return true;
    }
    if (lower.startsWith('"ddd')) {
      const ddd = arg.replace(/\D/g, '');
      const r = await fetch(`https://brasilapi.com.br/api/ddd/v1/${ddd}`);
      const d = await r.json();
      await send(d.cities ? `📞 DDD ${ddd} — ${d.state}\n\n${d.cities.slice(0, 20).join(', ')}${d.cities.length > 20 ? '...' : ''}` : 'DDD não encontrado.');
      return true;
    }
    if (lower === '"feriados') {
      const ano = new Date().getFullYear();
      const r = await fetch(`https://brasilapi.com.br/api/feriados/v1/${ano}`);
      const d = await r.json();
      const hoje = new Date();
      const proximos = d.filter((f) => new Date(f.date) >= hoje).slice(0, 6);
      await send('📅 *Próximos feriados*\n\n' + proximos.map((f) => `${new Date(f.date + 'T12:00').toLocaleDateString('pt-BR')} — ${f.name}`).join('\n'));
      return true;
    }
    if (lower.startsWith('"wiki')) {
      const r = await fetch(`https://pt.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(arg.replace(/ /g, '_'))}`);
      const d = await r.json().catch(() => ({}));
      await send(d.extract ? `📚 *${d.title}*\n\n${d.extract.slice(0, 900)}` : 'Não achei na Wikipédia.');
      return true;
    }
    if (lower.startsWith('"encurtar')) {
      const r = await fetch(`https://is.gd/create.php?format=simple&url=${encodeURIComponent(arg)}`);
      const texto = await r.text();
      await send(texto.startsWith('http') ? `🔗 ${texto.trim()}` : 'Não consegui encurtar esse link.');
      return true;
    }
    if (lower.startsWith('"calc')) {
      const conta = arg.replace(/[^0-9+\-*/().,% ]/g, '').replace(',', '.').replace(/%/g, '/100');
      if (!conta) { await send('Manda: "calc 15% de 200 ou "calc 2+2*3'); return true; }
      const resultado = Function('"use strict"; return (' + conta + ')')();
      await send(`🧮 ${arg} = *${resultado}*`);
      return true;
    }
    if (lower.startsWith('"signo')) {
      const m = arg.match(/(\d{1,2})\/(\d{1,2})/);
      if (!m) { await send('Manda: "signo 25/12'); return true; }
      const dia = Number(m[1]), mes = Number(m[2]);
      const signo = dia <= SIGNOS[mes - 1][0] ? SIGNOS[mes - 1][1] : SIGNOS[mes][1];
      await send(`♈ Quem nasceu em ${m[1]}/${m[2]} é de *${signo}*`);
      return true;
    }
    if (lower === '"tomp3' || lower === '"audio') {
      const q = quotedMedia(msg);
      if (!q?.message?.videoMessage && !q?.message?.audioMessage) {
        await send('Marca um vídeo e manda "tomp3');
        return true;
      }
      const entrada = await saveMedia(q, sock, 'mp4');
      const saida = entrada.replace(/\.mp4$/, '.mp3');
      await run('ffmpeg', ['-y', '-i', entrada, '-vn', '-c:a', 'libmp3lame', '-b:a', '128k', saida]);
      await sock.sendMessage(jid, { audio: { url: saida }, mimetype: 'audio/mpeg' }, { quoted: msg });
      await fs.rm(entrada, { force: true }); await fs.rm(saida, { force: true });
      return true;
    }
    if (lower.startsWith('"falar')) {
      const q = quotedMedia(msg);
      const textoQ = q?.message?.conversation || q?.message?.extendedTextMessage?.text;
      const texto = arg || textoQ;
      if (!texto) { await send('Manda: "falar seu texto'); return true; }
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=pt-BR&q=${encodeURIComponent(texto.slice(0, 200))}`;
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      const buf = Buffer.from(await r.arrayBuffer());
      const mp3Tmp = path.join('/tmp', 'falar-' + Date.now() + '.mp3');
      const oggTmp = mp3Tmp.replace(/\.mp3$/, '.ogg');
      await fs.writeFile(mp3Tmp, buf);
      await run('ffmpeg', ['-y', '-i', mp3Tmp, '-vn', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '32k', oggTmp]);
      await sock.sendMessage(jid, { audio: { url: oggTmp }, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
      await fs.rm(mp3Tmp, { force: true }); await fs.rm(oggTmp, { force: true });
      return true;
    }
    if (lower.startsWith('"fazernick')) {
      const estilos = [
        (t) => t.split('').join(' '),
        (t) => '꧁' + t + '꧂',
        (t) => '★' + t + '★',
        (t) => t.toUpperCase().split('').join('・'),
        (t) => '『' + t + '』',
        (t) => t.replace(/[aeiou]/gi, (c) => ({ a: '4', e: '3', i: '1', o: '0', u: 'µ' }[c.toLowerCase()] || c)),
      ];
      await send('✨ *Nicks*\n\n' + estilos.map((e) => e(arg || nome)).join('\n'));
      return true;
    }
    if (lower === '"tagme') {
      await send(`👋 @${user.split('@')[0]}`, [user]);
      return true;
    }
    if (lower.startsWith('"wame')) {
      const numero = arg.replace(/\D/g, '') || user.split('@')[0];
      await send(`🔗 https://wa.me/${numero}`);
      return true;
    }
    if (lower.startsWith('"lembrete')) {
      const m = arg.match(/^(\d+)\s*(min|h)\s+(.+)$/i) || arg.match(/^(\d{1,2}):(\d{2})\s+(.+)$/);
      if (!m) { await send('Manda: "lembrete 30min texto, "lembrete 2h texto ou "lembrete 18:30 texto'); return true; }
      let ms, texto;
      if (m[2] === 'min' || m[2] === 'h') {
        ms = Number(m[1]) * (m[2] === 'h' ? 3600000 : 60000);
        texto = m[3];
      } else {
        const alvo = new Date();
        alvo.setHours(Number(m[1]), Number(m[2]), 0, 0);
        if (alvo <= new Date()) alvo.setDate(alvo.getDate() + 1);
        ms = alvo - new Date();
        texto = m[3];
      }
      const id = ++lembreteId;
      const timer = setTimeout(() => {
        sock.sendMessage(jid, { text: `⏰ @${user.split('@')[0]} *LEMBRETE:* ${texto}`, mentions: [user] }).catch(() => {});
        const lista = lembretes.get(user) || [];
        lembretes.set(user, lista.filter((l) => l.id !== id));
      }, ms);
      const lista = lembretes.get(user) || [];
      lista.push({ id, texto, quando: Date.now() + ms, timer });
      lembretes.set(user, lista);
      await send(`⏰ Lembrete ${id} marcado: "${texto}"`);
      return true;
    }
    if (lower === '"lembretes') {
      const lista = lembretes.get(user) || [];
      await send(lista.length ? '⏰ *Seus lembretes*\n\n' + lista.map((l) => `${l.id}. ${l.texto} — ${new Date(l.quando).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`).join('\n') : 'Nenhum lembrete.');
      return true;
    }
    if (lower.startsWith('"cancelarlembrete')) {
      const id = parseInt(arg, 10);
      const lista = lembretes.get(user) || [];
      const alvo = lista.find((l) => l.id === id);
      if (alvo) { clearTimeout(alvo.timer); lembretes.set(user, lista.filter((l) => l.id !== id)); await send('🗑️ Lembrete cancelado.'); }
      else await send('Lembrete não encontrado.');
      return true;
    }
    if (lower.startsWith('"lista') && isGroup) {
      listas.set(jid, { titulo: arg || 'Lista de presença', vou: new Set(), naovou: new Set(), criador: user });
      await send(`📋 *${arg || 'Lista de presença'}*\n\nManda *"vou* pra entrar e *"naovou* pra sair.`);
      return true;
    }
    if ((lower === '"vou' || lower === '"naovou' || lower === '"fecharlista') && isGroup) {
      const lista = listas.get(jid);
      if (!lista) { await send('Nenhuma lista aberta. Manda "lista título.'); return true; }
      if (lower === '"vou') { lista.vou.add(user); lista.naovou.delete(user); }
      if (lower === '"naovou') { lista.naovou.add(user); lista.vou.delete(user); }
      const texto = `📋 *${lista.titulo}*\n\n✅ Vão (${lista.vou.size}):\n${[...lista.vou].map((u) => '@' + u.split('@')[0]).join('\n') || 'ninguém ainda'}\n\n❌ Não vão (${lista.naovou.size}):\n${[...lista.naovou].map((u) => '@' + u.split('@')[0]).join('\n') || 'ninguém'}`;
      await send(texto, [...lista.vou, ...lista.naovou]);
      if (lower === '"fecharlista') listas.delete(jid);
      return true;
    }
  } catch (e) {
    console.error('utilidades:', e.message);
    await send('Deu erro aqui. Confere e tenta de novo.').catch(() => {});
    return true;
  }
  return false;
}
export function avisoAfk(sock, msg, jid) {
  const mencionados = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
  for (const m of mencionados) {
    const afk = afks.get(m);
    if (afk) {
      const min = Math.floor((Date.now() - afk.desde) / 60000);
      sock.sendMessage(jid, { text: `💤 @${m.split('@')[0]} tá AFK há ${min}min: ${afk.motivo}`, mentions: [m] }).catch(() => {});
    }
  }
  if (afks.has(msg.key.participant)) afks.delete(msg.key.participant);
}
