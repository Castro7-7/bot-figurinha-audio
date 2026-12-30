import makeWASocket, {
  useMultiFileAuthState,
  downloadMediaMessage,
  DisconnectReason,
  fetchLatestBaileysVersion,
} from '@whiskeysockets/baileys';
import qrcode from 'qrcode-terminal';
import pino from 'pino';
import fs from 'node:fs/promises';
import path from 'node:path';
import { videoToSoundSticker, mediaToSticker } from './convert.js';
import { useMongoAuthState } from './auth-mongo.js';
import http from 'node:http';

// Prefixo que a pessoa manda junto com o vídeo (na legenda).
const PREFIXO = '#faudio';
const PREFIXO_STICKER = '#f';
const MAX_SEGUNDOS = 20;

const TMP = path.resolve('tmp');
await fs.mkdir(TMP, { recursive: true });

async function saveMedia(msg, sock, ext) {
  const buffer = await downloadMediaMessage(
    msg, 'buffer', {},
    { logger: pino({ level: 'silent' }), reuploadRequest: sock.updateMediaMessage },
  );
  const file = path.join(TMP, `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`);
  await fs.writeFile(file, buffer);
  return file;
}

let pairingRequested = false;

async function start() {
  const { state, saveCreds } = process.env.MONGODB_URI
    ? await useMongoAuthState(process.env.MONGODB_URI)
    : await useMultiFileAuthState('auth');
  const { version } = await fetchLatestBaileysVersion();
  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: ['Ubuntu', 'Chrome', '20.0.04'],
    markOnlineOnConnect: false,
  });

  // Conexão por código de pareamento (sem QR): rode com PAIRING_PHONE=5542999999999
  // (DDI + DDD + número, só dígitos). O código de 8 dígitos sai no terminal e a pessoa
  // digita no WhatsApp Business em Aparelhos conectados > Conectar um aparelho >
  // Conectar com número de telefone.
  const pairingPhone = (process.env.PAIRING_PHONE || '').replace(/\D/g, '');
  if (pairingPhone && !sock.authState.creds.registered && !pairingRequested) {
    pairingRequested = true;
    setTimeout(async () => {
      try {
        const code = await sock.requestPairingCode(pairingPhone);
        console.log(`Código de pareamento: ${code}`);
      } catch (err) {
        pairingRequested = false;
        console.error('Erro ao gerar código de pareamento:', err.message);
      }
    }, 5000);
  }

  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      console.log('Escaneie o QR code com o WhatsApp do número do bot:');
      qrcode.generate(qr, { small: true });
    }
    if (connection === 'open') console.log('Bot conectado.');
    if (connection === 'close') {
      const loggedOut = lastDisconnect?.error?.output?.statusCode === DisconnectReason.loggedOut;
      if (!loggedOut) start();
      else console.log('Sessão encerrada. Apague a pasta auth/ e rode de novo pra escanear outro QR.');
    }
  });

  sock.ev.on('messages.upsert', async ({ messages }) => {
    for (const msg of messages) {
      try {
        if (!msg.message || msg.key.fromMe) continue;
        const jid = msg.key.remoteJid;
        const m = msg.message;
        const text = (m.conversation || m.extendedTextMessage?.text || '').trim().toLowerCase();
        const caption = (m.videoMessage?.caption || m.imageMessage?.caption || '').trim().toLowerCase();

        if (text === '!ajuda' || text === '!menu') {
          await sock.sendMessage(jid, { text:
            'Bot de figurinha com áudio\n\n' +
            `Manda um vídeo com a legenda ${PREFIXO} que eu devolvo a figurinha de áudio, de até ${MAX_SEGUNDOS} segundos, quadrada e com o som original.\n` +
            `Manda imagem ou vídeo curto com a legenda ${PREFIXO_STICKER} pra virar figurinha normal.` });
          continue;
        }

        // Vídeo + prefixo = figurinha de áudio de até 20 segundos
        if (m.videoMessage && caption.startsWith(PREFIXO)) {
          await sock.sendMessage(jid, { react: { text: '💅🏼', key: msg.key } });
          const input = await saveMedia(msg, sock, 'mp4');
          const stickerOut = path.join(TMP, `${Date.now()}-figaudio.webp`);
          const audioOut = path.join(TMP, `${Date.now()}-figaudio.ogg`);
          await videoToSoundSticker(input, stickerOut, audioOut, MAX_SEGUNDOS);
          await sock.sendMessage(jid, {
            sticker: await fs.readFile(stickerOut),
            sound: { url: audioOut },
          }, { quoted: msg });
          await fs.rm(input, { force: true });
          await fs.rm(stickerOut, { force: true });
          await fs.rm(audioOut, { force: true });
          continue;
        }

        // Figurinha normal: imagem/vídeo com legenda !sticker
        if ((m.imageMessage || m.videoMessage) && caption.startsWith(PREFIXO_STICKER) && !caption.startsWith(PREFIXO)) {
          await sock.sendMessage(jid, { react: { text: '💅🏼', key: msg.key } });
          const isVideo = Boolean(m.videoMessage);
          const input = await saveMedia(msg, sock, isVideo ? 'mp4' : 'jpg');
          const out = input.replace(/\.(mp4|jpg)$/, '.webp');
          await mediaToSticker(input, out, isVideo);
          await sock.sendMessage(jid, { sticker: await fs.readFile(out) });
          await fs.rm(input, { force: true }); await fs.rm(out, { force: true });
        }
      } catch (err) {
        console.error('Erro ao processar mensagem:', err.message);
      }
    }
  });
}

const port = process.env.PORT || 3000;
http.createServer((req, res) => { res.writeHead(200); res.end('bot online'); }).listen(port);
start();
