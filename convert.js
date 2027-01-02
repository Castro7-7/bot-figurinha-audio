import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import webpmux from 'node-webpmux';
import fs from 'node:fs/promises';
import sharp from 'sharp';

const run = promisify(execFile);

// Texto que aparece embaixo da figurinha quando a pessoa clica nela no WhatsApp
// (nome do pacote / autor, gravado nos metadados EXIF do WebP).
export const STICKER_PACK_NAME = 'DN Castro Lab ☣️';
export const STICKER_AUTHOR = 'Feito por DN Castro Lab ☣️\n\n5542999479163';

// Grava nome do pacote e autor nos metadados da figurinha WebP, no formato que
// o WhatsApp lê pra mostrar a descrição ao clicar na figurinha.
export async function addStickerMetadata(webpPath, packName = STICKER_PACK_NAME, author = STICKER_AUTHOR) {
  const copia = webpPath + '.bak';
  await fs.copyFile(webpPath, copia).catch(() => {});
  try {
  const img = new webpmux.Image();
  await img.load(webpPath);
  const json = {
    'sticker-pack-id': 'dn-castro-lab',
    'sticker-pack-name': packName,
    'sticker-pack-publisher': author,
    emojis: ['☣️'],
  };
  const exifAttr = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57,
    0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
  ]);
  const jsonBuffer = Buffer.from(JSON.stringify(json), 'utf-8');
  const exif = Buffer.concat([exifAttr, jsonBuffer]);
  exif.writeUIntLE(jsonBuffer.length, 14, 4);
  img.exif = exif;
  await img.save(webpPath);
  } catch (e) { console.error('metadados:', e.message); await fs.copyFile(copia, webpPath).catch(() => {}); }
  await fs.rm(copia, { force: true }).catch(() => {});
  return webpPath;
}

// Junta imagem + áudio num MP4 quadrado (figurinha com som de verdade não existe no
// WhatsApp: sticker é WebP e não carrega áudio. O vídeo curto é o formato que toca
// imagem e som juntos na conversa).
export async function imageAudioToVideo(imagePath, audioPath, outPath) {
  await run('ffmpeg', [
    '-y',
    '-loop', '1', '-i', imagePath,
    '-i', audioPath,
    '-vf', 'scale=720:720:force_original_aspect_ratio=decrease,pad=720:720:(ow-iw)/2:(oh-ih)/2:color=white,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage',
    '-c:a', 'aac', '-b:a', '128k',
    '-shortest', '-movflags', '+faststart',
    outPath,
  ]);
  return outPath;
}

// Vídeo -> "figurinha de áudio": MP4 quadrado de até 20 segundos, com o som original.
// Figurinha de verdade (WebP) não carrega áudio no WhatsApp, então o formato que
// toca imagem e som juntos na conversa é o vídeo curto.
export async function videoToAudioSticker(videoPath, outPath, maxSeconds = 20) {
  await run('ffmpeg', [
    '-y', '-i', videoPath,
    '-t', String(maxSeconds),
    '-vf', 'scale=720:720:force_original_aspect_ratio=decrease,pad=720:720:(ow-iw)/2:(oh-ih)/2:color=black,fps=30,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23',
    '-c:a', 'aac', '-b:a', '128k',
    '-metadata', `title=${STICKER_AUTHOR}`,
    '-metadata', `comment=${STICKER_AUTHOR}`,
    '-metadata', `artist=${STICKER_AUTHOR}`,
    '-movflags', '+faststart',
    outPath,
  ]);
  return outPath;
}

