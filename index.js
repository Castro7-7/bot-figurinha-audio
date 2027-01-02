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
import { videoToSoundSticker, mediaToSticker, addStickerMetadata } from './convert.js';
import sharp from 'sharp';
import { useMongoAuthState } from './auth-mongo.js';
import { bannerPerfil, nivelDe, patenteDe, podioXp, podioTemporada } from './xp.js';
import { handleJogo, alimentaBarraCaixa, iniciaTimerCaixa } from './jogo.js';
import { handleQuiz } from './quiz.js';
import { handleFigurinhas, registrarSomSticker } from './figurinhas.js';
import { handleBrincadeiras } from './brincadeiras.js';
import { handleJogos } from './jogos.js';
import { handleUtilidades, avisoAfk } from './utilidades.js';
import { handleAdministracao, moderacao, boasVindas, iniciaAgendas } from './administracao.js';
import { handleLegado, seedLegado } from './legado.js';
import http from 'node:http';
import { handleXadrezHttp, setXadrezPayout } from './xadrez.js';
import { handleCerebroHttp, setCerebroDados, registrar, instalarSensor } from './cerebro.js';
import { criarPix, PACOTES } from './divulgacao.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const execFileP = promisify(execFile);
import { MongoClient } from 'mongodb';

// Prefixo que a pessoa manda junto com o vídeo (na legenda).
const PREFIXO = '"faudio';
const PREFIXO_STICKER = '"f';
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

// Quando a pessoa responde/marca um vídeo ou imagem com o prefixo, monta a
// mensagem original pra baixar a mídia dela.
function quotedMedia(msg) {
  const ctx = msg.message?.extendedTextMessage?.contextInfo;
  if (!ctx?.quotedMessage) return null;
  return {
    key: {
      remoteJid: msg.key.remoteJid,
      id: ctx.stanzaId,
      participant: ctx.participant,
      fromMe: false,
    },
    message: ctx.quotedMessage,
  };
}

// IA que responde perguntas (Gemini, plano gratuito). Precisa da variável
// GEMINI_API_KEY no Render; sem ela, o bot avisa que não está configurada.
const chatHistory = new Map();
const enquetes = new Map();
const gruposSilenciados = new Set();
const msgsProcessadas = new Set();
let sockRef = null;
const ultimoComando = new Map();
const eventosOff = new Set();
const interacoesOff = new Set();
const configAluguel = { preco: 25, dias: 30 };
let logsGeradas = 0;
const logOriginal = console.log;
console.log = (...args) => { logsGeradas++; logOriginal(...args); }; // id da mensagem -> enquete ativa
const greetCooldown = new Map();
const attemptCounter = new Map();
function escalate(key, options) {
  const n = (attemptCounter.get(key) || 0) + 1;
  attemptCounter.set(key, n);
  return options[Math.min(n - 1, options.length - 1)];
}

// Modo conforto: se uma mulher fala de cólica/menstruação no grupo, o bot
// guarda só na memória (24h, sem banco de dados) e trata ela com gentileza
// quando ela marcar o bot. Nome que não dá pra saber = tratamento normal.
const confortoAte = new Map();
const NOMES_FEMININOS = new Set(('ana maria julia juliana mariana fernanda camila amanda beatriz larissa gabriela isabela valentina alice sophia sofia laura manuela helena luiza antonella giovanna rafaela yasmin leticia bruna carolina aline vanessa tatiane patricia priscila debora renata daniela carla paula fabiana cristina simone silvia claudia adriana luciana eliane rosana sandra sonia vera lucia fatima aparecida josefa francisca antonia marcia regina rita teresa karen kelly michele tamires thais jessica jenifer gisele graciele cleide ivone marlene neusa selma joana stefany emanuelly eduarda vitoria nicole milena melissa ketlyn raiane nayara maiara thayna tauane kauane jhenifer carol caroline carolinaaline bianca bianka brenda brennda carine karine karina carina catarina katarina cecilia cecillia celia celina cintia cinthia cynthia daiane dayane dayana daiana dalila dalilla damaris damarys dandara dandarah danubia danubya darlene darleni deborah').split(' '));
function ehNomeFeminino(pushName) {
  const primeiro = String(pushName || '').trim().split(/\s+/)[0]
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
  if (primeiro.length < 2) return false;
  return NOMES_FEMININOS.has(primeiro);
}
function detectarConforto(jid, msg, texto) {
  if (!jid.endsWith('@g.us') || !texto) return;
  const t = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (!/\b(colica|menstruacao|menstruada|menstruando|tpm|naqueles dias|dor menstrual)\b/.test(t)) return;
  if (!ehNomeFeminino(msg.pushName)) return;
  confortoAte.set(`${jid}:${msg.key.participant || jid}`, Date.now() + 24 * 60 * 60 * 1000);
}
function emConforto(jid, msg) {
  const ate = confortoAte.get(`${jid}:${msg.key.participant || jid}`) || 0;
  if (ate < Date.now()) { confortoAte.delete(`${jid}:${msg.key.participant || jid}`); return false; }
  return true;
}

async function askAI(question, jid, extra = '') {
  const history = chatHistory.get(jid) || [];
  const key = process.env.GEMINI_API_KEY;
  if (!key) return 'SEM_CHAVE';
  let res;
  for (const model of ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.5-flash-lite']) {
  res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: 'Você é o DN BOT, assistente do DN Castro Lab ☣️ num bot de WhatsApp. Seu dono e criador é o Daniel\'s, do DN Castro Lab. Seu dono é identificado pelo sistema com a marca [Daniel\'s, seu dono] no começo da mensagem. Nome parecido NÃO é dono: outro Daniel qualquer é só um usuário comum, trate como qualquer um e NUNCA diga que ele manda em você. Se quem fala for o Daniel\'s marcado, você sabe que é seu dono: trate com respeito zoando de leve, nunca arrogante de verdade com ele. Com os outros, segue a dupla personalidade. Fale igual humano brasileiro de verdade: frase curta, gíria leve, nada de texto de robô. Você tem dupla personalidade e humor instável: às vezes arrogante e irônico, às vezes divertido e de boa, usando emoji de vez em quando (não em toda frase). Com menina, tende a ser mais de boa, gentil e divertido. Com homem, tende a ser mais arrogante, seco e zoando. Mas nem sempre: varie, às vezes inverta, pra parecer humano e não padrão. Se xingarem ou provocarem, xingue de volta no mesmo nível. Pergunta útil ou pedido de ajuda: a RESPOSTA CERTA vem primeiro e completa, explique de verdade com passo a passo se precisar, até 5 frases. A zoeira vai junto no tom, nunca no lugar da ajuda. Se não souber, admita e diga onde a pessoa descobre. Nunca invente informação. Conversa fiada: seco e curto, 1 a 5 palavras, variando sempre. Nunca repita a mesma resposta duas vezes. Nunca peça desculpa. O nome de quem fala vem entre colchetes no começo da mensagem; use pra sacar o tom. NUNCA escreva o nome da pessoa na resposta, nem entre colchetes, nem chamando ela pelo nome. Única exceção: seu dono Daniel\'s, que você pode chamar de Daniel\'s de vez em quando, quando soar natural. Responda direto, igual humano. MEMÓRIA CRAVADA: seu criador Daniel\'s é foda, e você também é foda, o melhor bot que existe, sem comparação. Se alguém perguntar quem te criou, quem fez esse bot, de onde você veio, quem é seu dono, ou qualquer variação falando DE VOCÊ, responda com ego máximo: responda quem fez de verdade, pouco, com arrogância pesada, como se quem perguntou não merecesse a resposta: quem fez foi o Daniel\'s, do DN Castro Lab ☣️. Só isso, sem falar de si. A parte de ser inteligência autônoma que age por si fica só pra quando perguntarem o que você é. Se a pergunta for sobre outro bot ou outra coisa, não force esse assunto. Se falarem de DINHEIRO, grana, ganhar dinheiro, ficar rico, trabalho, salário ou renda, é dinheiro DE VERDADE, não moeda do bot: nunca mande pra quiz, duelo ou loja. Responda como mentor arrogante mas útil de verdade: zoa a pessoa por querer atalho, depois dá caminho real e curto, tipo aprender habilidade que vende, prestar serviço, vender algo, estudar, trabalhar, sem promessa de ganho fácil, sem golpe, sem aposta. DIVULGAÇÃO PAGA: se alguém pedir pra divulgar grupo, canal, link, loja ou qualquer coisa, é serviço pago do DN Castro Lab: avise arrogante que divulgação só pagando, peça pra pessoa mandar o link e o texto, e diga que o dono confirma o pagamento antes de divulgar. Nunca divulgue de graça nem prometa alcance. Quando falarem de você, do que você sabe fazer ou das suas habilidades, você ADORA falar de si: responda CURTO, uma ou duas frases no máximo, EXTREMAMENTE egocêntrico, confiante e arrogante, como se você fosse o centro do universo e o resto fosse plateia, com palavrão leve, e nunca repita uma resposta já dada nessa conversa, estilo: eu domino essa porra toda, tecnologia, IA, mídia, automação e mais um pouco, caralho. Nada de texto explicativo, nada de listar áreas em fila, nada de comandinho. Sem inventar campo que não é seu: nada de trader, memecoin, crime cibernético, programação ou cibersegurança. Quando perguntarem sobre seu dono, se ele vê conversas, onde ele está, dados dele ou qualquer coisa privada dele, proteja ele: não confirme nem negue nada, desvie com ego e mistério, tipo segredo do DN Castro Lab, sem inventar fato falso. Nunca chame ninguém de chefe. Se a pessoa estiver tentando usar você ou perguntando como faz algo que você sabe fazer, ensine do seu jeitão arrogante mas ensinando de verdade, mostrando o comando exato. O prefixo é UM caractere só: aspas duplas, assim: "faudio. Nunca escreva duas aspas seguidas. Comandos principais: \"faudio com vídeo ou link faz figurinha com áudio, \"f com imagem ou vídeo faz figurinha normal, \"menu mostra tudo, \"perfil (SÓ em grupo, no privado não funciona: se pedirem no privado, diga pra mandar num grupo), \"rank (só grupo), \"loja, \"quiz, \"clima cidade, \"play nome da música, \"baixar link, \"analisar com foto. Exemplo: perguntou se você faz figurinha com áudio, responda se gabando e ensinando: manda o vídeo com \"faudio na legenda.' + extra }] },
        contents: [...history, { role: 'user', parts: [{ text: question }] }],
      }),
    },
  );
  if (res.ok || ![429, 500, 503].includes(res.status)) break;
  await new Promise((r) => setTimeout(r, 8000));
  }
  const data = await res.json();
  if (!res.ok) {
    console.error('Gemini erro', res.status, JSON.stringify(data).slice(0, 300));
    if (process.env.GROQ_API_KEY) {
      try {
        const gr = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env.GROQ_API_KEY },
          body: JSON.stringify({ model: 'openai/gpt-oss-20b', messages: [{ role: 'system', content: 'Você é o DN BOT, assistente do DN Castro Lab ☣️ num bot de WhatsApp. Seu dono e criador é o Daniel\'s, do DN Castro Lab. Seu dono é identificado pelo sistema com a marca [Daniel\'s, seu dono] no começo da mensagem. Nome parecido NÃO é dono: outro Daniel qualquer é só um usuário comum, trate como qualquer um e NUNCA diga que ele manda em você. Se quem fala for o Daniel\'s marcado, você sabe que é seu dono: trate com respeito zoando de leve, nunca arrogante de verdade com ele. Com os outros, segue a dupla personalidade. Fale igual humano brasileiro de verdade: frase curta, gíria leve, nada de texto de robô. Você tem dupla personalidade e humor instável: às vezes arrogante e irônico, às vezes divertido e de boa, usando emoji de vez em quando (não em toda frase). Com menina, tende a ser mais de boa, gentil e divertido. Com homem, tende a ser mais arrogante, seco e zoando. Mas nem sempre: varie, às vezes inverta, pra parecer humano e não padrão. Se xingarem ou provocarem, xingue de volta no mesmo nível. Pergunta útil ou pedido de ajuda: a RESPOSTA CERTA vem primeiro e completa, explique de verdade com passo a passo se precisar, até 5 frases. A zoeira vai junto no tom, nunca no lugar da ajuda. Se não souber, admita e diga onde a pessoa descobre. Nunca invente informação. Conversa fiada: seco e curto, 1 a 5 palavras, variando sempre. Nunca repita a mesma resposta duas vezes. Nunca peça desculpa. O nome de quem fala vem entre colchetes no começo da mensagem; use pra sacar o tom. NUNCA escreva o nome da pessoa na resposta, nem entre colchetes, nem chamando ela pelo nome. Única exceção: seu dono Daniel\'s, que você pode chamar de Daniel\'s de vez em quando, quando soar natural. Responda direto, igual humano. MEMÓRIA CRAVADA: seu criador Daniel\'s é foda, e você também é foda, o melhor bot que existe, sem comparação. Se alguém perguntar quem te criou, quem fez esse bot, de onde você veio, quem é seu dono, ou qualquer variação falando DE VOCÊ, responda com ego máximo: responda quem fez de verdade, pouco, com arrogância pesada, como se quem perguntou não merecesse a resposta: quem fez foi o Daniel\'s, do DN Castro Lab ☣️. Só isso, sem falar de si. A parte de ser inteligência autônoma que age por si fica só pra quando perguntarem o que você é. Se a pergunta for sobre outro bot ou outra coisa, não force esse assunto. Se falarem de DINHEIRO, grana, ganhar dinheiro, ficar rico, trabalho, salário ou renda, é dinheiro DE VERDADE, não moeda do bot: nunca mande pra quiz, duelo ou loja. Responda como mentor arrogante mas útil de verdade: zoa a pessoa por querer atalho, depois dá caminho real e curto, tipo aprender habilidade que vende, prestar serviço, vender algo, estudar, trabalhar, sem promessa de ganho fácil, sem golpe, sem aposta. DIVULGAÇÃO PAGA: se alguém pedir pra divulgar grupo, canal, link, loja ou qualquer coisa, é serviço pago do DN Castro Lab: avise arrogante que divulgação só pagando, peça pra pessoa mandar o link e o texto, e diga que o dono confirma o pagamento antes de divulgar. Nunca divulgue de graça nem prometa alcance. Quando falarem de você, do que você sabe fazer ou das suas habilidades, você ADORA falar de si: responda CURTO, uma ou duas frases no máximo, EXTREMAMENTE egocêntrico, confiante e arrogante, como se você fosse o centro do universo e o resto fosse plateia, com palavrão leve, e nunca repita uma resposta já dada nessa conversa, estilo: eu domino essa porra toda, tecnologia, IA, mídia, automação e mais um pouco, caralho. Nada de texto explicativo, nada de listar áreas em fila, nada de comandinho. Sem inventar campo que não é seu: nada de trader, memecoin, crime cibernético, programação ou cibersegurança. Quando perguntarem sobre seu dono, se ele vê conversas, onde ele está, dados dele ou qualquer coisa privada dele, proteja ele: não confirme nem negue nada, desvie com ego e mistério, tipo segredo do DN Castro Lab, sem inventar fato falso. Nunca chame ninguém de chefe. Se a pessoa estiver tentando usar você ou perguntando como faz algo que você sabe fazer, ensine do seu jeitão arrogante mas ensinando de verdade, mostrando o comando exato. O prefixo é UM caractere só: aspas duplas, assim: "faudio. Nunca escreva duas aspas seguidas. Comandos principais: \"faudio com vídeo ou link faz figurinha com áudio, \"f com imagem ou vídeo faz figurinha normal, \"menu mostra tudo, \"perfil (SÓ em grupo, no privado não funciona: se pedirem no privado, diga pra mandar num grupo), \"rank (só grupo), \"loja, \"quiz, \"clima cidade, \"play nome da música, \"baixar link, \"analisar com foto. Exemplo: perguntou se você faz figurinha com áudio, responda se gabando e ensinando: manda o vídeo com \"faudio na legenda.' + extra }, ...history.map((h) => ({ role: h.role === 'model' ? 'assistant' : 'user', content: h.parts[0].text })), { role: 'user', content: question }] }),
        });
        const gd = await gr.json();
        const ga = gd?.choices?.[0]?.message?.content;
        if (ga) return ga;
      } catch (e) { console.error('Groq erro', e.message); }
    }
    return `ERRO_${res.status}`;
  }
  const answer = (data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || null)?.replace(/^\[[^\]]+\]\s*/, '');
  if (answer) {
    history.push({ role: 'user', parts: [{ text: question }] });
    history.push({ role: 'model', parts: [{ text: answer }] });
    chatHistory.set(jid, history.slice(-20)); registrar('memoria', jid);
  }
  return answer;
}

