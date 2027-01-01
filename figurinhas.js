import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { addStickerMetadata } from './convert.js';
const run = promisify(execFile);
const somCache = new Map();
export async function registrarSomSticker(sock, msg, saveMedia) {
  const m = msg.message || {};
  const sticker = m.stickerMessage || m.audioStickerMessage?.message?.stickerMessage || m.audioStickerMessage?.stickerMessage;
  const audio = sticker?.audioMessage || m.audioStickerMessage?.audioMessage;
  if (!sticker?.directPath || !audio) return;
  try {
    const audioPath = await saveMedia({ key: msg.key, message: { audioMessage: audio } }, sock, 'ogg');
    const buf = await fs.readFile(audioPath);
    somCache.set(sticker.directPath.split('?')[0], buf);
    await fs.rm(audioPath, { force: true });
    console.log('Som de figurinha guardado:', somCache.size);
  } catch (e) { console.error('guardar som:', e.message); }
}
const esc = (t) => String(t).replace(/[<>&"]/g, '');
function quebra(texto, max) {
  const palavras = texto.split(/\s+/); const linhas = []; let atual = '';
  for (const p of palavras) {
    if ((atual + ' ' + p).trim().length > max && atual) { linhas.push(atual); atual = p; }
    else atual = (atual + ' ' + p).trim();
  }
  if (atual) linhas.push(atual);
  return linhas.slice(0, 8);
}
async function stickerDeSvg(svg, tmp, nome) {
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  const out = path.join(tmp, nome + '-' + Date.now() + '.webp');
  await sharp(png).resize(512, 512).webp({ quality: 90 }).toFile(out);
  await addStickerMetadata(out);
  return out;
}
function svgTexto(texto, { fundo, cor, contorno }) {
  const linhas = quebra(texto, 14);
  const maior = Math.max(...linhas.map((l) => l.length), 1);
  const fonte = Math.min(linhas.length <= 2 ? 92 : linhas.length <= 4 ? 72 : 54, Math.floor(460 / (maior * 0.58)));
  const y0 = 256 - (linhas.length - 1) * fonte * 0.62;
  const textos = linhas.map((l, i) =>
    `<text x="256" y="${y0 + i * fonte * 1.24}" font-size="${fonte}" font-family="sans-serif" font-weight="bold" fill="${cor}" text-anchor="middle" ${contorno ? `stroke="#000" stroke-width="10" paint-order="stroke"` : ''}>${esc(l)}</text>`).join('');
  return `<svg width="512" height="512" xmlns="http://www.w3.org/2000/svg"><rect width="512" height="512" fill="${fundo}"/>${textos}</svg>`;
}
const BRATS = {
  '"brat': ['#8ace00', '#000000'], '"bratbranco': ['#ffffff', '#000000'],
  '"bratrosa': ['#ffb7d5', '#000000'], '"bratpreto': ['#111111', '#ffffff'],
  '"bratvinho': ['#5e1224', '#ffffff'], '"bratazul': ['#7ec8e3', '#000000'],
};
const FILTROS = {
  '"desfoque': (img) => img.blur(12),
  '"pixel': async (img, buf) => sharp(await sharp(buf).resize(32, 32).png().toBuffer()).resize(512, 512, { kernel: 'nearest' }),
  '"inverter': (img) => img.negate(),
  '"cinza': (img) => img.grayscale(),
  '"sepia': (img) => img.modulate({ saturation: 0.35 }).tint('#c8a165'),
  '"espelho': (img) => img.flop(),
  '"triste': (img) => img.modulate({ brightness: 0.85, saturation: 0.5 }).tint('#7ea8c8'),
  '"brilho': (img) => img.modulate({ brightness: 1.45 }),
  '"contraste': (img) => img.linear(1.5, -60),
};
export async function handleFigurinhas(sock, msg, jid, textoBruto, legendaBruta, helpers) {
  const { saveMedia, quotedMedia, tmp } = helpers;
  const cmd = (legendaBruta || textoBruto).trim();
  const lower = cmd.toLowerCase();
  const arg = cmd.replace(/^"\S+\s*/, '').trim();
  const enviarSticker = async (arquivo) => {
    await sock.sendMessage(jid, { sticker: { url: arquivo } }, { quoted: msg });
    await fs.rm(arquivo, { force: true });
  };
  try {
    if (lower.startsWith('"ttp ') || lower.startsWith('"attp ') || Object.keys(BRATS).some((b) => lower.startsWith(b + ' '))) {
      if (!arg) return false;
      if (lower.startsWith('"attp')) {
        const cores = ['#ff3c78', '#ffc93c', '#38b6ff', '#2ee59d', '#b45cff', '#ff9e57'];
        const frames = [];
        for (let i = 0; i < 6; i++) {
          frames.push(await sharp(Buffer.from(svgTexto(arg, { fundo: 'transparent', cor: cores[i], contorno: true }))).png().toBuffer());
        }
        const dir = path.join(tmp, 'attp-' + Date.now());
        await fs.mkdir(dir, { recursive: true });
        for (let i = 0; i < frames.length; i++) await fs.writeFile(path.join(dir, i + '.png'), frames[i]);
        const out = path.join(tmp, 'attp-' + Date.now() + '.webp');
        await run('ffmpeg', ['-y', '-framerate', '6', '-i', path.join(dir, '%d.png'), '-vf', 'scale=512:512', '-loop', '0', '-c:v', 'libwebp', '-q:v', '80', out]);
        await addStickerMetadata(out);
        await enviarSticker(out);
        await fs.rm(dir, { recursive: true, force: true });
        return true;
      }
      const brat = Object.keys(BRATS).find((b) => lower.startsWith(b));
      const [fundo, cor] = brat ? BRATS[brat] : ['transparent', '#ffffff'];
      await enviarSticker(await stickerDeSvg(svgTexto(arg, { fundo, cor, contorno: !brat }), tmp, 'texto'));
      return true;
    }
    if (lower.startsWith('"bratanimado ')) {
      const palavras = arg.split(/\s+/).slice(0, 10);
      const dir = path.join(tmp, 'brat-' + Date.now());
      await fs.mkdir(dir, { recursive: true });
      for (let i = 1; i <= palavras.length; i++) {
        const png = await sharp(Buffer.from(svgTexto(palavras.slice(0, i).join(' '), { fundo: '#8ace00', cor: '#000000' }))).png().toBuffer();
        await fs.writeFile(path.join(dir, (i - 1) + '.png'), png);
      }
      const out = path.join(tmp, 'brat-' + Date.now() + '.webp');
      await run('ffmpeg', ['-y', '-framerate', '2', '-i', path.join(dir, '%d.png'), '-vf', 'scale=512:512', '-loop', '0', '-c:v', 'libwebp', '-q:v', '80', out]);
      await addStickerMetadata(out);
      await enviarSticker(out);
      await fs.rm(dir, { recursive: true, force: true });
      return true;
    }
    if (lower === '"toimg' || lower === '"togif' || lower.startsWith('"take') || (lower === '"clonar' && (quotedMedia(msg)?.message?.stickerMessage || quotedMedia(msg)?.message?.audioStickerMessage))) {
      const q = quotedMedia(msg);
      const stickerInner = q?.message?.stickerMessage || q?.message?.audioStickerMessage?.stickerMessage || q?.message?.audioStickerMessage;
      if (!stickerInner) {
        await sock.sendMessage(jid, { text: 'Marca uma figurinha e manda o comando 😂' }, { quoted: msg });
        return true;
      }
      const dlMsg = q.message.stickerMessage ? q : { key: q.key, message: { stickerMessage: stickerInner } };
      const webpPath = await saveMedia(dlMsg, sock, 'webp');
      if (lower === '"toimg') {
        const png = await sharp(webpPath).png().toBuffer();
        await sock.sendMessage(jid, { image: png }, { quoted: msg });
      } else if (lower === '"togif') {
        const out = webpPath.replace(/\.webp$/, '.mp4');
        await run('ffmpeg', ['-y', '-i', webpPath, '-movflags', 'faststart', '-pix_fmt', 'yuv420p', out]);
        await sock.sendMessage(jid, { video: { url: out }, gifPlayback: true }, { quoted: msg });
        await fs.rm(out, { force: true });
      } else {
        const nome = lower === '"clonar' ? 'DN Castro Lab ☣️' : (arg || 'DN Castro Lab ☣️');
        await addStickerMetadata(webpPath, nome, 'Feito por ' + (msg.pushName || 'DN Castro Lab') + '\n\n5542999479163');
        const audioInner = stickerInner?.audioMessage || q.message.audioStickerMessage?.audioMessage || q.message.audioStickerMessage?.message?.stickerMessage?.audioMessage || q.message.audioMessage;
        if (audioInner) {
          try {
            const audioPath = await saveMedia({ key: q.key, message: { audioMessage: audioInner } }, sock, 'ogg');
            await sock.sendMessage(jid, { sticker: { url: webpPath }, sound: { url: audioPath } }, { quoted: msg });
            await fs.rm(audioPath, { force: true });
          } catch (e) {
            console.error('clonar som:', e.message, JSON.stringify(Object.keys(q.message.audioStickerMessage || {})));
            await enviarSticker(webpPath);
          }
        } else if (stickerInner?.directPath && somCache.has(stickerInner.directPath.split('?')[0])) {
          const audioPath = path.join(tmp, 'clonar-som-' + Date.now() + '.ogg');
          await fs.writeFile(audioPath, somCache.get(stickerInner.directPath.split('?')[0]));
          await sock.sendMessage(jid, { sticker: { url: webpPath }, sound: { url: audioPath } }, { quoted: msg });
          await fs.rm(audioPath, { force: true });
        } else {
          await enviarSticker(webpPath);
        }
        return true;
      }
      await fs.rm(webpPath, { force: true });
      return true;
    }
    if (lower === '"qc') {
      const q = quotedMedia(msg);
      const textoQ = q?.message?.conversation || q?.message?.extendedTextMessage?.text;
      if (!textoQ) {
        await sock.sendMessage(jid, { text: 'Marca uma mensagem de texto e manda "qc 😂' }, { quoted: msg });
        return true;
      }
      const linhas = quebra(textoQ, 26).slice(0, 6);
      const altura = 130 + linhas.length * 44;
      const svg = `<svg width="512" height="512" xmlns="http://www.w3.org/2000/svg">
        <rect x="36" y="${256 - altura / 2}" width="440" height="${altura}" rx="24" fill="#1f2c34"/>
        <text x="64" y="${256 - altura / 2 + 48}" font-size="30" font-family="sans-serif" font-weight="bold" fill="#53bdeb">${esc(msg.pushName || 'Alguém')}</text>
        ${linhas.map((l, i) => `<text x="64" y="${256 - altura / 2 + 100 + i * 44}" font-size="34" font-family="sans-serif" fill="#e9edef">${esc(l)}</text>`).join('')}
      </svg>`;
      await enviarSticker(await stickerDeSvg(svg, tmp, 'qc'));
      return true;
    }
    const fotoCmds = ['"redonda', '"wasted', '"preso', '"rip', '"procurado', ...Object.keys(FILTROS)];
    if (fotoCmds.includes(lower.split(' ')[0])) {
      const alvo = legendaBruta ? msg : quotedMedia(msg);
      const mencionados = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
      let buf;
      let imgPath = null;
      if (mencionados.length) {
        try {
          const url = await sock.profilePictureUrl(mencionados[0], 'image');
          const r = await fetch(url);
          buf = Buffer.from(await r.arrayBuffer());
        } catch {
          await sock.sendMessage(jid, { text: 'Essa pessoa esconde a foto de perfil, covarde 😂' }, { quoted: msg });
          return true;
        }
      } else if (alvo?.message?.imageMessage) {
        imgPath = await saveMedia(alvo, sock, 'jpg');
        buf = await fs.readFile(imgPath);
      } else {
        await sock.sendMessage(jid, { text: 'Manda a foto com o comando na legenda, marca uma foto, ou marca a pessoa: "preso @pessoa 😂' }, { quoted: msg });
        return true;
      }
      let img = sharp(buf).resize(512, 512, { fit: 'cover' });
      const c = lower.split(' ')[0];
      if (FILTROS[c]) img = await FILTROS[c](img, buf);
      let png = await img.png().toBuffer();
      if (c === '"redonda') {
        const mascara = Buffer.from('<svg width="512" height="512"><circle cx="256" cy="256" r="256" fill="#fff"/></svg>');
        png = await sharp(png).composite([{ input: mascara, blend: 'dest-in' }]).png().toBuffer();
      }
      const sobreposicoes = {
        '"wasted': '<rect width="512" height="512" fill="#000" opacity="0.35"/><text x="256" y="290" font-size="84" font-family="serif" font-weight="bold" fill="#c0392b" text-anchor="middle" letter-spacing="8">WASTED</text>',
        '"preso': Array.from({ length: 7 }, (_, i) => `<rect x="${30 + i * 72}" y="0" width="26" height="512" fill="#222" opacity="0.85"/>`).join('') + '<rect y="60" width="512" height="30" fill="#222" opacity="0.85"/><rect y="420" width="512" height="30" fill="#222" opacity="0.85"/>',
        '"rip': '<rect width="512" height="512" fill="#000" opacity="0.3"/><path d="M156 512 L156 220 Q156 110 256 110 Q356 110 356 220 L356 512 Z" fill="#555" opacity="0.92"/><text x="256" y="240" font-size="72" font-family="serif" font-weight="bold" fill="#ddd" text-anchor="middle">R.I.P.</text>',
        '"procurado': '<rect width="512" height="512" fill="#d8b878" opacity="0.25"/><text x="256" y="86" font-size="70" font-family="serif" font-weight="bold" fill="#3a2410" text-anchor="middle">PROCURADO</text><text x="256" y="478" font-size="40" font-family="serif" font-weight="bold" fill="#3a2410" text-anchor="middle">RECOMPENSA</text>',
      };
      if (c === '"wasted') png = await sharp(png).grayscale().png().toBuffer();
      if (sobreposicoes[c]) {
        png = await sharp(png).composite([{ input: Buffer.from(`<svg width="512" height="512" xmlns="http://www.w3.org/2000/svg">${sobreposicoes[c]}</svg>`) }]).png().toBuffer();
      }
      const out = path.join(tmp, 'foto-' + Date.now() + '.webp');
      await sharp(png).webp({ quality: 88 }).toFile(out);
      await addStickerMetadata(out);
      await enviarSticker(out);
      if (imgPath) await fs.rm(imgPath, { force: true });
      return true;
    }
  } catch (e) {
    console.error('figurinhas:', e.message);
    await sock.sendMessage(jid, { text: 'Deu erro aqui. Tenta de novo.' }, { quoted: msg }).catch(() => {});
    return true;
  }
  return false;
}