// Vídeo -> figurinha COM ÁUDIO de verdade (sound sticker do WhatsApp):
// figurinha animada WebP 512x512 (com a marca na descrição) + áudio Ogg Opus,
// enviados juntos pelo bot; o WhatsApp mostra como figurinha com ícone de som.
// Limites do WhatsApp: cada arquivo até 1 MB, som até 30s.
export async function videoToSoundSticker(inputPath, stickerPath, audioPath, maxSeconds = 20, criador = '') {
  // A animação precisa caber em 1 MB; o som pode ser mais longo que ela.
  // Tenta do melhor pro mais leve até caber.
  // Animação com a MESMA duração do áudio, pra não reiniciar no meio do som.
  let duration = maxSeconds;
  try {
    const { stdout } = await run('ffprobe', [
      '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', inputPath,
    ]);
    duration = Math.min(parseFloat(stdout) || maxSeconds, maxSeconds);
  } catch {}
  // Qualidade adaptativa: vídeo curto sai liso e bonito; vídeo longo perde
  // qualidade/quadros aos poucos pra continuar sincronizado e caber em 1 MB.
  // Começa direto na faixa que costuma caber, pra converter uma vez só.
  // Tentar do melhor pro pior em servidor fraco = lag infernal.
  // Menor resolução (384) + mais quadros: imagem um pouco mais suave de
  // qualidade, mas animação bem menos travada e conversão mais rápida.
  const tiers = duration <= 5
    ? [[15, 35], [12, 30]]
    : duration <= 8
      ? [[12, 30], [10, 26]]
      : duration <= 12
        ? [[10, 26], [8, 24]]
        : [[8, 22], [6, 24]];
  const attempts = [
    ...tiers.map(([fps, q]) => [duration, fps, q, 384]),
    // Reserva extrema: vídeo com muito movimento estoura 1 MB nas faixas
    // normais; desce qualidade, quadros e tamanho até caber, sempre com a
    // mesma duração do áudio. Acima de 1 MB o WhatsApp não baixa a figurinha.
    [duration, 4, 15, 512], [duration, 3, 20, 512], [duration, 3, 15, 384],
    [duration, 3, 10, 320], [duration, 2, 10, 256],
  ];
  for (const [seconds, fps, quality, sizePx] of attempts) {
    await run('ffmpeg', [
      '-y', '-i', inputPath,
      '-t', String(Math.min(seconds, maxSeconds)),
      '-vf', `fps=${fps},scale=${sizePx}:${sizePx}:force_original_aspect_ratio=increase,crop=${sizePx}:${sizePx}`,
      '-frames:v', '1', '-c:v', 'libwebp', '-lossless', '0', '-q:v', String(quality), '-loop', '0', '-an',
      stickerPath,
    ]);
    const { size } = await fs.stat(stickerPath);
    if (size < 950 * 1024) break;
  }
  await addStickerMetadata(stickerPath, STICKER_PACK_NAME, criador ? `Feito por ${criador}\n\n5542999479163` : STICKER_AUTHOR);
  await run('ffmpeg', [
    '-y', '-i', inputPath,
    '-t', String(duration),
    '-vn', '-map', '0:a:0',
    '-c:a', 'libopus', '-b:a', '64k', '-ar', '48000', '-ac', '1',
    audioPath,
  ]);
  return { stickerPath, audioPath };
}

// Imagem ou vídeo curto -> figurinha WebP 512x512 (sem áudio).
export async function mediaToSticker(inputPath, outPath, isVideo, criador = '') {
  // Sempre abaixo de 1 MB, senão o WhatsApp não baixa a figurinha.
  const attempts = isVideo
    ? [[384, 12, 30], [384, 10, 24], [320, 8, 22], [256, 6, 20]]
    : [[512, 1, 80], [512, 1, 50], [384, 1, 40]];
  if (!isVideo) {
    await sharp(inputPath).resize(512, 512, { fit: 'cover' }).webp({ quality: 80 }).toFile(outPath);
    await addStickerMetadata(outPath, STICKER_PACK_NAME, criador ? `Feito por ${criador}\n\n5542999479163` : STICKER_AUTHOR);
    return outPath;
  }
  for (const [sizePx, fps, quality] of attempts) {
    const args = ['-y', '-i', inputPath];
    if (isVideo) args.push('-t', '6');
    args.push(
      '-vf', `scale=${sizePx}:${sizePx}:force_original_aspect_ratio=increase,crop=${sizePx}:${sizePx},fps=${fps}`,
      '-frames:v', '1', '-c:v', 'libwebp', '-lossless', '0', '-q:v', String(quality), '-loop', '0', '-an',
      outPath,
    );
    await run('ffmpeg', args);
    const { size } = await fs.stat(outPath);
    if (size < 950 * 1024) break;
  }
  await addStickerMetadata(outPath, STICKER_PACK_NAME, criador ? `Feito por ${criador}\n\n5542999479163` : STICKER_AUTHOR);
  return outPath;
}