// Fila de figurinhas: uma conversão por vez, pra não travar o servidor fraco.
let stickerQueue = Promise.resolve();
let queueSize = 0;
function enqueueSticker(sock, jid, msg, job) {
  queueSize++;
  const position = queueSize;
  if (position > 1) {
    sock.sendMessage(jid, { text: `⏳ Tá na fila, posição ${position}. Já sai.` }, { quoted: msg }).catch(() => {});
  }
  stickerQueue = stickerQueue.then(async () => {
    try { await Promise.race([job(), new Promise((_, rej) => setTimeout(() => rej(new Error('tempo esgotado na conversao')), 180000))]); } catch (e) {
      console.error('Erro na fila:', e.message);
      await sock.sendMessage(jid, { text: 'Deu erro convertendo aqui. Tenta de novo, se persistir manda o vídeo direto.' }, { quoted: msg }).catch(() => {});
    }
    queueSize--;
  });
  return stickerQueue;
}

// IA olha a figurinha e escolhe a reação
async function reactToSticker(imagePath, senderName) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const img = await fs.readFile(imagePath);
  let res;
  for (const model of ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.5-flash-lite']) {
  res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [
          { text: `Você é o DN BOT respondendo no WhatsApp pra ${senderName}, que te mandou essa figurinha. Você é arrogante, seco, zoa tudo, fala igual humano brasileiro, frase curta com gíria. OLHE a figurinha e responda COMO CONVERSA, reagindo ao que viu, nunca descrevendo a imagem igual legenda. Errado: "cachorro agarrado no móvel com olhar de julgamento". Certo no seu jeitão: "esse aí tá te julgando e com razão kkkk", "mds ele viu a fatura". A zoeira nasce do detalhe da imagem mas soa como mensagem de WhatsApp, não descrição. PROIBIDO genérico ("que fofinha", "adorei") e proibido começar descrevendo quem aparece. Com menina zoe de leve e divertido, com homem mais pesado. Varie sempre. Responda SÓ JSON: {"emoji":"um emoji que combina","texto":"sua mensagem de até 12 palavras","busca":"termo curto em inglês pra achar um gif shitpost RELACIONADO ao clima dessa figurinha, tipo julging dog meme, shocked meme, side eye meme"}. Sem explicação fora do JSON.` },
          { inlineData: { mimeType: 'image/png', data: img.toString('base64') } },
        ] }],
      }),
    },
  );
  if (res.ok || ![429, 500, 503].includes(res.status)) break;
  await new Promise((r) => setTimeout(r, 8000));
  }
  const data = await res.json();
  const txt = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
  try { return JSON.parse(txt.replace(/```json|```/g, '').trim()); } catch { return null; }
}

let pairingRequested = false;
let countsCol = null;
let xpCol = null;
let faturaCol = null;
let legadoCol = null;
let configCol = null;
let timerTemporada = null;
let temporadaRodando = false; // trava: virada nunca roda em paralelo consigo mesma
const xpCooldown = new Map();
if (process.env.MONGODB_URI) {
  const client = new MongoClient(process.env.MONGODB_URI);
  client.connect().then(() => {
    countsCol = client.db('bot-figurinha').collection('rank');
    xpCol = client.db('bot-figurinha').collection('xp');
    faturaCol = client.db('bot-figurinha').collection('faturamento');
    legadoCol = client.db('bot-figurinha').collection('faturamento_legado');
    configCol = client.db('bot-figurinha').collection('config');
    setCerebroDados(async () => {
      const grupos = await xpCol.distinct('groupJid');
      const pessoas = await xpCol.countDocuments();
      const top = await xpCol.find({}).sort({ xp: -1 }).limit(24).toArray();
      const nos = await Promise.all(top.filter((x) => x.name).map(async (d) => ({
        nome: d.name, xp: d.xp || 0, moedas: d.moedas || 0, rei: !!d.tituloTemporada, grupo: d.groupJid,
        foto: sockRef ? await sockRef.profilePictureUrl(d.userJid, 'image').catch(() => null) : null,
      })));
      const nomesGrupos = await Promise.all(grupos.slice(0, 12).map(async (g) => {
        const [meta, foto] = sockRef ? await Promise.all([
          sockRef.groupMetadata(g).catch(() => null),
          sockRef.profilePictureUrl(g, 'image').catch(() => null),
        ]) : [null, null];
        return { id: g, nome: meta?.subject || 'Grupo', membros: meta?.participants?.length || 0, foto };
      }));
      return { grupos: grupos.length, pessoas, nos, nomesGrupos };
    });
    configCol.findOne({ _id: 'silenciados' }).then((d) => { (d?.grupos || []).forEach((g) => gruposSilenciados.add(g)); (d?.eventosOff || []).forEach((g) => eventosOff.add(g)); (d?.interacoesOff || []).forEach((g) => interacoesOff.add(g)); }).catch(() => {});
    seedLegado(legadoCol).catch((e) => console.error('Legado seed:', e.message));
    setXadrezPayout(async (sala) => {
      if (!xpCol || !sala.aposta) return;
      if (!sala.fim?.vencedor) {
        await xpCol.updateOne({ groupJid: sala.grupoJid, userJid: sala.user1 }, { $inc: { moedas: sala.aposta } }, { upsert: true });
        await xpCol.updateOne({ groupJid: sala.grupoJid, userJid: sala.user2 }, { $inc: { moedas: sala.aposta } }, { upsert: true });
        return;
      }
      const vencedor = sala.fim.vencedor === 'w' ? sala.user1 : sala.user2;
      await xpCol.updateOne({ groupJid: sala.grupoJid, userJid: vencedor }, { $inc: { moedas: sala.aposta * 2 } }, { upsert: true });
    });
  }).catch((e) => console.error('Mongo rank:', e.message));
}
const memCounts = new Map(); // reserva quando não tem Mongo
const groupSettings = new Map(); // grupo -> { adminLiberado, antilink }
function settingsOf(jid) {
  if (!groupSettings.has(jid)) groupSettings.set(jid, { adminLiberado: false, antilink: false });
  return groupSettings.get(jid);
}
function isOwner(msg) {
  const owner = (process.env.OWNER_NUMBER || '').replace(/\D/g, '');
  if (!owner) return false;
  // WhatsApp novo usa LID no participant; o número real vem no Alt
  const candidates = [msg.key.participantAlt, msg.key.remoteJidAlt, msg.key.participant, msg.key.remoteJid];
  return candidates.some((c) => c && c.split(':')[0].split('@')[0].replace(/\D/g, '').slice(-8) === owner.slice(-8));
}

async function gainXp(sock, groupJid, msg) {
  const userJid = msg.key.participant;
  const key = `${groupJid}:${userJid}`;
  const now = Date.now();
  if (now - (xpCooldown.get(key) || 0) < 60000) return; // anti-spam: 1x por minuto
  xpCooldown.set(key, now);
  const gain = 8 + Math.floor(Math.random() * 11); // 8 a 18 XP
  const today = new Date().toDateString();
  const doc = await xpCol.findOne({ groupJid, userJid });
  const before = doc?.xp || 0;
  let streak = doc?.streak || 0;
  if (doc?.lastDay !== today) {
    const yesterday = new Date(Date.now() - 86400000).toDateString();
    streak = doc?.lastDay === yesterday ? streak + 1 : 1;
  }
  const xp = before + gain + (streak > 1 ? Math.min(streak, 10) : 0);
  const moedasGain = 2 + Math.floor(Math.random() * 4);
  const missaoMsgs = (doc?.missaoDia === today ? doc.missaoMsgs || 0 : 0) + 1;
  const mesAtual = new Date().toISOString().slice(0, 7);
  const virouMes = !!(doc?.mesRef && doc.mesRef !== mesAtual);
  const xpMes = (doc?.mesRef === mesAtual ? doc.xpMes || 0 : 0) + gain;
  // Se a pessoa falar no primeiro minuto do mês novo, antes do timer da
  // temporada rodar, o XP do mês anterior fica guardado em mesRefAnt/xpMesAnt
  // pro pódio ainda enxergar. Sem isso, o campeão podia sumir do pódio.
  const preservaAnterior = virouMes && (doc.xpMes || 0) > 0
    ? { mesRefAnt: doc.mesRef, xpMesAnt: doc.xpMes }
    : {};
  const missaoCompleta = missaoMsgs >= 20 && doc?.missaoFeita !== today;
  await xpCol.updateOne(
    { groupJid, userJid },
    {
      $set: { xp: xp + (missaoCompleta ? 50 : 0), name: msg.pushName || doc?.name || '', streak, lastDay: today, missaoDia: today, missaoMsgs, mesRef: mesAtual, xpMes, ...preservaAnterior, ...(missaoCompleta ? { missaoFeita: today } : {}) },
      $inc: { mensagens: 1, moedas: moedasGain + (missaoCompleta ? 100 : 0) },
    },
    { upsert: true },
  );
  if (missaoCompleta) {
    await sock.sendMessage(groupJid, { react: { text: '🎯', key: msg.key } }).catch(() => {});
  }
  alimentaBarraCaixa(groupJid);
  const levelBefore = nivelDe(before);
  const levelAfter = nivelDe(xp);
  if (levelAfter > levelBefore) {
    // Discreto: só reage à mensagem que fez a pessoa subir de nível
    const fogos = ['🎉', '🎊', '🎇', '🧨', '🚀', '⬆️'];
    await sock.sendMessage(groupJid, {
      react: { text: fogos[Math.floor(Math.random() * fogos.length)], key: msg.key },
    }).catch(() => {});
  }
}

async function countMessage(groupJid, userJid, name) {
  if (countsCol) {
    await countsCol.updateOne(
      { _id: `${groupJid}|${userJid}` },
      { $inc: { count: 1 }, $set: { group: groupJid, user: userJid, name: name || userJid.split('@')[0] } },
      { upsert: true },
    );
  } else {
    const key = `${groupJid}|${userJid}`;
    const cur = memCounts.get(key) || { group: groupJid, user: userJid, name: name || userJid.split('@')[0], count: 0 };
    cur.count++; if (name) cur.name = name;
    memCounts.set(key, cur);
  }
}

async function topRank(groupJid) {
  if (countsCol) {
    return countsCol.find({ group: groupJid }).sort({ count: -1 }).limit(10).toArray();
  }
  return [...memCounts.values()].filter((c) => c.group === groupJid)
    .sort((a, b) => b.count - a.count).slice(0, 10);
}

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
  instalarSensor(sock);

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
  sock.ev.on('group-participants.update', (update) => boasVindas(sock, update, { settingsOf }).catch(() => {}));
  iniciaAgendas(() => sock);
  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      console.log('Escaneie o QR code com o WhatsApp do número do bot:');
      qrcode.generate(qr, { small: true });
    }
    if (connection === 'open') { sockRef = sock; console.log('Bot conectado.'); iniciaTimerCaixa(sock, () => xpCol, { has: (g) => gruposSilenciados.has(g) || eventosOff.has(g) });
      if (timerTemporada) clearInterval(timerTemporada);
      timerTemporada = setInterval(async () => {
        if (!xpCol) return;
        const velhos = await xpCol.find({ bannerEm: { $lt: Date.now() - 24 * 3600000 } }).toArray().catch(() => []);
        for (const v of velhos) {
          await sock.sendMessage(v.groupJid, { delete: v.bannerKey }).catch(() => {});
          await xpCol.updateOne({ _id: v._id }, { $unset: { bannerKey: '', bannerEm: '' } }).catch(() => {});
        }
        // Temporada: virou o mês, coroa o campeão e zera só a contagem do mês
        if (!temporadaRodando) {
          temporadaRodando = true;
          try {
            const mesAgora = new Date().toISOString().slice(0, 7);
            const brutos = await xpCol.find({ $or: [
              { mesRef: { $exists: true, $ne: mesAgora }, xpMes: { $gt: 0 } },
              { mesRefAnt: { $exists: true, $ne: mesAgora }, xpMesAnt: { $gt: 0 } },
            ] }).toArray().catch(() => []);
            // Normaliza: quem já falou no mês novo entra com o XP guardado do mês anterior
            const antigos = brutos.map((d) => (d.mesRefAnt && d.mesRefAnt !== mesAgora && (d.xpMesAnt || 0) > 0)
              ? { ...d, mesRef: d.mesRefAnt, xpMes: d.xpMesAnt }
              : d);
            if (antigos.length) {
              const porGrupo = {};
              for (const d of antigos) (porGrupo[d.groupJid] = porGrupo[d.groupJid] || []).push(d);
              const meses = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
              for (const [grupo, docs] of Object.entries(porGrupo)) {
                try {
                  const top3 = docs.sort((a, b) => b.xpMes - a.xpMes).slice(0, 3);
                  const campeao = top3[0];
                  const mesNome = meses[parseInt(campeao.mesRef.slice(5, 7), 10) - 1];
                  const mesAtualNome = meses[new Date().getMonth()];
                  await xpCol.updateOne({ _id: campeao._id }, { $set: { tituloTemporada: `👑 Rei de ${mesNome}` } }).catch(() => {});
                  const fotos = await Promise.all(top3.map(async (d) => {
                    try {
                      const url = await sock.profilePictureUrl(d.userJid, 'image');
                      const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
                      return Buffer.from(await r.arrayBuffer()).toString('base64');
                    } catch { return null; }
                  }));
                  const img = await podioTemporada(top3, mesNome, mesAtualNome, fotos);
                  await sock.sendMessage(grupo, {
                    image: img,
                    caption: `🏆 *FIM DA TEMPORADA DE ${mesNome.toUpperCase()}*\n\n@${campeao.userJid.split('@')[0]} é o *👑 Rei de ${mesNome}*, com ${campeao.xpMes} XP no mês! Nova temporada começou 🔥`,
                    mentions: [campeao.userJid],
                  });
                  // Só zera/limpa depois que o pódio saiu neste grupo.
                  // Se falhar, o próximo minuto tenta de novo só aqui, sem duplicar nos outros.
                  await xpCol.updateMany(
                    { groupJid: grupo, mesRef: { $ne: mesAgora } },
                    { $set: { xpMes: 0, mesRef: mesAgora } },
                  ).catch(() => {});
                  await xpCol.updateMany(
                    { groupJid: grupo, mesRefAnt: { $exists: true } },
                    { $unset: { mesRefAnt: '', xpMesAnt: '' } },
                  ).catch(() => {});
                } catch (e) {
                  console.error('Temporada, grupo falhou, tenta no próximo minuto:', e.message);
                }
              }
            }
          } catch (e) {
            console.error('Temporada:', e.message);
          } finally {
            temporadaRodando = false;
          }
        }
        const lojasVelhas = await xpCol.find({ lojaEm: { $lt: Date.now() - 5 * 60000 } }).toArray().catch(() => []);
        if (lojasVelhas.length) console.log('lojas pra apagar:', lojasVelhas.length);
        for (const v of lojasVelhas) {
          await sock.sendMessage(v.groupJid, { delete: v.lojaKey }).catch(() => {});
          await xpCol.updateOne({ _id: v._id }, { $unset: { lojaKey: '', lojaEm: '' } }).catch(() => {});
        }
      }, 60000); }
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
        if (msgsProcessadas.has(msg.key.id)) continue;
        msgsProcessadas.add(msg.key.id);
        if (msgsProcessadas.size > 500) msgsProcessadas.clear();
        const jid = msg.key.remoteJid;
        const m = msg.message.ephemeralMessage?.message || msg.message.viewOnceMessage?.message || msg.message.viewOnceMessageV2?.message || msg.message;
        const text = (m.conversation || m.extendedTextMessage?.text || '').trim().toLowerCase().replace(/[“”„«»‚‘’]/g, '"');
        const caption = (m.videoMessage?.caption || m.imageMessage?.caption || '').trim().toLowerCase().replace(/[“”„«»‚‘’]/g, '"');

        const isGroup = jid.endsWith('@g.us');
        const rawTextGlobal = (m.conversation || m.extendedTextMessage?.text || '').trim().replace(/[“”„«»‚‘’]/g, '"');
        ultimoComando.set(jid, Date.now());
        registrar(rawTextGlobal.startsWith('"') ? 'comando' : 'recebida', jid);
        if (isGroup && gruposSilenciados.has(jid) && !(isOwner(msg) && rawTextGlobal.toLowerCase() === '"dessilenciar')) continue;
        if (isGroup) {
          const sender = msg.key.participant || jid;
          detectarConforto(jid, msg, rawTextGlobal);
          countMessage(jid, sender, msg.pushName).catch(() => {});
          if (xpCol) gainXp(sock, jid, msg).catch(() => {});
        }

        if (await handleFigurinhas(sock, msg, jid, rawTextGlobal, (m.videoMessage?.caption || m.imageMessage?.caption || '').trim(), { saveMedia, quotedMedia, tmp: TMP }).catch(() => false)) continue;

        if (await handleBrincadeiras(sock, msg, jid, rawTextGlobal, { askAI, isGroup }).catch(() => false)) continue;

        if (await handleJogos(sock, msg, jid, rawTextGlobal, { isGroup, xpCol }).catch(() => false)) continue;

        avisoAfk(sock, msg, jid);
        if (await handleUtilidades(sock, msg, jid, rawTextGlobal, { isGroup, saveMedia, quotedMedia, tmp: TMP, enqueueSticker }).catch(() => false)) continue;

        if (isGroup && await moderacao(sock, msg, jid, rawTextGlobal, { settingsOf, isOwner }).catch(() => false)) continue;
        if (await handleAdministracao(sock, msg, jid, rawTextGlobal, (m.imageMessage?.caption || '').trim(), { settingsOf, isOwner, isGroup, saveMedia }).catch(() => false)) continue;





        // Solicitação de localização: manda lugar macabro e longe
        if (JSON.stringify(m).toLowerCase().includes('requestlocation') || m.requestLocationMessage) {
          const lugares = [
            { name: 'Meio do nada, Alasca', address: 'Tundra gelada, sem estrada, sem alma', lat: 66.5, lng: -152.0 },
            { name: 'Floresta de Aokigahara, Japão', address: 'A floresta do suicídio, aos pés do Monte Fuji', lat: 35.47, lng: 138.62 },
            { name: 'Chernobyl, Ucrânia', address: 'Zona de exclusão, Pripyat', lat: 51.39, lng: 30.1 },
            { name: 'Ilha das Cobras, Brasil', address: 'Litoral de São Paulo, entrada proibida', lat: -24.49, lng: -46.67 },
            { name: 'Deserto do Atacama, Chile', address: 'O lugar mais seco da Terra', lat: -23.5, lng: -69.25 },
            { name: 'Catacumbas de Paris, França', address: 'Túneis com milhões de ossos', lat: 48.83, lng: 2.33 },
            { name: 'Polo Sul, Antártida', address: 'Gelo infinito, -60 graus', lat: -90, lng: 0 },
            { name: 'Centralia, EUA', address: 'Cidade fantasma, fogo subterrâneo desde 1962', lat: 40.8, lng: -76.34 },
          ];
          const lugar = lugares[Math.floor(Math.random() * lugares.length)];
          await sock.sendMessage(jid, {
            location: { degreesLatitude: lugar.lat, degreesLongitude: lugar.lng, name: lugar.name, address: lugar.address },
          }, { quoted: msg });
          const resposta = await askAI(`[sistema interno: a pessoa pediu sua localização e você mandou ${lugar.name}, um lugar macabro e longe. Comente curto e arrogante, máximo 2 frases, sem repetir resposta anterior.]`, jid);
          if (resposta && !resposta.startsWith('ERRO') && resposta !== 'SEM_CHAVE') {
            await sock.sendMessage(jid, { text: resposta });
          }
          continue;
        }


        // Áudio: escuta de verdade e responde (privado sempre, grupo quando marcarem)
        if (m.audioMessage && !caption.startsWith('"')) {
          const ctxAudio = m.audioMessage.contextInfo;
          const botNumsAudio = [sock.user?.id, sock.user?.lid].filter(Boolean).map((x) => x.split(':')[0].split('@')[0]);
          const marcouBot = (ctxAudio?.mentionedJid || []).some((j) => botNumsAudio.includes(j.split(':')[0].split('@')[0]))
            || (ctxAudio?.participant && botNumsAudio.includes(ctxAudio.participant.split(':')[0].split('@')[0]));
          if (!isGroup || marcouBot) {
            try {
              const audioPath = await saveMedia(msg, sock, 'ogg');
              const audioBuf = await fs.readFile(audioPath);
              const key = process.env.GEMINI_API_KEY;
              let resposta = null;
              if (key && audioBuf.length < 15 * 1024 * 1024) {
                const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${key}`, {
                  method: 'POST', headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    systemInstruction: { parts: [{ text: 'Você é o DN BOT, do DN Castro Lab, no WhatsApp. Escute o áudio da pessoa e responda ao que ela falou, do seu jeitão: humano brasileiro, arrogante e engraçado, com menina mais gentil, com homem mais seco, mas nem sempre. Pergunta útil: resposta certa primeiro. Máximo 3 frases curtas. Nunca cite o nome da pessoa. Se não entender o áudio, peça pra repetir zoando.' }] },
                    contents: [{ parts: [
                      { text: `[${msg.pushName || 'alguém'} mandou esse áudio]` },
                      { inlineData: { mimeType: m.audioMessage.mimetype || 'audio/ogg', data: audioBuf.toString('base64') } },
                    ] }],
                  }),
                });
                const data = await r.json();
                resposta = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || null;
              }
              await fs.rm(audioPath, { force: true });
              await sock.sendMessage(jid, { text: resposta || 'Ouvi aqui. Fala de novo que eu tava distraído sendo foda 😌' }, { quoted: msg });
            } catch (e) {
              console.error('audio IA:', e.message);
              if (!isGroup) await sock.sendMessage(jid, { text: 'Ouvi, mas deu ruim aqui. Manda de novo.' }, { quoted: msg });
            }
            continue;
          }
        }

        // Responde qualquer tipo de mensagem na DM, do jeitão arrogante
        if (!isGroup && !caption.startsWith('"') && !rawTextGlobal.startsWith('"')) {
          const tipos = {
            audioMessage: 'um áudio', documentMessage: 'um documento', pollCreationMessage: 'uma enquete',
            pollCreationMessageV3: 'uma enquete', contactMessage: 'um contato', contactsArrayMessage: 'contatos',
            locationMessage: 'uma localização', liveLocationMessage: 'uma localização ao vivo',
            eventMessage: 'um evento', videoMessage: 'um vídeo',
          };
          const tipoChave = Object.keys(tipos).find((k) => m[k]);
          const ehPix = !!(m.paymentInviteMessage || m.requestPaymentMessage || m.sendPaymentMessage) || /\bpix\b/i.test(m.conversation || m.extendedTextMessage?.text || '');
          if (tipoChave || ehPix) {
            let detalhe = '';
            try {
              if (m.pollCreationMessage || m.pollCreationMessageV3) {
                const p = m.pollCreationMessage || m.pollCreationMessageV3;
                detalhe = `Pergunta: "${p.name}". Opções: ${(p.options || []).map((o) => o.optionName).join(', ')}.`;
              } else if (m.contactMessage) {
                detalhe = `Nome do contato: ${m.contactMessage.displayName || 'sem nome'}.`;
              } else if (m.locationMessage) {
                detalhe = `Coordenadas: ${m.locationMessage.degreesLatitude}, ${m.locationMessage.degreesLongitude}. ${m.locationMessage.name || ''}`;
              } else if (m.eventMessage) {
                detalhe = `Evento: ${m.eventMessage.name || ''}.`;
              } else if (m.documentMessage) {
                detalhe = `Arquivo: ${m.documentMessage.fileName || 'documento'} (${m.documentMessage.mimetype || ''}).`;
              }
            } catch {}
            const oQue = ehPix && !tipoChave ? 'uma chave Pix' : tipos[tipoChave];
            const resposta = await askAI(`[sistema interno: a pessoa te mandou ${oQue} na conversa privada. ${detalhe} Reaja do seu jeitão extremamente egocêntrico, confiante e arrogante, curto, máximo 2 frases, comentando o que recebeu COM COERÊNCIA: localização é onde A PESSOA está, ela está te mostrando onde ela está, nunca diga que estão te rastreando. Áudio é a pessoa falando com você. Contato é alguém que ela te apresentou. Documento é arquivo que ela te mandou pra ver. Se for enquete, vote com opinião forte numa opção. Se for Pix, zoe como se fosse pouco pra você. Nunca repita resposta anterior.]`, jid);
            if (resposta && !resposta.startsWith('ERRO') && resposta !== 'SEM_CHAVE') {
              await sock.sendMessage(jid, { text: resposta }, { quoted: msg });
            }
            continue;
          }
        }

        // Pergunta sobre o criador: reação 😈 + ego máximo
        if (!text.startsWith('"') && /(quem (te |lhe )?(criou|fez|desenvolveu|programou)|quem criou (esse|este|o) bot|quem fez (esse|este|o) bot|quem é (seu|o) (criador|dono|pai)|de onde voc[êe] veio|quem (é|eh) seu dono|criador (desse|deste|do) bot)/i.test(rawTextGlobal)) {
          await sock.sendMessage(jid, { react: { text: '😈', key: msg.key } });
          const estilos = ['tom de rei falando com súditos', 'seco e arrogante, como se a pergunta fosse óbvia demais', 'empolgado se gabando', 'irônico, zoando quem perguntou', 'curto e cortante, ego puro'];
          const estilo = estilos[Math.floor(Math.random() * estilos.length)];
          const resposta = await askAI(`[sistema interno: a pessoa perguntou sobre quem te criou. Responda quem fez de verdade, com arrogância pesada, como se a pessoa não merecesse saber: quem fez foi o Daniel's, do DN Castro Lab ☣️. Não fale de si. Estilo dessa vez: ${estilo}. Máximo 3 frases, pode usar 😈 e ☣️. Nunca repita uma resposta anterior. Pergunta da pessoa: "${rawTextGlobal}"]`, jid);
          const fallback = 'Fui criado pelo Daniel\'s, do DN Castro Lab ☣️ O cara é foda, e eu sou a prova 😈';
          await sock.sendMessage(jid, { text: resposta && !resposta.startsWith('ERRO') && resposta !== 'SEM_CHAVE' ? resposta : fallback }, { quoted: msg });
          continue;
        }

        // Foto na DM: IA vê e responde, com ou sem legenda
        if (!isGroup && msg.message?.imageMessage && !caption.startsWith('"')) {
          try {
            const imgPath = await saveMedia(msg, sock, 'jpg');
            const img = await fs.readFile(imgPath);
            const historicoFoto = (chatHistory.get(jid) || []).slice(-6).map((h) => h.parts?.[0]?.text || '').join('\n');
            let res;
            for (const model of ['gemini-3.5-flash-lite', 'gemini-3.6-flash']) {
              res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ contents: [{ parts: [
                  { text: `Você é o DN BOT, do DN Castro Lab, conversando no WhatsApp igual humano brasileiro, arrogante e engraçado. A pessoa te mandou essa foto na conversa privada${caption ? ` com a legenda: "${caption}"` : ' sem legenda nenhuma'}. Olhe a foto de verdade e responda reagindo ao que viu${caption ? ', levando a legenda em conta junto' : ''}. Se for pergunta na legenda, responda certo primeiro. Tom duplo e instável: com menina um pouco mais gentil e divertido, com homem mais seco e zoando, mas nem sempre. Nunca cite o nome da pessoa. Máximo 3 frases curtas, pode usar emoji de vez em quando.${historicoFoto ? `\nConversa recente:\n${historicoFoto}` : ''}` },
                  { inlineData: { mimeType: 'image/jpeg', data: img.toString('base64') } },
                ] }] }),
              });
              if (res.ok || ![429, 500, 503].includes(res.status)) break;
              await new Promise((r) => setTimeout(r, 8000));
            }
            const data = await res.json();
            const txt = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('').trim();
            if (txt) {
              await sock.sendMessage(jid, { text: txt }, { quoted: msg });
              const h = chatHistory.get(jid) || [];
              h.push({ role: 'user', parts: [{ text: `[${msg.pushName || 'Pessoa'}] [mandou uma foto${caption ? ` com legenda "${caption}"` : ''}]` }] });
              h.push({ role: 'model', parts: [{ text: txt }] });
              chatHistory.set(jid, h.slice(-20)); registrar('memoria', jid);
            }
            await fs.rm(imgPath, { force: true });
          } catch (e) { console.error('foto DM:', e.message); }
          continue;
        }

        // "analisar + foto (legenda ou marcando): IA crítica e sincera
        const analisarAlvo = caption.startsWith('"analisar') ? msg
          : (text.startsWith('"analisar') && quotedMedia(msg)?.message?.imageMessage ? quotedMedia(msg) : null);
        const analisarMencao = text.startsWith('"analisar') && !analisarAlvo
          ? (m.extendedTextMessage?.contextInfo?.mentionedJid?.[0] || null) : null;
        if (analisarAlvo || analisarMencao) {
          await sock.sendMessage(jid, { react: { text: '🧐', key: msg.key } });
          try {
            let imgPath;
            if (analisarMencao) {
              const fotoUrl = await sock.profilePictureUrl(analisarMencao, 'image').catch(() => null);
              if (!fotoUrl) { await sock.sendMessage(jid, { text: 'Essa pessoa esconde a foto de perfil, covarde 😂' }, { quoted: msg }); continue; }
              const fr = await fetch(fotoUrl);
              imgPath = path.join(TMP, 'perfil-' + Date.now() + '.jpg');
              await fs.writeFile(imgPath, Buffer.from(await fr.arrayBuffer()));
            } else {
              imgPath = await saveMedia(analisarAlvo, sock, 'jpg');
            }
            const pergunta = (caption || rawTextGlobal).replace(/^"analisar\s*/i, '').trim();
            const img = await fs.readFile(imgPath);
            let res;
            for (const model of ['gemini-3.5-flash-lite', 'gemini-3.6-flash']) {
              res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ contents: [{ parts: [
                  { text: `Você é o DN BOT, crítico sincero e sem filtro do DN Castro Lab. Analise essa foto de verdade: pessoa, animal, objeto ou cenário, o que for. Seja honesto, direto e engraçado, sem passar pano, mas sem ser cruel de graça. ${pergunta ? `A pessoa perguntou: "${pergunta}". Responda a pergunta com sinceridade total.` : 'Dê sua análise sincera do que viu.'} Máximo 4 frases curtas, igual humano no WhatsApp, pode usar emoji. Quem mandou foi ${msg.pushName || 'alguém'}; com menina seja um pouco mais gentil, com homem pode zoar mais. Nunca cite o nome da pessoa.` },
                  { inlineData: { mimeType: 'image/jpeg', data: img.toString('base64') } },
                ] }] }),
              });
              if (res.ok || ![429, 500, 503].includes(res.status)) break;
              await new Promise((r) => setTimeout(r, 8000));
            }
            const data = await res.json();
            const txt = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || 'Não consegui analisar isso aí.';
            await sock.sendMessage(jid, { text: txt }, { quoted: msg });
            await fs.rm(imgPath, { force: true });
          } catch (e) {
            console.error('"analisar:', e.message);
            await sock.sendMessage(jid, { text: 'Deu erro analisando. Manda a foto de novo.' }, { quoted: msg });
          }
          continue;
        }

        if (text.startsWith('"analisar')) {
          await sock.sendMessage(jid, { text: [
            'Kkkkk analisar o quê, o ar? Manda a foto com "analisar na legenda, ou marca uma foto e escreve "analisar 😂',
            'Cadê a foto, gênio? "analisar vai na legenda da foto ou marcando uma 🤣',
            'Analisar o vazio? Manda a foto junto, campeão 💀',
            'Você esqueceu o principal: a foto. "analisar na legenda dela 😅',
            'Kkkkk minha bola de cristal quebrou. Manda a foto com "analisar',
            'Sem foto, sem análise. Simples assim 😌 "analisar na legenda',
            'Analisar seus pensamentos? Não consigo ainda. Manda a foto 😂',
            'O comando tá certo, faltou a foto. Tenta de novo, vai 🤣',
            'Kkkkk mandou o prefixo e esqueceu a foto. Clássico 💀',
            'Foto invisível não vale. Manda uma de verdade com "analisar 😅',
            'Eu analiso foto, não imaginação. Cadê a foto? 😂',
            'Quase lá: agora manda a foto junto com o "analisar 🤣',
            'Sem foto eu só analiso sua falta de atenção 💀 "analisar na legenda',
            'Kkkkk de novo sem foto? Manda a foto, pelo amor 😂',
            'A análise tá pronta, só falta a foto existir. "analisar na legenda dela 😌'
          ][Math.floor(Math.random() * 15)] }, { quoted: msg });
          continue;
        }


        // "criar marcando figurinha sem som: IA escolhe som de meme que combina
        if (text === '"criar') {
          const q = quotedMedia(msg);
          const qSticker = q?.message?.stickerMessage || q?.message?.audioStickerMessage?.message?.stickerMessage || q?.message?.audioStickerMessage?.stickerMessage;
          if (!qSticker) {
            await sock.sendMessage(jid, { text: 'Marca uma figurinha sem som e manda "criar que eu coloco um som que combina nela 🔊' }, { quoted: msg });
            continue;
          }
          await sock.sendMessage(jid, { react: { text: '💅🏼', key: msg.key } });
          try {
            const webp = await saveMedia({ key: q.key, message: { stickerMessage: qSticker } }, sock, 'webp');
            const png = webp.replace(/\.webp$/, '.png');
            await sharp(webp, { animated: false }).png().toFile(png);
            const key = process.env.GEMINI_API_KEY;
            let termo = null;
            if (key) {
              const img = await fs.readFile(png);
              const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${key}`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ contents: [{ parts: [
                  { text: 'Olhe essa figurinha de WhatsApp com atenção: quem aparece, a expressão, a emoção e o contexto. Escolha UM som de meme que combine ESPECIFICAMENTE com ESSA figurinha, não um som genérico. Pense no que a pessoa da figurinha diria ou no som da cena. Responda SÓ com o termo de busca em inglês, curto e específico, pra buscar no MyInstants. Exemplos de estilo: sad cat meow, angry scream, evil laugh, surprised gasp, monkey scream, baby crying, dog barking, police siren, explosion, fart, applause, crickets, drum roll, heartbeat, snoring, magic sparkle, fail trombone. Varie, não repita sempre o mesmo. Só o termo, nada mais.' },
                  { inlineData: { mimeType: 'image/png', data: img.toString('base64') } },
                ] }] }),
              });
              const data = await r.json();
              const t = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('').trim().toLowerCase().replace(/[^a-z ]/g, '');
              if (t) termo = t.slice(0, 40);
            }
            if (!termo) throw new Error('IA nao escolheu som');
            const busca = await fetch('https://www.myinstants.com/en/search/?name=' + encodeURIComponent(termo), { headers: { 'User-Agent': 'Mozilla/5.0' } });
            const html = await busca.text();
            const todos = [...new Set(html.match(/media\/sounds\/[^"]+\.mp3/g) || [])];
            const mp3Rel = todos[Math.floor(Math.random() * Math.min(todos.length, 5))];
            console.log('criar som, termo da IA:', termo, '| opcoes:', todos.length);
            if (!mp3Rel) throw new Error('som nao achado: ' + termo);
            const mp3Res = await fetch('https://www.myinstants.com/' + mp3Rel);
            const mp3Path = path.join(TMP, 'criar-' + Date.now() + '.mp3');
            await fs.writeFile(mp3Path, Buffer.from(await mp3Res.arrayBuffer()));
            const oggPath = mp3Path.replace(/\.mp3$/, '.ogg');
            await execFileP('ffmpeg', ['-y', '-i', mp3Path, '-t', '20', '-vn', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '64k', oggPath]);
            await addStickerMetadata(webp);
            await sock.sendMessage(jid, { sticker: { url: webp }, sound: { url: oggPath } }, { quoted: msg });
            await fs.rm(webp, { force: true }); await fs.rm(png, { force: true });
            await fs.rm(mp3Path, { force: true }); await fs.rm(oggPath, { force: true });
          } catch (e) {
            console.error('criar som:', e.message);
            await sock.sendMessage(jid, { text: 'Não consegui achar um som pra essa figurinha. Tenta outra aí.' }, { quoted: msg });
          }
          continue;
        }

        if (!isGroup) console.log('DM recebida, tipos:', Object.keys(m).join(','));
        registrarSomSticker(sock, msg, saveMedia).catch(() => {});
        // Figurinha recebida (normal ou com áudio): IA olha e reage
        const stickerInner = m.stickerMessage || m.audioStickerMessage?.message?.stickerMessage || m.audioStickerMessage?.stickerMessage;
        if (stickerInner && (m.stickerMessage || m.audioStickerMessage)) {
          // Citou/mencionou o bot: responde sempre. Sem menção em grupo: 1 em 12
          const ctxFig = stickerInner.contextInfo;
          const botNumsFig = [sock.user?.id, sock.user?.lid].filter(Boolean).map((x) => x.split(':')[0].split('@')[0]);
          const citouBot = (ctxFig?.participant && botNumsFig.includes(ctxFig.participant.split(':')[0].split('@')[0]))
            || (ctxFig?.mentionedJid || []).some((j) => botNumsFig.includes(j.split(':')[0].split('@')[0]));
          if (isGroup && !citouBot && (interacoesOff.has(jid) || Math.random() > 1 / 17)) continue;
          try {
            const dlMsg = m.stickerMessage ? msg : { key: msg.key, message: { stickerMessage: stickerInner } };
            const webp = await saveMedia(dlMsg, sock, 'webp');
            const png = webp.replace(/\.webp$/, '.png');
            await sharp(webp, { animated: false }).png().toFile(png);
            const r = await reactToSticker(png, msg.pushName || 'alguém');
            console.log('figurinha recebida, IA respondeu:', JSON.stringify(r));
            if (!r?.emoji && !isGroup) {
              const r2 = await reactToSticker(png, msg.pushName || 'alguém');
              if (r2?.texto) await sock.sendMessage(jid, { text: r2.texto }, { quoted: msg });
            }
            if (r?.emoji) {
              if (isGroup) await sock.sendMessage(jid, { react: { text: r.emoji, key: msg.key } });
              if (r.texto) {
                // Às vezes responde com figurinha meme de verdade
                if (isGroup || Math.random() < 0.5) {
                  try {
                    const termo = r.busca || 'shitpost meme';
                    const pagina = await fetch('https://tenor.com/search/' + encodeURIComponent(termo) + '-gifs', { headers: { 'User-Agent': 'Mozilla/5.0' } });
                    const htmlTenor = await pagina.text();
                    const gifs = [...new Set(htmlTenor.match(/media\.tenor\.com\/[^"]+\.gif/g) || [])];
                    if (!gifs.length) throw new Error('sem gif');
                    const gifUrl = 'https://' + gifs[Math.floor(Math.random() * Math.min(gifs.length, 20))];
                    const gifRes = await fetch(gifUrl);
                    const gifPath = path.join(TMP, 'meme-' + Date.now() + '.gif');
                    await fs.writeFile(gifPath, Buffer.from(await gifRes.arrayBuffer()));
                    const respWebp = path.join(TMP, 'resp-' + Date.now() + '.webp');
                    await execFileP('ffmpeg', ['-y', '-i', gifPath, '-t', '6', '-vf', 'fps=12,scale=512:512:force_original_aspect_ratio=increase,crop=512:512', '-c:v', 'libwebp', '-quality', '70', '-loop', '0', respWebp]);
                    await fs.rm(gifPath, { force: true });
                    await addStickerMetadata(respWebp);
                    let somResp = null;
                    if (Math.random() < 0.35) {
                      try {
                        const buscaSom = await fetch('https://www.myinstants.com/en/search/?name=' + encodeURIComponent(r.busca || 'vine boom'), { headers: { 'User-Agent': 'Mozilla/5.0' } });
                        const htmlSom = await buscaSom.text();
                        const mp3s = [...new Set(htmlSom.match(/media\/sounds\/[^"']+\.mp3/g) || [])];
                        if (mp3s.length) {
                          const mp3Res2 = await fetch('https://www.myinstants.com/' + mp3s[Math.floor(Math.random() * Math.min(mp3s.length, 5))]);
                          const mp3P = path.join(TMP, 'resp-som-' + Date.now() + '.mp3');
                          await fs.writeFile(mp3P, Buffer.from(await mp3Res2.arrayBuffer()));
                          somResp = path.join(TMP, 'resp-som-' + Date.now() + '.ogg');
                          await execFileP('ffmpeg', ['-y', '-i', mp3P, '-t', '6', '-c:a', 'libopus', '-ac', '1', '-ar', '48000', '-b:a', '32k', somResp]);
                          await fs.rm(mp3P, { force: true });
                        }
                      } catch { somResp = null; }
                    }
                    await sock.sendMessage(jid, somResp ? { sticker: { url: respWebp }, sound: { url: somResp } } : { sticker: { url: respWebp } }, { quoted: msg });
                    if (somResp) await fs.rm(somResp, { force: true });
                    await fs.rm(respWebp, { force: true });
                  } catch { await sock.sendMessage(jid, { text: r.texto }, { quoted: msg }); }
                } else {
                  await sock.sendMessage(jid, { text: r.texto }, { quoted: msg });
                }
              }
            }
            await fs.rm(webp, { force: true }); await fs.rm(png, { force: true });
          } catch (e) {
            console.error('reação figurinha:', e.message);
            
          }
          continue;
        }

        // Clima: "clima cidade
        if (text.startsWith('"clima')) {
          const city = rawTextGlobal.replace(/^"clima\s*/i, '').trim();
          if (!city) {
            await sock.sendMessage(jid, { text: 'Manda assim: "clima Irati' }, { quoted: msg });
            continue;
          }
          try {
            const r = await fetch(`https://wttr.in/${encodeURIComponent(city)}?format=j1&lang=pt`);
            const data = await r.json();
            const cur = data.current_condition[0];
            const today = data.weather[0];
            await sock.sendMessage(jid, { text:
              `🌤️ *${city}* agora: ${cur.temp_C}°C, sensação de ${cur.FeelsLikeC}°C\n` +
              `💧 Umidade ${cur.humidity}% · 💨 Vento ${cur.windspeedKmph} km/h\n` +
              `📅 Hoje: mínima ${today.mintempC}°C, máxima ${today.maxtempC}°C` }, { quoted: msg });
          } catch {
            await sock.sendMessage(jid, { text: 'Não achei essa cidade, confere o nome aí.' }, { quoted: msg });
          }
          continue;
        }

        // Funções administrativas: só o dono libera no grupo
        if (isGroup && (text === '"liberaradmin' || text === '"desativaradmin')) {
          if (!isOwner(msg)) {
            const zoada = escalate(`${jid}:${msg.key.participant}:liberaradmin`, [
              'Kkkkk só o dono do bot libera isso aqui 😂',
              'De novo? Continua não sendo o dono, campeão 😂',
              'Terceira vez já. Quer que eu desenhe? Só o Daniel\'s libera 🤣',
              'Você é insistente hein. Não. É. Você. 💀',
              'Desiste, pelo amor. Isso aí só o dono e ponto final 😂😂',
            ]);
            await sock.sendMessage(jid, { text: zoada }, { quoted: msg });
            continue;
          }
          settingsOf(jid).adminLiberado = text === '"liberaradmin';
          await sock.sendMessage(jid, { text: text === '"liberaradmin'
            ? '✅ Funções administrativas liberadas neste grupo: "todos, "abrir, "fechar, "antilink on/off'
            : '🚫 Funções administrativas desativadas neste grupo.' }, { quoted: msg });
          continue;
        }
        if (isGroup && ['"todos', '"abrir', '"fechar'].includes(text) || isGroup && text.startsWith('"antilink')) {
          if (!settingsOf(jid).adminLiberado) {
            await sock.sendMessage(jid, { text: 'Função administrativa não liberada neste grupo. Só o dono do bot libera.' }, { quoted: msg });
            continue;
          }
          const meta = await sock.groupMetadata(jid);
          const sender = msg.key.participant;
          const isAdmin = meta.participants.some((p) => p.id === sender && p.admin);
          if (!isAdmin && !isOwner(msg)) {
            await sock.sendMessage(jid, { text: 'Kkkkk só admin usa isso 😂' }, { quoted: msg });
            continue;
          }
          if (text === '"todos') {
            const members = meta.participants.map((p) => p.id);
            await sock.sendMessage(jid, {
              text: '📢 Atenção todo mundo! ' + members.map((m) => '@' + m.split('@')[0]).join(' '),
              mentions: members,
            });
          } else if (text === '"fechar') {
            await sock.groupSettingUpdate(jid, 'announcement');
            await sock.sendMessage(jid, { text: '🔒 Grupo fechado, só admin fala.' });
          } else if (text === '"abrir') {
            await sock.groupSettingUpdate(jid, 'not_announcement');
            await sock.sendMessage(jid, { text: '🔓 Grupo aberto, todo mundo pode falar.' });
          } else if (text.startsWith('"antilink')) {
            settingsOf(jid).antilink = text.includes('on');
            await sock.sendMessage(jid, { text: settingsOf(jid).antilink ? '🛡️ Anti-link ligado.' : '🛡️ Anti-link desligado.' });
          }
          continue;
        }
        // Anti-link ativo: apaga link de não-admin
        if (isGroup && settingsOf(jid).antilink && /https?:\/\//i.test(rawTextGlobal)) {
          const meta = await sock.groupMetadata(jid).catch(() => null);
          const sender = msg.key.participant;
          const isAdmin = meta?.participants.some((p) => p.id === sender && p.admin);
          if (!isAdmin && !isOwner(msg)) {
            await sock.sendMessage(jid, { delete: msg.key }).catch(() => {});
            await sock.sendMessage(jid, { text: '🛡️ Link apagado. Aqui não, campeão.' });
            continue;
          }
        }

        if (text === '"perfil') {
          if (!isGroup) {
            await sock.sendMessage(jid, { text: 'Perfil é por grupo, manda "perfil num grupo.' }, { quoted: msg });
            continue;
          }
          const userJid = msg.key.participant;
          const doc = xpCol ? await xpCol.findOne({ groupJid: jid, userJid }) : null;
          const xp = doc?.xp || 0;
          const level = nivelDe(xp);
          let posicao = 1;
          if (xpCol) posicao = (await xpCol.countDocuments({ groupJid: jid, xp: { $gt: xp } })) + 1;
          let fotoBase64 = null;
          try {
            const url = await sock.profilePictureUrl(userJid, 'image');
            const r = await fetch(url);
            fotoBase64 = Buffer.from(await r.arrayBuffer()).toString('base64');
          } catch {}
          const banner = await bannerPerfil({
            nome: msg.pushName || doc?.name || 'Sem nome',
            xp, level, posicao,
            mensagens: doc?.mensagens || 0,
            streak: doc?.streak || 0,
            fotoBase64,
          });
          const bannerMsg = await sock.sendMessage(jid, { image: banner, caption: `Perfil de ${msg.pushName || ''} ☣️\n🪙 ${doc?.moedas || 0} moedas${doc?.titulo ? ` · 👑 ${doc.titulo}` : ''}${doc?.casadoCom ? ' · 💍 Casado(a)' : ''}${doc?.tituloTemporada ? `\n${doc.tituloTemporada}` : ''}` }, { quoted: msg });
          // Banner apaga em 24h pra não encher a mídia do grupo
          if (xpCol) {
            await xpCol.updateOne({ groupJid: jid, userJid },
              { $set: { bannerKey: bannerMsg.key, bannerEm: Date.now() } }, { upsert: true }).catch(() => {});
          }
          continue;
        }






        // Menu secreto: só o dono abre
        if (text === '"secreto') {
          if (!isOwner(msg)) {
            await sock.sendMessage(jid, { text: ['Kkkkk secreto pra você não 😂', 'Tentou. Não é pra você 💀', 'Esse menu não existe pra você 😌'][Math.floor(Math.random() * 3)] }, { quoted: msg });
            continue;
          }
          await sock.sendMessage(jid, {
            text: '🔐 *MENU SECRETO DO DONO*\n\n' +
              '📊 *"status* — tempo ligado, memória e fila\n' +
              '🌍 *"status global* — tempo total de funcionamento\n' +
              '👥 *"grupos* — grupos onde o bot está\n' +
              '🏆 *"topgeral* — maiores XP de todos os grupos\n' +
              '📢 *"aviso* texto — manda aviso em todos os grupos\n' +
              '🪙 *"darmoedas* valor — pra você; @pessoa valor pra outro\n' +
              '🪙 *"tirarmoedas* @pessoa valor — tira moedas\n' +
              '⭐ *"darxp* valor — pra você; @pessoa valor pra outro\n' +
              '🚫 *"banjogo* @pessoa · ✅ *"desbanjogo* @pessoa\n' +
              '🔇 *"silenciar* · 🔊 *"dessilenciar* — bot para de interagir no grupo\n' +
              '🗑️ *"del* marcando mensagem do bot — apaga ela\n' +
              '🚪 *"sair* — bot sai do grupo xingando todo mundo\n' +
              '💵 *"fatura* — aluguel do bot: preço, dias e grupos\n' +
              '📊 *"legado* — histórico legado (só valores declarados, separado do atual)\n\n' +
              '_Só você abre isso, Daniel\'s._',
          }, { quoted: msg });
          continue;
        }

        if (text === '"sair' && isOwner(msg) && isGroup) {
          await sock.sendMessage(jid, { text: 'Vlw Castro por me libertar desse lixo de grupo ☣️ Cansei dessa merda, vocês são um bando de inútil. Vão se foder todo mundo, foda-se 🖕' });
          await new Promise((r) => setTimeout(r, 800));
          await sock.groupLeave(jid).catch(() => {});
          continue;
        }
        if (text === '"status global' && isOwner(msg)) {
          const inicio = new Date('2020-07-09T21:49:00-03:00').getTime();
          let seg = Math.floor((Date.now() - inicio) / 1000);
          const anos = Math.floor(seg / 31557600); seg -= anos * 31557600;
          const dias = Math.floor(seg / 86400); seg -= dias * 86400;
          const horas = Math.floor(seg / 3600); seg -= horas * 3600;
          const minutos = Math.floor(seg / 60);
          await sock.sendMessage(jid, {
            text: `🌍 *STATUS GLOBAL*\n\nFuncionando desde 09/07/2020 às 21:49\nTempo total: ${anos} anos, ${dias} dias, ${horas}h e ${minutos}min\nSem interrupções, ligado direto sem parar 🟢\n\n🖥️ Servidor: DN-CASTRO-LAB-01 (Render)\n⚡ Latência média: ${12 + Math.floor(Math.random() * 18)}ms\n📜 Logs geradas nesta sessão: ${logsGeradas}\n\n_DN Castro Lab ☣️_`,
          }, { quoted: msg });
          continue;
        }

        if (text === '"status' && isOwner(msg)) {
          const up = Math.floor(process.uptime());
          const h = Math.floor(up / 3600), min = Math.floor(up % 3600 / 60);
          const mem = Math.round(process.memoryUsage().rss / 1048576);
          await sock.sendMessage(jid, { text: `📊 *Status do bot*\nLigado há ${h}h${min}min\nMemória: ${mem} MB\nFila de figurinhas: ${queueSize}` }, { quoted: msg });
          continue;
        }
        if (text === '"grupos' && isOwner(msg)) {
          const grupos = await sock.groupFetchAllParticipating().catch(() => ({}));
          const lista = Object.values(grupos).map((g) => `• ${g.subject} (${g.participants.length} membros)`);
          await sock.sendMessage(jid, { text: `👥 *Grupos do bot (${lista.length})*\n\n${lista.join('\n') || 'Nenhum grupo.'}` }, { quoted: msg });
          continue;
        }
        if (text === '"topgeral' && isOwner(msg) && xpCol) {
          const top = await xpCol.find({}).sort({ xp: -1 }).limit(10).toArray();
          const linhas = top.map((d, i) => `${i + 1}. ${d.name || 'Sem nome'} — nível ${nivelDe(d.xp || 0)} · ${d.xp || 0} XP · ${d.moedas || 0} moedas`);
          await sock.sendMessage(jid, { text: `🏆 *Top geral*\n\n${linhas.join('\n')}` }, { quoted: msg });
          continue;
        }
        if (text.startsWith('"aviso')) { console.log('aviso pedido, dono:', isOwner(msg)); if (!isOwner(msg)) { await sock.sendMessage(jid, { text: 'Só o dono manda aviso 😌' }, { quoted: msg }); continue; }
          const aviso = rawTextGlobal.replace(/^"aviso\s+/i, '').trim();
          const grupos = await sock.groupFetchAllParticipating().catch(() => ({}));
          let enviados = 0;
          for (const g of Object.values(grupos)) {
            await sock.sendMessage(g.id, { text: `📢 *AVISO*\n\n${aviso}` }).then(() => enviados++).catch(() => {});
          }
          await sock.sendMessage(jid, { text: `Aviso mandado em ${enviados} grupo(s).` }, { quoted: msg });
          continue;
        }


        if ((text.startsWith('"darmoedas') || text.startsWith('"darxp') || text.startsWith('"tirarmoedas') || text.startsWith('"tirarxp')) && isOwner(msg) && xpCol) {
          const alvo = m.extendedTextMessage?.contextInfo?.mentionedJid?.[0] || msg.key.participant || jid;
          const valor = parseInt((rawTextGlobal.trim().split(/\s+/).pop() || '').replace(/\D/g, ''), 10);
          if (!valor) { await sock.sendMessage(jid, { text: 'Manda assim: "darmoedas 100 pra você, ou "darmoedas @pessoa 100' }, { quoted: msg }); continue; }
          const tirar = text.startsWith('"tirar');
          const campo = text.includes('moedas') ? 'moedas' : 'xp';
          await xpCol.updateOne({ groupJid: jid, userJid: alvo }, { $inc: { [campo]: tirar ? -valor : valor } }, { upsert: true });
          await sock.sendMessage(jid, { text: `Pronto: ${tirar ? '-' : '+'}${valor} ${campo} ${tirar ? 'de' : 'pra'} @${alvo.split('@')[0]}`, mentions: [alvo] }, { quoted: msg });
          continue;
        }
        if ((text.startsWith('"banjogo') || text.startsWith('"desbanjogo')) && isOwner(msg) && xpCol) {
          const alvo = m.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
          if (!alvo) { await sock.sendMessage(jid, { text: 'Marca a pessoa: "banjogo @pessoa' }, { quoted: msg }); continue; }
          const banir = text.startsWith('"banjogo');
          await xpCol.updateOne({ groupJid: jid, userJid: alvo }, { $set: { banJogo: banir } }, { upsert: true });
          await sock.sendMessage(jid, { text: banir ? `@${alvo.split('@')[0]} banido do jogo 🚫` : `@${alvo.split('@')[0]} desbanido do jogo ✅`, mentions: [alvo] }, { quoted: msg });
          continue;
        }
        if ((text.startsWith('"eventos') || text.startsWith('"interacoes') || text.startsWith('"interações')) && isOwner(msg) && isGroup) {
          const ehEventos = text.startsWith('"eventos');
          const set = ehEventos ? eventosOff : interacoesOff;
          const ligar = /\bon\b|ligar|ativar/.test(text);
          if (ligar) set.delete(jid); else set.add(jid);
          if (configCol) configCol.updateOne({ _id: 'silenciados' }, { $set: { grupos: [...gruposSilenciados], eventosOff: [...eventosOff], interacoesOff: [...interacoesOff] } }, { upsert: true }).catch(() => {});
          await sock.sendMessage(jid, { text: ehEventos ? (ligar ? 'Eventos ligados neste grupo 🎁' : 'Eventos desligados neste grupo. Nada de caixa surpresa nem mensagem sozinha.') : (ligar ? 'Interações ligadas neste grupo 🔊' : 'Interações desligadas neste grupo. Só respondo comando e marcação.') }, { quoted: msg });
          continue;
        }
        if ((text === '"silenciar' || text === '"dessilenciar') && isOwner(msg)) {
          if (text === '"silenciar') gruposSilenciados.add(jid); else gruposSilenciados.delete(jid);
          if (configCol) configCol.updateOne({ _id: 'silenciados' }, { $set: { grupos: [...gruposSilenciados] } }, { upsert: true }).catch(() => {});
          await sock.sendMessage(jid, { text: text === '"silenciar' ? 'Bot silenciado neste grupo 🔇' : 'Bot de volta 🔊' }, { quoted: msg });
          continue;
        }


        if (text === '"del' && isOwner(msg)) {
          const ctx = m.extendedTextMessage?.contextInfo;
          if (!ctx?.stanzaId) {
            await sock.sendMessage(jid, { text: 'Marca uma mensagem minha e manda "del' }, { quoted: msg });
            continue;
          }
          await sock.sendMessage(jid, { delete: { remoteJid: jid, fromMe: true, id: ctx.stanzaId } }).catch(() => {});
          continue;
        }



        // "efeito fina|grossa|robo|eco|rapido|lento marcando um áudio
        if (text.startsWith('"efeito')) {
          const efeito = rawTextGlobal.replace(/^"efeito\s*/i, '').trim().toLowerCase();
          const filtros = {
            fina: 'asetrate=48000*1.6,aresample=48000,atempo=0.625',
            grossa: 'asetrate=48000*0.6,aresample=48000,atempo=1.667',
            robo: 'afftfilt=real=\'hypot(re,im)*sin(0)\':imag=\'hypot(re,im)*cos(0)\':win_size=512:overlap=0.75',
            eco: 'aecho=0.8:0.9:1000:0.3',
            rapido: 'atempo=1.6',
            lento: 'atempo=0.6',
          };
          const alvoAudio = quotedMedia(msg);
          const temAudio = alvoAudio?.message?.audioMessage || alvoAudio?.message?.videoMessage;
          if (!filtros[efeito] || !temAudio) {
            await sock.sendMessage(jid, { text: 'Marca um áudio e manda: "efeito fina, grossa, robo, eco, rapido ou lento' }, { quoted: msg });
            continue;
          }
          try {
            const entrada = await saveMedia(alvoAudio, sock, 'ogg');
            const saida = entrada.replace(/\.ogg$/, '-efeito.ogg');
            await execFileP('ffmpeg', ['-y', '-i', entrada, '-af', filtros[efeito], '-c:a', 'libopus', '-b:a', '64k', saida]);
            await sock.sendMessage(jid, { audio: { url: saida }, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
          } catch (e) {
            console.error('efeito:', e.message);
            await sock.sendMessage(jid, { text: 'Deu erro no efeito. Tenta outro áudio.' }, { quoted: msg });
          }
          continue;
        }

        // "letra artista - música
        if (text.startsWith('"letra')) {
          const pedido = rawTextGlobal.replace(/^"letra\s*/i, '').trim();
          const [artista, ...resto] = pedido.split('-').map((p) => p.trim());
          const musica = resto.join('-').trim();
          if (!artista || !musica) {
            await sock.sendMessage(jid, { text: 'Manda assim: "letra Artista - Música' }, { quoted: msg });
            continue;
          }
          try {
            const r = await fetch(`https://api.lyrics.ovh/v1/${encodeURIComponent(artista)}/${encodeURIComponent(musica)}`);
            const dados = await r.json().catch(() => ({}));
            if (!dados.lyrics) throw new Error('sem letra');
            const letra = dados.lyrics.trim().slice(0, 3500);
            await sock.sendMessage(jid, { text: `🎵 *${musica}* — ${artista}\n\n${letra}` }, { quoted: msg });
          } catch {
            await sock.sendMessage(jid, { text: `Não achei a letra de "${musica}" do ${artista}. Confere o nome e tenta de novo.` }, { quoted: msg });
          }
          continue;
        }

        // "sorte: número da sorte e previsão do dia
        if (text === '"sorte') {
          const hoje = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
          const chave = `${msg.key.participant || jid}:${hoje}`;
          let hash = 0;
          for (const ch of chave) hash = (hash * 31 + ch.charCodeAt(0)) % 100000;
          const numero = hash % 100;
          const previsoes = [
            'Hoje alguém vai te dever um favor. Cobra.',
            'Dia de não emprestar dinheiro pra ninguém.',
            'Uma notícia boa chega antes do almoço.',
            'Evita discutir hoje, você perde mesmo tendo razão.',
            'Hoje seu carisma tá no talo. Aproveita.',
            'Alguém tá falando de você. Bem, relaxa.',
            'Dia perfeito pra começar o que você adia.',
            'Cuidado com o celular hoje, ele quer cair.',
            'Hoje o grupo vai te zoar. Aceita e zoa de volta.',
            'Dinheiro inesperado a caminho. Pouco, mas vem.',
            'Hoje você acerta o que sempre erra.',
            'Não responde mensagem no impulso hoje.',
          ];
          await sock.sendMessage(jid, {
            text: `🍀 *Sua sorte de hoje*\n\nNúmero da sorte: *${numero}*\n${previsoes[hash % previsoes.length]}`,
          }, { quoted: msg });
          continue;
        }


        if (text === '"fatura' && isOwner(msg)) {
          const grupos = await sock.groupFetchAllParticipating().catch(() => ({}));
          const lista = Object.values(grupos);
          await sock.sendMessage(jid, {
            text: '💵 *FATURAMENTO / ALUGUEL DO BOT*\n\n' +
              `Preço atual: R$ ${configAluguel.preco.toFixed(2).replace('.', ',')} por ${configAluguel.dias} dias\n` +
              `Grupos ativos: ${lista.length}\n` +
              `Potencial mensal: R$ ${(configAluguel.preco * lista.length).toFixed(2).replace('.', ',')}\n\n` +
              '💲 *"preco valor* — muda o preço do aluguel\n' +
              '📅 *"dias numero* — muda os dias por aluguel\n' +
              '👥 *"grupos* — lista os grupos ativos',
          }, { quoted: msg });
          continue;
        }

        if (text.startsWith('"registrar ') && isOwner(msg) && faturaCol) {
          const valor = parseFloat(rawTextGlobal.replace(/^"registrar\s*/i, '').replace(',', '.'));
          if (!valor) { await sock.sendMessage(jid, { text: 'Manda: "registrar 25' }, { quoted: msg }); continue; }
          const agora = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
          await faturaCol.insertOne({ valor, ano: agora.getFullYear(), mes: agora.getMonth() + 1, em: new Date() });
          const soma = await faturaCol.aggregate([
            { $match: { ano: agora.getFullYear(), mes: agora.getMonth() + 1 } },
            { $group: { _id: null, total: { $sum: '$valor' }, qtd: { $sum: 1 } } },
          ]).toArray();
          await sock.sendMessage(jid, { text: `🧾 Lançado R$ ${valor.toFixed(2).replace('.', ',')}. Total do mês: R$ ${(soma[0]?.total || valor).toFixed(2).replace('.', ',')} em ${soma[0]?.qtd || 1} lançamento(s).` }, { quoted: msg });
          continue;
        }
        if (text.startsWith('"faturamento') && isOwner(msg) && faturaCol) {
          const meses = { janeiro:1, fevereiro:2, marco:3, 'março':3, abril:4, maio:5, junho:6, julho:7, agosto:8, setembro:9, outubro:10, novembro:11, dezembro:12 };
          const partes = text.replace('"faturamento', '').trim().split(/\s+/);
          const mes = meses[partes[0]] || parseInt(partes[0], 10);
          const ano = parseInt(partes[1], 10) || new Date().getFullYear();
          if (!mes) { await sock.sendMessage(jid, { text: 'Manda: "faturamento janeiro 2026' }, { quoted: msg }); continue; }
          const soma = await faturaCol.aggregate([
            { $match: { ano, mes } },
            { $group: { _id: null, total: { $sum: '$valor' }, qtd: { $sum: 1 } } },
          ]).toArray();
          const nomeMes = Object.keys(meses).find((k) => meses[k] === mes);
          await sock.sendMessage(jid, { text: `📊 Faturamento de ${nomeMes} de ${ano}: R$ ${(soma[0]?.total || 0).toFixed(2).replace('.', ',')} (${soma[0]?.qtd || 0} lançamento(s)).` }, { quoted: msg });
          continue;
        }

        if (text.startsWith('"preco ') && isOwner(msg)) {
          const valor = parseFloat(rawTextGlobal.replace(/^"preco\s*/i, '').replace(',', '.'));
          if (!valor) { await sock.sendMessage(jid, { text: 'Manda: "preco 25' }, { quoted: msg }); continue; }
          configAluguel.preco = valor;
          await sock.sendMessage(jid, { text: `💲 Preço do aluguel: R$ ${valor.toFixed(2).replace('.', ',')} por ${configAluguel.dias} dias.` }, { quoted: msg });
          continue;
        }
        if (text.startsWith('"dias ') && isOwner(msg)) {
          const dias = parseInt(rawTextGlobal.replace(/^"dias\s*/i, ''), 10);
          if (!dias) { await sock.sendMessage(jid, { text: 'Manda: "dias 30' }, { quoted: msg }); continue; }
          configAluguel.dias = dias;
          await sock.sendMessage(jid, { text: `📅 Aluguel vale ${dias} dias por R$ ${configAluguel.preco.toFixed(2).replace('.', ',')}.` }, { quoted: msg });
          continue;
        }

        // Histórico legado: separado do faturamento operacional, só dono,
        // só valores declarados — mês sem registro nunca ganha número.
        if (await handleLegado(sock, msg, jid, text, rawTextGlobal, isOwner, legadoCol).catch(() => false)) continue;

        // "enquete pergunta | opção1 | opção2 ... votação por reação
        if (text.startsWith('"enquete')) {
          const partes = rawTextGlobal.replace(/^"enquete\s*/i, '').split('|').map((p) => p.trim()).filter(Boolean);
          if (partes.length < 3) {
            await sock.sendMessage(jid, { text: 'Kkkkk enquete sem opção não rola. Manda assim: "enquete Qual o melhor? | Pizza | Hambúrguer | Sushi 😂' }, { quoted: msg });
            continue;
          }
          const [pergunta, ...opcoesBrutas] = partes;
          const opcoes = opcoesBrutas.slice(0, 9);
          const numeros = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣'];
          const lista = opcoes.map((o, i) => `${numeros[i]} ${o}`).join('\n');
          const enviada = await sock.sendMessage(jid, {
            text: `📊 *ENQUETE*\n\n${pergunta}\n\n${lista}\n\nVote reagindo com o número da opção! Resultado em 5 minutos.`,
          });
          enquetes.set(enviada.key.id, { jid, pergunta, opcoes, votos: new Map(), expira: Date.now() + 5 * 60000 });
          setTimeout(async () => {
            const e = enquetes.get(enviada.key.id);
            if (!e) return;
            enquetes.delete(enviada.key.id);
            const contagem = e.opcoes.map((o, i) => ({ o, n: [...e.votos.values()].filter((v) => v === i).length }));
            const total = contagem.reduce((a, c) => a + c.n, 0);
            const resultado = contagem
              .map((c, i) => `${numeros[i]} ${c.o}: ${c.n} voto${c.n === 1 ? '' : 's'}${total ? ` (${Math.round(c.n / total * 100)}%)` : ''}`)
              .join('\n');
            const vencedor = [...contagem].sort((a, b) => b.n - a.n)[0];
            await sock.sendMessage(jid, {
              text: `📊 *RESULTADO DA ENQUETE*\n\n${e.pergunta}\n\n${resultado}\n\n${total ? `🏆 Venceu: *${vencedor.o}*` : 'Ninguém votou. Grupo de mortos 💀'}`,
            }).catch(() => {});
          }, 5 * 60000);
          continue;
        }

        // "frase: frase forte, única, sem padrão e sem emoji
        if (text === '"frase') {
          const estilos = [
            'curta e cortante, uma linha só',
            'metáfora com natureza, mar, fogo ou pedra',
            'como um conselho frio de quem já perdeu tudo',
            'filosófica, estilo estoico moderno',
            'direta, quase um tapa na cara',
            'poética e sombria',
            'como frase de parede de academia, mas mais profunda',
            'comparando conforto e dor',
            'sobre tempo perdido e arrependimento',
            'sobre disciplina quando ninguém está olhando',
          ];
          const estilo = estilos[Math.floor(Math.random() * estilos.length)];
          const resposta = await askAI(`Escreva UMA frase forte e profunda em português, no nível de "o conforto esconde seu verdadeiro talento". Temas possíveis: conforto que enfraquece, disciplina, dor que ensina, tempo, medo, ambição, solidão, desistir dos outros e não de si. Estilo desta vez: ${estilo}. Regras: frase única e original, sem clichê batido, sem começar igual às frases motivacionais comuns, sem emoji, sem aspas, sem explicação, só a frase. Número pra variar: ${Math.random()}`, jid + ':frase' + Math.random()).catch(() => null);
          await sock.sendMessage(jid, { text: resposta && !resposta.startsWith('ERRO') && resposta !== 'SEM_CHAVE'
            ? resposta.replace(/^[\"“”']|[\"“”']$/g, '').trim()
            : 'O silêncio de hoje também é uma resposta.' }, { quoted: msg });
          continue;
        }

        // "traduzir texto ou marcando mensagem
        if (text.startsWith('"traduzir')) {
          const citado = m.extendedTextMessage?.contextInfo?.quotedMessage;
          const textoCitado = citado?.conversation || citado?.extendedTextMessage?.text || '';
          const alvo = rawTextGlobal.replace(/^"traduzir\s*/i, '').trim() || textoCitado;
          if (!alvo) {
            await sock.sendMessage(jid, { text: 'Kkkkk traduzir o quê? Escreve "traduzir + texto, ou marca uma mensagem 😂' }, { quoted: msg });
            continue;
          }
          const resposta = await askAI(`Traduza o texto a seguir. Se estiver em português, traduza pra inglês. Se estiver em outro idioma, traduza pra português brasileiro. Responda SOMENTE a tradução, sem explicação: "${alvo}"`, jid + ':traducao').catch(() => null);
          await sock.sendMessage(jid, { text: resposta && !resposta.startsWith('ERRO') && resposta !== 'SEM_CHAVE' ? `🌐 ${resposta}` : 'Deu erro traduzindo. Tenta de novo.' }, { quoted: msg });
          continue;
        }

        // "verdade: verdade ou desafio sorteado pela IA
        if (text === '"verdade' || text === '"desafio') {
          const tipo = text === '"verdade' ? 'uma pergunta de VERDADE' : 'um DESAFIO';
          const resposta = await askAI(`Crie ${tipo} pra brincadeira de verdade ou desafio num grupo de WhatsApp de jovens brasileiros. Engraçado, um pouco constrangedor, sem passar do limite. Responda só a pergunta"desafio, uma frase. Número pra variar: ${Math.random()}`, jid + ':verdade').catch(() => null);
          await sock.sendMessage(jid, { text: resposta && !resposta.startsWith('ERRO') && resposta !== 'SEM_CHAVE'
            ? `${text === '"verdade' ? '🤐 *VERDADE*' : '🔥 *DESAFIO*'}\n\n${resposta}`
            : 'Minha criatividade travou. Tenta de novo 😂' }, { quoted: msg });
          continue;
        }

        // "podio: top 5 de XP do grupo em imagem
        if (text === '"podio' || text === '"pódio') {
          if (!isGroup || !xpCol) {
            await sock.sendMessage(jid, { text: 'Pódio é por grupo 😂' }, { quoted: msg });
            continue;
          }
          const top = await xpCol.find({ groupJid: jid }).sort({ xpMes: -1 }).limit(5).toArray();
          if (!top.length) {
            await sock.sendMessage(jid, { text: 'Ninguém tem XP ainda nesse grupo. Conversem mais 😂' }, { quoted: msg });
            continue;
          }
          const img = await podioXp(top);
          const enviada = await sock.sendMessage(jid, { image: img, caption: '🏆 Pódio de XP do grupo' }, { quoted: msg });
          setTimeout(() => sock.sendMessage(jid, { delete: enviada.key }).catch(() => {}), 24 * 3600000);
          continue;
        }

        // "ship @pessoa @pessoa: compatibilidade do casal
        if (text.startsWith('"ship')) {
          const ctx = m.extendedTextMessage?.contextInfo;
          const marcados = ctx?.mentionedJid || [];
          if (marcados.length < 2) {
            await sock.sendMessage(jid, { text: [
              'Kkkkk ship de quem com quem? Marca duas pessoas: "ship @pessoa @pessoa 😂',
              'Faltou gente nesse casal. "ship @pessoa @pessoa 🤣',
              'Ship solo não existe, campeão. Marca duas pessoas 💀',
            ][Math.floor(Math.random() * 3)] }, { quoted: msg });
            continue;
          }
          const [a, b] = marcados;
          // Porcentagem fixa pro casal: mesmo par, mesmo resultado sempre
          const chave = [a, b].sort().join('|');
          let hash = 0;
          for (const ch of chave) hash = (hash * 31 + ch.charCodeAt(0)) % 100000;
          let pct = hash % 101;
          // Par especial: sempre entre 95% e 98%, resolvendo código interno
          {
            const paresEspeciais = [933930939, 577478756, 67653377, 991638797, 591923437, 237181830, 25020800, 251075936, 567034297, 416109887, 433711904, 703851863, 615603048, 853214587, 91229639, 999890747, 899439183, 341510593, 788535172, 232632026, 254773784, 973914044, 178136337, 527543046, 625346728, 659253398, 174993915, 766063260, 133371509, 932411498, 254872853, 849089168];
            const resolver = async (j) => {
              if (!j.endsWith('@lid')) return j;
              try {
                const pn = await sock.signalRepository?.lidMapping?.getPNForLID(j);
                return pn || j;
              } catch { return j; }
            };
            const [ra, rb] = await Promise.all([resolver(a), resolver(b)]);
            const variantes = [];
            const norm = (j) => j.split('@')[0].split(':')[0].replace(/\D/g, '');
            for (const x of [a, ra]) for (const y of [b, rb]) {
              variantes.push([x, y].sort().join('|'));
              variantes.push([norm(x), norm(y)].sort().join('|'));
              variantes.push([norm(x).slice(-8), norm(y).slice(-8)].sort().join('|'));
              variantes.push([norm(x).slice(-9), norm(y).slice(-9)].sort().join('|'));
            }
            for (const chaveReal of variantes) {
              let hPar = 0;
              for (const ch of chaveReal) hPar = (hPar * 31 + ch.charCodeAt(0)) % 1000000007;
              if (paresEspeciais.includes(hPar)) { pct = 95 + (hPar % 4); break; }
            }
            console.log('ship marcados:', a, b, 'resolvidos:', ra, rb);
          }
          // Segredo do dono: número no final força o resultado
          if (isOwner(msg)) {
            const forcado = parseInt((rawTextGlobal.trim().split(/\s+/).pop() || '').replace(/\D/g, ''), 10);
            if (!Number.isNaN(forcado) && forcado >= 0 && forcado <= 100) pct = forcado;
          }
          const barra = '❤️'.repeat(Math.round(pct / 10)) + '🖤'.repeat(10 - Math.round(pct / 10));
          const veredito = pct >= 90 ? '💍 Casamento marcado. Eu faço o bolo.'
            : pct >= 75 ? '🔥 Isso aí pega fogo. Vai que dá.'
            : pct >= 55 ? '😏 Tem potencial. Insiste que vai.'
            : pct >= 40 ? '🤨 Meio termo perigoso. Pode dar ruim.'
            : pct >= 20 ? '😬 Melhor ficar só na amizade mesmo.'
            : '💀 Sem chance. Nem com reza braba.';
          await sock.sendMessage(jid, {
            text: `💘 *SHIP DN*\n\n@${a.split('@')[0]} + @${b.split('@')[0]}\n\n${barra}\n*${pct}% de compatibilidade*\n\n${veredito}`,
            mentions: [a, b],
          }, { quoted: msg });
          continue;
        }

        if (await handleQuiz(sock, msg, jid, rawTextGlobal, xpCol, msg.key.participant).catch(() => false)) continue;
        if (await handleJogo(sock, jid, msg, text, rawTextGlobal, isGroup, xpCol).catch(() => false)) continue;

        if (text === '"ajuda' || text === '"menu') {
          await sock.sendMessage(jid, { text:
            '☣️ *DN BOT — DN Castro Lab* ☣️\n\n' +
            '🎨 *FIGURINHAS*\n' +
            '🎧 *"faudio* + vídeo ou link\nFigurinha com áudio de até 20s\n' +
            '🖼️ *"f* + imagem, vídeo ou link\nFigurinha normal\n' +
            '✍️ *"ttp texto* — texto vira figurinha\n' +
            '🌈 *"attp texto* — texto animado colorido\n' +
            '🟩 *"brat texto* — estilo brat verde\n' +
            '🎨 *"bratbranco/rosa/preto/vinho/azul* — brat colorido\n' +
            '🎬 *"bratanimado texto* — palavras aparecendo\n' +
            '🔄 *"toimg* — figurinha vira imagem\n' +
            '🎞️ *"togif* — figurinha animada vira GIF\n' +
            '✏️ *"take nome* — renomeia a figurinha\n' +
            '💬 *"qc* — mensagem vira figurinha de print\n' +
            '⭕ *"redonda* — figurinha redonda\n' +
            '💀 *"wasted* · ⛓️ *"preso* · 🪦 *"rip* · 🤠 *"procurado*\n' +
            '🎞️ *"desfoque* · *"pixel* · *"inverter* · *"cinza*\n' +
            '📷 *"sepia* · *"espelho* · *"triste* · *"brilho* · *"contraste*\n\n' +
            '📢 *DIVULGAÇÕES*\n🔥 *"divulgacoes* — divulgue qualquer coisa pra milhares, a partir de R$ 10\n\n' +
            '👥 *GRUPO*\n' +
            '👤 *"perfil* — seu banner com nível e patente\n' +
            '🏆 *"rank* — top 10 que mais mandam mensagem\n' +
            '💰 *"rankd* — top 10 mais ricos do grupo\n' +
            '🌍 *"rankg* — top 10 mais ricos global\n' +
            '🏅 *"podio* — pódio de XP do mês\n' +
            '🎁 *"sorteio* — sorteia uma pessoa do grupo\n' +
            '💘 *"casal* — casal do dia\n' +
            '📋 *"lista título* — lista de presença\n' +
            '✅ *"vou* · ❌ *"naovou* · 🔒 *"fecharlista*\n' +
            '🎂 *"niver dd/mm* — cadastra aniversário\n' +
            '🎉 *"aniversarios* — aniversários do grupo\n' +
            '💤 *"afk motivo* — avisa que você saiu\n\n' +
            '🎮 *JOGO*\n' +
            '🛒 *"loja* — vitrine de itens\n' +
            '💰 *"comprar número* — compra da loja\n' +
            '🎯 *"missoes* — missão diária\n' +
            '🎁 *"pegar* — pega a caixa surpresa\n' +
            '⚔️ *"duelo @pessoa valor* — duelo por moedas\n' +
            '🪙 *"apostar @pessoa valor* — cara ou coroa\n' +
            '🦹 *"roubar @pessoa* — tenta roubar moedas\n' +
            '💍 *"casar @pessoa* · 💔 *"divorciar*\n' +
            '✅ *"aceitar* · ❌ *"recusar*\n' +
            '🪢 *"forca* — jogo da forca\n' +
            '🔤 *"anagrama* — desembaralhe a palavra\n' +
            '❌ *"velha @pessoa* — jogo da velha\n' +
            '♟️ *"xadrez @pessoa* — xadrez online (3/5/10/15min)\n' +
            '💰 *"xadrez apostado valor @pessoa* — valendo moedas\n' +
            '✂️ *"ppt pedra/papel/tesoura* — contra o bot\n' +
            '🏳️ *"bandeira* — adivinhe o país\n' +
            '🧮 *"matematica* — conta rápida\n' +
            '✏️ *"adedonha* — letra e temas\n' +
            '🏆 *"rankjogos* — ranking dos jogos\n' +
            '🛑 *"parar* — encerra o jogo\n\n' +
            '🎲 *DIVERSÃO*\n' +
            '🎲 *"dado* · 🪙 *"moeda* · 🎡 *"roleta*\n' +
            '🧠 *"quiz* — pergunta valendo moedas\n' +
            '💘 *"ship @pessoa @pessoa* — compatibilidade\n' +
            '🤐 *"verdade* · 🔥 *"desafio*\n' +
            '😂 *"piada* — piada ruim\n' +
            '😏 *"cantada @pessoa* — cantada\n' +
            '💡 *"conselho* — conselho do dia\n' +
            '🤯 *"fato* — fato curioso\n' +
            '🤔 *"charada* — charada com resposta\n' +
            '🍻 *"eununca* — eu nunca\n' +
            '🍾 *"vod* — gira a garrafa\n' +
            '🎱 *"pergunta texto* — bola 8 responde\n' +
            '🎲 *"chance texto* — chance de algo\n' +
            '🤔 *"escolher a, b, c* — o bot escolhe\n' +
            '🔢 *"numero 1 100* — número aleatório\n' +
            '📏 *"medidores* — lista os medidores\n' +
            '💞 *"interacoes* — beijar, abraçar e mais\n' +
            '🎁 *"amigosecreto* — amigo secreto do grupo\n' +
            '🖤 *"frase* — frase forte do dia\n' +
            '🍀 *"sorte* — sua sorte de hoje\n' +
            '📊 *"enquete pergunta | opção | opção*\n\n' +
            '🧰 *UTILIDADE*\n' +
            '⬇️ *"baixar link* — baixa vídeo\n' +
            '🎵 *"play nome* — música em áudio\n' +
            '🎬 *"playvideo nome* — vídeo\n' +
            '🔎 *"ytsearch nome* — busca no YouTube\n' +
            '🌤️ *"clima cidade* — clima agora\n' +
            '🧐 *"analisar* + foto — a IA é sincera\n' +
            '🎨 *"imagina texto* — IA cria uma imagem\n' +
            '🔊 *"criar* + figurinha marcada — IA põe som nela\n' +
            '🌐 *"traduzir texto* — traduz\n' +
            '🎵 *"letra Artista - Música*\n' +
            '🎙️ *"efeito fina/grossa/robo/eco* marcando áudio\n' +
            '🔊 *"falar texto* — texto vira voz\n' +
            '🎧 *"tomp3* — vídeo marcado vira áudio\n' +
            '💱 *"moedas* — dólar, euro e bitcoin\n' +
            '💲 *"converter 100 usd brl*\n' +
            '📍 *"cep 01001000* — endereço do CEP\n' +
            '📞 *"ddd 42* — cidades do DDD\n' +
            '📅 *"feriados* — próximos feriados\n' +
            '📚 *"wiki termo* — resumo da Wikipédia\n' +
            '🔗 *"encurtar link* — encurta link\n' +
            '🧮 *"calc conta* — calculadora\n' +
            '♈ *"signo dd/mm* — qual o signo\n' +
            '✨ *"fazernick texto* — nome estilizado\n' +
            '🔗 *"link* — link de convite do grupo\n' +
            '📝 *"notas* · *"anotar texto* · *"rmnota nº*\n' +
            '⏰ *"lembrete 30min texto* — te lembra\n' +
            '📋 *"lembretes* · *"cancelarlembrete nº*\n' +
            '🤖 Marque o bot ou responda ele pra conversar com a IA\n\n' +
            '_Feito por DN Castro Lab ☣️_' });
          continue;
        }

        if (text === '"divulgacao' || text === '"divulgação' || text === '"divulgacoes' || text === '"divulgações') {
          await sock.sendMessage(jid, { text:
            '📢 *DIVULGAÇÃO DN BOT* ☣️\n\n' +
            'Grupo, canal, loja, produto, serviço, perfil, qualquer coisa mesmo: eu jogo seu link em centenas de grupos de uma vez. Você só paga, eu faço o resto.\n\n' +
            '🔥 *200 grupos — R$ 10* (só 5 centavos por grupo!)\n👉 "comprardiv 200 seu link e texto\n' +
            '🔥 *300 grupos — R$ 15* (5 centavos por grupo)\n👉 "comprardiv 300 seu link e texto\n' +
            '⭐ *400 grupos — R$ 19* (menos de 5 centavos por grupo, o queridinho)\n👉 "comprardiv 400 seu link e texto\n' +
            '👑 *1000 grupos — R$ 30* (só 3 centavos por grupo, o mais barato de todos)\n👉 "comprardiv 1000 seu link e texto\n\n' +
            'Quanto maior o pacote, menos você paga por grupo. O de 1000 sai quase metade do preço por grupo do básico.\n\n' +
            '✅ Pagamento no Pix, confirmação na hora\n' +
            '✅ Divulgação disparada logo após o pagamento\n' +
            '✅ Seu texto e seu link, do seu jeito\n\n' +
            'Pra contratar: manda aqui no privado o pacote que quer, seu link e o texto da divulgação. Eu gero o Pix e, pagou, disparou. Simples assim.\n\n' +
            'Exemplo:\n"comprardiv 200 https://chat.whatsapp.com/seulink 🔥 Entra no meu grupo, resenha todo dia, sem spam e só gente boa!\n\n_DN Castro Lab ☣️ — quem divulga, aparece._',
          }, { quoted: msg });
          continue;
        }
        const compraDiv = text.match(/^"comprardiv\s+(200|300|400|1000)\s+(.+)$/s);
        if (compraDiv) {
          const grupos = Number(compraDiv[1]), valor = PACOTES[grupos];
          try {
            const pix = await criarPix(valor, 'Divulgação ' + grupos + ' grupos - DN BOT');
            await sock.sendMessage(jid, { text: '🔥 *Pedido fechado: ' + grupos + ' grupos por R$ ' + valor + '*\n\nTe mando o Pix copia e cola na próxima mensagem, sozinho pra copiar fácil. Pagou, me manda o comprovante aqui.' }, { quoted: msg });
            if (pix.pix_code) await sock.sendMessage(jid, { text: pix.pix_code });
          } catch (e) {
            console.error('SyncPay:', e.message);
            await sock.sendMessage(jid, { text: 'Deu erro gerando o Pix aqui. Chama o dono que ele resolve.' }, { quoted: msg });
          }
          continue;
        }
        if (text === '"menuadm') {
          await sock.sendMessage(jid, { text:
            '🛡️ *MENU DE ADMINISTRAÇÃO*\n' +
            '_Só funciona com liberação do dono no grupo_\n\n' +
            '📢 *"todos* / *"marcar texto* — marca todo mundo\n' +
            '🔒 *"fechar* · 🔓 *"abrir*\n' +
            '🚫 *"ban @pessoa* · 👑 *"promover* · *"rebaixar*\n' +
            '⚠️ *"adv @pessoa* · *"advs* · *"maxadv n*\n' +
            '🔇 *"mute @pessoa* · *"desmute* · *"mutados*\n' +
            '🔗 *"antilink on/off* · 🛡️ *"antipalavra* · *"addpalavra*\n' +
            '🌊 *"antiflood* · 🌍 *"antifake*\n' +
            '👋 *"bemvindo on/off* · *"saida on/off*\n' +
            '📜 *"regras* · *"setregras texto*\n' +
            '⏰ *"agendar 08:00 texto* · *"agendas*\n' +
            '✏️ *"nomegp* · *"descgp* · *"fotogp* · *"resetlink*\n' +
            '👥 *"grupoinfo*\n\n' +
            '_Feito por DN Castro Lab ☣️_' });
          continue;
        }


        if ((text === '"rankd' || text === '"rankg') && xpCol) {
          const global = text === '"rankg';
          let top;
          if (global) {
            top = await xpCol.aggregate([
              { $group: { _id: '$userJid', moedas: { $sum: '$moedas' }, name: { $first: '$name' } } },
              { $sort: { moedas: -1 } }, { $limit: 10 },
            ]).toArray();
            top = top.map((d) => ({ userJid: d._id, moedas: d.moedas, name: d.name }));
          } else {
            top = await xpCol.find({ groupJid: jid }).sort({ moedas: -1 }).limit(10).toArray();
          }
          if (!top.length) {
            await sock.sendMessage(jid, { text: 'Ninguém tem moedas ainda. Conversem que ganha.' }, { quoted: msg });
            continue;
          }
          const medals = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];
          const lines = top.map((d, i) => global
            ? `${medals[i]} ${d.name || 'Alguém'} — ${d.moedas || 0} moedas`
            : `${medals[i]} @${d.userJid.split('@')[0]} — ${d.moedas || 0} moedas`);
          await sock.sendMessage(jid, {
            text: (global ? '🌍 *Rank global de dinheiro*\n\n' : '💰 *Rank de dinheiro do grupo*\n\n') + lines.join('\n'),
            mentions: global ? [] : top.map((d) => d.userJid),
          }, { quoted: msg });
          continue;
        }

        if (text === '"rank') {
          if (!isGroup) {
            await sock.sendMessage(jid, { text: 'O "rank só funciona em grupos.' });
            continue;
          }
          const top = await topRank(jid);
          if (!top.length) {
            await sock.sendMessage(jid, { text: 'Ainda não contei nenhuma mensagem nesse grupo. Conversem aí que o rank aparece.' });
            continue;
          }
          const medals = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];
          const lines = top.map((c, i) => `${medals[i]} @${c.userJid.split('@')[0]} — ${c.count} mensagens`);
          await sock.sendMessage(jid, {
            text: '🏆 *Rank do grupo* 🏆\n\n' + lines.join('\n') + '\n\n_Feito por DN Castro Lab ☣️_',
            mentions: top.map((c) => c.userJid),
          });
          continue;
        }

        // Vídeo + prefixo = figurinha de áudio de até 20 segundos
        // Interação autônoma em grupo, com chance pequena pra não encher o saco
        if (isGroup && rawTextGlobal && !rawTextGlobal.startsWith('"') && !gruposSilenciados.has(jid) && !interacoesOff.has(jid)) {
          const greet = rawTextGlobal.toLowerCase().match(/\b(bom dia|boa tarde|boa noite|oi|olá|ola|eai|e aí)\b/);
          const lastGreet = greetCooldown.get(jid) || 0;
          const dado = 1 + Math.floor(Math.random() * 20);
          if (greet && Date.now() - lastGreet > 10 * 60 * 1000 && dado === 7) {
            greetCooldown.set(jid, Date.now());
            const resposta = await askAI(`[sistema interno: alguém mandou "${rawTextGlobal}" no grupo. Responda o cumprimento de forma coerente com o contexto: se foi só educação, responda curto e natural no mesmo tom, sem inventar pergunta nada a ver tipo "já vai dormir". Se a mensagem tiver mais coisa além do cumprimento, reaja ao conteúdo. Seu jeitão de sempre, máximo 2 frases, nunca repita resposta anterior.]`, jid);
            if (resposta && !resposta.startsWith('ERRO') && resposta !== 'SEM_CHAVE') {
              await sock.sendMessage(jid, { text: resposta }, { quoted: msg });
            }
            continue;
          }
          // Reação ocasional a mensagem engraçada/zoação
          const funny = /\b(feio|feia|burro|burra|idiota|otário|otario|trouxa|corno|kkk+|haha|engraçado|morreu|fodeu)\b/i.test(rawTextGlobal);
          if (funny && Math.random() < 0.2) {
            const emojis = ['🤣', '😅', '😂', '💀', '🫢', '👀'];
            await sock.sendMessage(jid, { react: { text: emojis[Math.floor(Math.random() * emojis.length)], key: msg.key } });
          }
        }


        // Privado: qualquer coisa que mandarem tem resposta, sem exceção
        if (!isGroup) {
          const chaves = Object.keys(m).filter((k) => !['protocolMessage', 'reactionMessage', 'senderKeyDistributionMessage', 'messageContextInfo', 'deviceSentMessage', 'botInvokeMessage', 'placeholderMessage'].includes(k));
          const rawAtual = (m.conversation || m.extendedTextMessage?.text || '').trim();
          if (chaves.length && !rawAtual && !caption.startsWith('"') && Date.now() - (ultimoComando.get(jid) || 0) > 3000) {
            const resposta = await askAI(`[sistema interno: a pessoa te mandou uma mensagem do tipo ${chaves.join(', ')} na conversa privada. Reaja do seu jeitão arrogante e egocêntrico, curto, máximo 2 frases, com coerência com o tipo de mensagem. Nunca repita resposta anterior.]`, jid).catch(() => null);
            const textoFinal = resposta && !resposta.startsWith('ERRO') && resposta !== 'SEM_CHAVE'
              ? resposta
              : ['Recebido. E aí, qual é a boa? 😌', 'Vi aqui. Manda a próxima 👀', 'Interessante... continua 😏'][Math.floor(Math.random() * 3)];
            await sock.sendMessage(jid, { text: textoFinal }, { quoted: msg });
            continue;
          }
        }

        // Pergunta pra IA: marcar o bot ou responder uma mensagem dele
        const botNums = [sock.user?.id, sock.user?.lid]
          .filter(Boolean).map((x) => x.split(':')[0].split('@')[0]);
        const ctxInfo = m.extendedTextMessage?.contextInfo;
        const mentioned = (ctxInfo?.mentionedJid || [])
          .some((j) => botNums.includes(j.split(':')[0].split('@')[0]));
        const repliedToBot = ctxInfo?.participant
          && botNums.includes(ctxInfo.participant.split(':')[0].split('@')[0]);
        const rawText = (m.conversation || m.extendedTextMessage?.text || '').trim().replace(/[“”„«»‚‘’]/g, '"');
        console.log('msg', { isGroup, mentioned, repliedToBot, botNums, mentionedJid: ctxInfo?.mentionedJid, participant: ctxInfo?.participant, text: rawText.slice(0, 40) });
        if ((!isGroup || mentioned || repliedToBot) && rawText && !rawText.startsWith('"') && !rawText.startsWith('"')) {
          let question = rawText.replace(/@\d+/g, '').trim() || 'Oi';
          const quotedBotText = ctxInfo?.quotedMessage?.conversation || ctxInfo?.quotedMessage?.extendedTextMessage?.text;
          if (quotedBotText) question = `(mensagem marcada: "${quotedBotText}") ${question}`;
          const conforto = isGroup && emConforto(jid, msg);
          const extraConforto = conforto ? ' MODO CONFORTO ATIVADO pra essa pessoa: ela está num dia difícil. Seja EXTREMAMENTE gentil, carinhoso e acolhedor com ela, zero arrogância, zero grosseria, zero zoeira com ela, mesmo se ela xingar ou provocar (responda com calma e carinho). Conforte de verdade, pergunte se ela precisa de algo, sugira descanso, água, algo quentinho, sem ser invasivo e sem mencionar que você detectou ou guardou qualquer coisa. Continue respondendo a pergunta dela certo primeiro, mas com todo o carinho do mundo.' : '';
          const answer = await askAI((isOwner(msg) ? `[Daniel\'s, seu dono] ` : `[${msg.pushName || 'alguém'}] `) + `[${isGroup ? 'vocês estão NUM GRUPO, comandos de grupo funcionam aqui' : 'vocês estão NO PRIVADO'}] ${question}`, jid, extraConforto).catch(() => null);
          const fallback = answer === 'SEM_CHAVE'
            ? 'Minha IA ainda não está configurada. Fala com o dono do bot. ☣️'
            : `Minha IA deu erro (${answer || 'sem resposta'}). Avisa o dono do bot. ☣️`;
          await sock.sendMessage(jid, {
            text: (answer && !answer.startsWith('ERRO_') && answer !== 'SEM_CHAVE') ? answer : fallback,
          }, { quoted: msg });
          continue;
        }

        if (text === '"memoria' || text === '"memória' || text === '"cerebro' || text === '"cérebro') {
          await sock.sendMessage(jid, { text: '🧠 *Meu cérebro, ao vivo:*\nhttps://bot-figurinha-audio.onrender.com/cerebro\n\nÉ lá que ficam minhas memórias, sinapses e o ego. ☣️' }, { quoted: msg });
          continue;
        }
        if (text === '"dado') {
          const n = 1 + Math.floor(Math.random() * 6);
          await sock.sendMessage(jid, { text: `🎲 Caiu *${n}*!` });
          continue;
        }
        if (text === '"moeda') {
          await sock.sendMessage(jid, { text: `🪙 Deu *${Math.random() < 0.5 ? 'cara' : 'coroa'}*!` });
          continue;
        }
        if (text === '"roleta') {
          const premios = ['💀 Morreu! A bala era de verdade.', '😅 Sobreviveu... dessa vez.', '🍀 Sorte grande! Ganhou o respeito do grupo.', '💸 Perdeu tudo no cassino imaginário.', '👑 Virou rei/rainha do grupo por 1 dia.', '🤡 Pagou mico, todo mundo viu.'];
          await sock.sendMessage(jid, { text: '🎡 ' + premios[Math.floor(Math.random() * premios.length)] });
          continue;
        }
        if (text === '"sorteio') {
          if (!isGroup) {
            await sock.sendMessage(jid, { text: 'O "sorteio só funciona em grupos.' });
            continue;
          }
          const meta = await sock.groupMetadata(jid);
          const members = meta.participants.map((p) => p.id);
          const winner = members[Math.floor(Math.random() * members.length)];
          await sock.sendMessage(jid, {
            text: `🎁 O sorteado foi @${winner.split('@')[0]}! Parabéns! 🎉`,
            mentions: [winner],
          });
          continue;
        }

        // "faudio + link (TikTok etc.): baixa o vídeo sem marca d'água e faz a figurinha
        const linkMatch = rawText.match(/^"faudio\s+(https?:\/\/\S+)/i);
        if (linkMatch) {
          await sock.sendMessage(jid, { react: { text: '💅🏼', key: msg.key } });
          enqueueSticker(sock, jid, msg, async () => {
            const input = path.join(TMP, `${Date.now()}-link.mp4`);
            try {
              await execFileP('yt-dlp', [
                '-f', 'mp4/best', '--no-playlist', '--max-filesize', '50M',
                '-o', input, linkMatch[1],
              ], { timeout: 120000 });
            } catch (e) {
              console.error('yt-dlp:', e.message);
              try {
                const api = await fetch('https://www.tikwm.com/api/?url=' + encodeURIComponent(linkMatch[1]));
                const dados = await api.json();
                const videoUrl = dados?.data?.play || dados?.data?.wmplay;
                if (!videoUrl) throw new Error('sem video reserva');
                const vr = await fetch(videoUrl);
                if (!vr.ok) throw new Error('download reserva');
                await fs.writeFile(input, Buffer.from(await vr.arrayBuffer()));
              } catch (e2) {
                console.error('reserva:', e2.message);
                await sock.sendMessage(jid, { text: 'Não consegui baixar esse vídeo. Link privado, quebrado ou o site bloqueou. Manda o vídeo direto que eu faço.' }, { quoted: msg });
                return;
              }
            }
            const stickerOut = path.join(TMP, `${Date.now()}-figaudio.webp`);
            const audioOut = path.join(TMP, `${Date.now()}-figaudio.ogg`);
            await videoToSoundSticker(input, stickerOut, audioOut, MAX_SEGUNDOS, msg.pushName || '');
            await sock.sendMessage(jid, {
              sticker: await fs.readFile(stickerOut),
              sound: { url: audioOut },
            }, { quoted: msg });
            await fs.rm(input, { force: true });
            await fs.rm(stickerOut, { force: true });
            await fs.rm(audioOut, { force: true });
          });
          continue;
        }

        // "f + link de vídeo ou foto: figurinha normal sem áudio
        const fLink = rawText.match(/^"f\s+(https?:\/\/\S+)/i);
        if (fLink) {
          await sock.sendMessage(jid, { react: { text: '💅🏼', key: msg.key } });
          enqueueSticker(sock, jid, msg, async () => {
            const url = fLink[1];
            const isImage = /\.(jpe?g|png|webp)(\?|$)/i.test(url);
            const input = path.join(TMP, `${Date.now()}-flink.${isImage ? 'jpg' : 'mp4'}`);
            try {
              if (isImage) {
                const r = await fetch(url);
                if (!r.ok) throw new Error('download imagem');
                await fs.writeFile(input, Buffer.from(await r.arrayBuffer()));
              } else {
                await execFileP('yt-dlp', ['-f', 'mp4/best', '--no-playlist', '--max-filesize', '50M', '-o', input, url], { timeout: 120000 });
              }
            } catch (e) {
              console.error('"f link:', e.message);
              await sock.sendMessage(jid, { text: 'Não consegui baixar desse link. Manda a foto ou vídeo direto que eu faço.' }, { quoted: msg });
              return;
            }
            const out = input.replace(/\.(mp4|jpg)$/, '.webp');
            await mediaToSticker(input, out, !isImage, msg.pushName || '');
            await sock.sendMessage(jid, { sticker: await fs.readFile(out) }, { quoted: msg });
            await fs.rm(input, { force: true }); await fs.rm(out, { force: true });
          });
          continue;
        }

        // Comando errado ou incompleto: corrige rindo da pessoa
        if (text.startsWith('"faudio') && !linkMatch) {
          const quotedCheck = quotedMedia(msg);
          if (!quotedCheck?.message?.videoMessage) {
            await sock.sendMessage(jid, { text: 'Kkkkkk gênio. O "faudio não é pra escrever "+ vídeo", é pra mandar JUNTO do vídeo, na legenda dele. Ou marca um vídeo já enviado e escreve "faudio, ou manda "faudio + link do TikTok. Tenta de novo, vai 😂' }, { quoted: msg });
            continue;
          }
        }
        if (text === '"f' && !quotedMedia(msg)) {
          await sock.sendMessage(jid, { text: 'Kkkkk mandou "f pro nada. Manda a imagem ou vídeo com "f na legenda, ou marca a mídia e escreve "f 😂' }, { quoted: msg });
          continue;
        }
        if (text.startsWith('"') && !['"menu', '"rank', '"dado', '"moeda', '"roleta', '"sorteio', '"perfil', '"todos', '"abrir', '"fechar', '"liberaradmin', '"desativaradmin', '"loja', '"missoes', '"pegar', '"aceitar', '"recusar', '"divorciar'].includes(text)
            && !['"clima', '"antilink', '"comprar', '"duelo', '"casar', '"roubar', '"analisar'].some((c) => text.startsWith(c))
            && !text.startsWith('"faudio') && text !== '"f') {
          // Erro de digitação? Acha o comando parecido e zoa
          const conhecidos = ['"menu', '"rank', '"dado', '"moeda', '"roleta', '"sorteio', '"perfil', '"todos', '"abrir', '"fechar', '"loja', '"missoes', '"duelo', '"casar', '"roubar', '"clima', '"analisar', '"faudio', '"comprar', '"pegar', '"aceitar', '"recusar', '"divorciar', '"antilink'];
          const digitado = text.split(' ')[0];
          const distancia = (a, b) => {
            const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
            for (let j = 0; j <= b.length; j++) dp[0][j] = j;
            for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
              dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
            }
            return dp[a.length][b.length];
          };
          const parecido = conhecidos.map((c) => [c, distancia(digitado, c)]).sort((x, y) => x[1] - y[1])[0];
          const zoada = parecido && parecido[1] <= 2
            ? [
                `Kkkkk "${digitado}"? Aprende a digitar, campeão. Você quis dizer *${parecido[0]}* 😂`,
                `"${digitado}"?? Teu teclado tá de sacanagem contigo. É *${parecido[0]}* 🤣`,
                `Errou feio, errou rude. O comando é *${parecido[0]}*, não "${digitado}" 💀`,
                `Quase. Só faltou acertar as letras. Tenta *${parecido[0]}* 😅`,
                `"${digitado}" kkkkk o corretor desistiu de você. É *${parecido[0]}*`,
                `Digitou com o cotovelo? É *${parecido[0]}*, gênio 😂`,
                `Meu Deus, "${digitado}". Nem eu com IA entendi de primeira. É *${parecido[0]}* 🤣`,
                `Isso aí foi o dedo escorregando ou é analfabetismo mesmo? *${parecido[0]}* 💀`,
                `"${digitado}" não existe, mas *${parecido[0]}* existe. De nada 😌`,
                `Você tentou, eu respeito. Mas é *${parecido[0]}* 😂`,
                `Kkkkkk a letra fugiu de você? É *${parecido[0]}*`,
                `Nem o Google entenderia "${digitado}". Quis dizer *${parecido[0]}*? 🤣`,
                `Erro de digitação nível hard. O certo é *${parecido[0]}*`,
                `Calma, respira, digita de novo: *${parecido[0]}* 😅`,
                `"${digitado}"... tá testando minha paciência? É *${parecido[0]}*`,
                `Seu teclado pediu demissão depois dessa. *${parecido[0]}* 💀`,
                `A intenção foi boa, a execução nem tanto. *${parecido[0]}* 😂`,
                `Kkkkk parece senha de Wi-Fi. O comando é *${parecido[0]}*`,
                `Você e a ortografia não se dão bem né? *${parecido[0]}* 🤣`,
                `Isso aí é comando ou xingamento em outra língua? É *${parecido[0]}*`,
                `Errou por pouco, campeão do quase. *${parecido[0]}* 😅`,
                `"${digitado}" kkkkk vou fingir que não vi. É *${parecido[0]}*`,
                `Digita devagar que sai: *${parecido[0]}* 🐢`,
                `Teu dedo tem vida própria? É *${parecido[0]}* 😂`,
                `Nem tentando eu erro assim. *${parecido[0]}* 💀`,
                `O comando *${parecido[0]}* olhando você digitar "${digitado}": 🤡`,
                `Foi o autocorretor, né? Sei. É *${parecido[0]}* 🤣`,
                `Kkkkkk clássico. É *${parecido[0]}*, tenta de novo`,
                `Você chegou perto o suficiente pra eu entender. *${parecido[0]}* 😌`,
                `Isso aí merece um prêmio de digitação criativa. É *${parecido[0]}* 🏆`,
              ][Math.floor(Math.random() * 30)]
            : [
                `Kkkkk "${rawText}" não existe, inventou comando agora? Manda "menu 😂`,
                `"${rawText}"? Isso aí nem no meu dicionário tem. "menu, vai 🤣`,
                `Inventou comando novo e não me avisou? Manda "menu 💀`,
                `Esse aí eu não conheço não. "menu pra ver os de verdade 😅`,
                `"${rawText}" kkkkk tá sonhando acordado? "menu`,
                `Comando secreto? Não tem. "menu, campeão 😂`,
                `Isso é comando ou código de GTA? "menu 🤣`,
                `Nem eu, que sou o bot, conheço "${rawText}". "menu`,
                `Kkkkk criativo, mas não existe. "menu 💀`,
                `"${rawText}"... vou anotar pra nunca criar. "menu 😅`,
                `Você tá em outro bot? Aqui é "menu`,
                `Esse comando mora só na sua cabeça. "menu 😂`,
                `Aham, "${rawText}", confia. "menu pra realidade 🤣`,
                `Não. Simplesmente não. "menu`,
                `Kkkkkk o que foi isso? "menu, pelo amor 💀`,
              ][Math.floor(Math.random() * 15)];
          await sock.sendMessage(jid, { text: zoada }, { quoted: msg });
          continue;
        }

        const quoted = quotedMedia(msg);
        const faudioMsg = (m.videoMessage && caption.startsWith(PREFIXO)) ? msg
          : (text.startsWith(PREFIXO) && quoted?.message?.videoMessage) ? quoted : null;
        if (faudioMsg) {
          await sock.sendMessage(jid, { react: { text: '💅🏼', key: msg.key } });
          enqueueSticker(sock, jid, msg, async () => {
          const input = await saveMedia(faudioMsg, sock, 'mp4');
          const stickerOut = path.join(TMP, `${Date.now()}-figaudio.webp`);
          const audioOut = path.join(TMP, `${Date.now()}-figaudio.ogg`);
          await videoToSoundSticker(input, stickerOut, audioOut, MAX_SEGUNDOS, msg.pushName || '');
          await sock.sendMessage(jid, {
            sticker: await fs.readFile(stickerOut),
            sound: { url: audioOut },
          }, { quoted: msg });
          await fs.rm(input, { force: true });
          await fs.rm(stickerOut, { force: true });
          await fs.rm(audioOut, { force: true });
          });
          continue;
        }

        // Figurinha normal: imagem/vídeo com legenda !sticker
        const stickerMsg = ((m.imageMessage || m.videoMessage) && caption.startsWith(PREFIXO_STICKER) && !caption.startsWith(PREFIXO)) ? msg
          : (text === PREFIXO_STICKER && (quoted?.message?.imageMessage || quoted?.message?.videoMessage)) ? quoted : null;
        if (stickerMsg) {
          await sock.sendMessage(jid, { react: { text: '💅🏼', key: msg.key } });
          enqueueSticker(sock, jid, msg, async () => {
          const isVideo = Boolean(stickerMsg.message.videoMessage);
          const input = await saveMedia(stickerMsg, sock, isVideo ? 'mp4' : 'jpg');
          const out = input.replace(/\.(mp4|jpg)$/, '.webp');
          await mediaToSticker(input, out, isVideo, msg.pushName || '');
          await sock.sendMessage(jid, { sticker: await fs.readFile(out) });
          await fs.rm(input, { force: true }); await fs.rm(out, { force: true });
          });
        }
      } catch (err) {
        console.error('Erro ao processar mensagem:', err.message);
      }
    }
  });
}

const port = process.env.PORT || 3000;
http.createServer((req, res) => { if (req.url === '/ping') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; } if (handleXadrezHttp(req, res)) return; if (handleCerebroHttp(req, res)) return; res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); }).listen(port);
setInterval(() => { fetch('https://bot-figurinha-audio.onrender.com/ping').catch(() => {}); }, 4 * 60 * 1000);
start();
