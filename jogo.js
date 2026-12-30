// Mecânicas do grupo: moedas, loja, duelo, missões, roubo, caixa surpresa, casamento
import { nivelDe } from './xp.js';

const pendentes = new Map(); // grupo:alvo -> { tipo, de, valor, nomeDe }
const roubos = new Map(); // grupo:user -> timestamp
const caixas = new Map(); // grupo -> { premio }

// Barra de chance da caixa: enche com conversa e com o tempo, mesmo parado
const barraCaixa = new Map(); // grupo -> 0..100
const ultimaCaixa = new Map();
let timerCaixa = null;

export function alimentaBarraCaixa(groupJid) {
  barraCaixa.set(groupJid, Math.min(100, (barraCaixa.get(groupJid) || 0) + 2));
}

async function soltaCaixa(sock, groupJid) {
  const premio = 50 + Math.floor(Math.random() * 200);
  caixas.set(groupJid, { premio });
  barraCaixa.set(groupJid, 0);
  ultimaCaixa.set(groupJid, Date.now());
  await sock.sendMessage(groupJid, {
    text: `🎁 *CAIXA SURPRESA!* Quem mandar *#pegar* primeiro leva ${premio} moedas!`,
  }).catch(() => {});
  setTimeout(() => caixas.delete(groupJid), 10 * 60 * 1000);
}

export function iniciaTimerCaixa(sock, xpColRef) {
  if (timerCaixa) clearInterval(timerCaixa);
  timerCaixa = setInterval(async () => {
    const xpCol = xpColRef();
    if (!xpCol) return;
    const grupos = await xpCol.distinct('groupJid').catch(() => []);
    for (const groupJid of grupos) {
      if (caixas.has(groupJid)) continue;
      // mínimo de 2 horas entre caixas no mesmo grupo
      if (Date.now() - (ultimaCaixa.get(groupJid) || 0) < 2 * 3600000) continue;
      // barra enche sozinha com o tempo: +6 a cada 10 minutos
      const barra = Math.min(100, (barraCaixa.get(groupJid) || 0) + 6);
      barraCaixa.set(groupJid, barra);
      // chance de soltar = barra% a cada checagem de 10 min
      if (Math.random() * 100 < barra) await soltaCaixa(sock, groupJid);
    }
  }, 10 * 60 * 1000);
}

function mencionado(msg) {
  const ctx = msg.message?.extendedTextMessage?.contextInfo;
  return ctx?.mentionedJid?.[0] || null;
}

export async function handleJogo(sock, jid, msg, text, rawText, isGroup, xpCol) {
  if (!isGroup || !xpCol) return false;
  const userJid = msg.key.participant;
  const nome = msg.pushName || 'Alguém';
  const doc = () => xpCol.findOne({ groupJid: jid, userJid });
  const send = (t) => sock.sendMessage(jid, { text: t }, { quoted: msg });

  if (text === '#loja') {
    const d = await doc();
    await send(
      `🛒 *LOJA DN* — você tem ${d?.moedas || 0} moedas 🪙\n\n` +
      `1️⃣ *#comprar titulo* + texto — 500 🪙\nTítulo personalizado no seu perfil\n\n` +
      `2️⃣ *#comprar caixa* — 100 🪙\nCaixa misteriosa: pode vir de 10 a 500 moedas\n\n` +
      `3️⃣ *#comprar xp* — 200 🪙\n+100 XP na hora`,
    );
    return true;
  }

  if (text.startsWith('#comprar')) {
    const d = await doc();
    const moedas = d?.moedas || 0;
    if (text.startsWith('#comprar titulo')) {
      const titulo = rawText.replace(/^#comprar titulo\s*/i, '').trim().slice(0, 30);
      if (!titulo) { await send('Manda assim: #comprar titulo Rei da Resenha'); return true; }
      if (moedas < 500) { await send(`Kkkkk pobre. Título custa 500, você tem ${moedas} 🪙`); return true; }
      await xpCol.updateOne({ groupJid: jid, userJid }, { $inc: { moedas: -500 }, $set: { titulo } }, { upsert: true });
      await send(`👑 Título comprado: *${titulo}*. Aparece no seu #perfil.`);
      return true;
    }
    if (text === '#comprar caixa') {
      if (moedas < 100) { await send(`Caixa custa 100, você tem ${moedas} 🪙`); return true; }
      const premio = 10 + Math.floor(Math.random() * 491);
      await xpCol.updateOne({ groupJid: jid, userJid }, { $inc: { moedas: premio - 100 } }, { upsert: true });
      await send(premio >= 100 ? `🎁 Abriu a caixa e veio *${premio} moedas*! Lucrou ${premio - 100} 🤑` : `🎁 Veio só ${premio} moedas... perdeu ${100 - premio}. Casa sempre vence 😂`);
      return true;
    }
    if (text === '#comprar xp') {
      if (moedas < 200) { await send(`XP custa 200, você tem ${moedas} 🪙`); return true; }
      await xpCol.updateOne({ groupJid: jid, userJid }, { $inc: { moedas: -200, xp: 100 } }, { upsert: true });
      await send('⬆️ +100 XP comprado!');
      return true;
    }
    await send('Item não existe. Manda #loja e escolhe direito 😂');
    return true;
  }

  if (text === '#missoes' || text === '#missões') {
    const d = await doc();
    const hoje = new Date().toDateString();
    const msgsHoje = d?.missaoDia === hoje ? d.missaoMsgs || 0 : 0;
    await send(
      `🎯 *MISSÕES DE HOJE*\n\n` +
      `${msgsHoje >= 20 ? '✅' : '⬜'} Mandar 20 mensagens (${Math.min(msgsHoje, 20)}/20) — prêmio 100 🪙 + 50 XP\n` +
      `${d?.missaoFeita === hoje ? '\nPrêmio de hoje já resgatado. Amanhã tem mais.' : ''}`,
    );
    return true;
  }

  if (text === '#pegar') {
    const caixa = caixas.get(jid);
    if (!caixa) { await send('Kkkkk pegar o quê? Não tem caixa nenhuma 😂'); return true; }
    caixas.delete(jid);
    await xpCol.updateOne({ groupJid: jid, userJid }, { $inc: { moedas: caixa.premio } }, { upsert: true });
    await send(`🎁 *${nome}* pegou a caixa e levou ${caixa.premio} moedas! 🤑`);
    return true;
  }

  if (text.startsWith('#duelo')) {
    const alvo = mencionado(msg);
    const valor = parseInt(rawText.replace(/\D/g, ''), 10) || 50;
    if (!alvo) { await send('Manda assim: #duelo @pessoa 100'); return true; }
    if (alvo === userJid) { await send('Duelar consigo mesmo? Procura ajuda 😂'); return true; }
    const d = await doc();
    if ((d?.moedas || 0) < valor) { await send(`Você só tem ${d?.moedas || 0} moedas, não cobre a aposta de ${valor} 😂`); return true; }
    pendentes.set(`${jid}:${alvo}`, { tipo: 'duelo', de: userJid, valor, nomeDe: nome });
    await sock.sendMessage(jid, {
      text: `⚔️ *${nome}* desafiou @${alvo.split('@')[0]} pra um duelo valendo ${valor} moedas! Manda *#aceitar* pra lutar ou *#recusar* pra correr.`,
      mentions: [alvo],
    });
    return true;
  }

  if (text.startsWith('#casar')) {
    const alvo = mencionado(msg);
    if (!alvo) { await send('Manda assim: #casar @pessoa'); return true; }
    const d = await doc();
    if (d?.casadoCom) { await send('Kkkkk já é casado, quer trair? #divorciar primeiro 😂'); return true; }
    pendentes.set(`${jid}:${alvo}`, { tipo: 'casamento', de: userJid, nomeDe: nome });
    await sock.sendMessage(jid, {
      text: `💍 *${nome}* pediu @${alvo.split('@')[0]} em casamento! Manda *#aceitar* ou *#recusar*.`,
      mentions: [alvo],
    });
    return true;
  }

  if (text === '#divorciar') {
    const d = await doc();
    if (!d?.casadoCom) { await send('Divorciar de quem? Você é solteiro 😂'); return true; }
    await xpCol.updateOne({ groupJid: jid, userJid }, { $unset: { casadoCom: '' } });
    await xpCol.updateOne({ groupJid: jid, userJid: d.casadoCom }, { $unset: { casadoCom: '' } });
    await send(`💔 *${nome}* se divorciou. Liberdade cantou.`);
    return true;
  }

  if (text === '#aceitar' || text === '#recusar') {
    const p = pendentes.get(`${jid}:${userJid}`);
    if (!p) { await send('Aceitar o quê? Ninguém te chamou pra nada 😂'); return true; }
    pendentes.delete(`${jid}:${userJid}`);
    if (text === '#recusar') {
      await send(p.tipo === 'duelo' ? `🐔 *${nome}* correu do duelo. Vergonha.` : `💔 *${nome}* recusou o pedido. F no chat.`);
      return true;
    }
    if (p.tipo === 'casamento') {
      await xpCol.updateOne({ groupJid: jid, userJid }, { $set: { casadoCom: p.de } }, { upsert: true });
      await xpCol.updateOne({ groupJid: jid, userJid: p.de }, { $set: { casadoCom: userJid } }, { upsert: true });
      await send(`💒 *${p.nomeDe}* e *${nome}* estão casados! Que dure até o próximo #divorciar 🎉`);
      return true;
    }
    // Duelo: nível maior tem mais chance
    const [d1, d2] = await Promise.all([
      xpCol.findOne({ groupJid: jid, userJid: p.de }),
      doc(),
    ]);
    if ((d1?.moedas || 0) < p.valor || (d2?.moedas || 0) < p.valor) {
      await send('Alguém não tem moeda suficiente mais. Duelo cancelado.');
      return true;
    }
    const forca1 = 50 + nivelDe(d1?.xp || 0) * 2;
    const forca2 = 50 + nivelDe(d2?.xp || 0) * 2;
    const venceu1 = Math.random() * (forca1 + forca2) < forca1;
    const vencedor = venceu1 ? p.de : userJid;
    const perdedor = venceu1 ? userJid : p.de;
    const nomeVencedor = venceu1 ? p.nomeDe : nome;
    await xpCol.updateOne({ groupJid: jid, userJid: vencedor }, { $inc: { moedas: p.valor, duelosVencidos: 1 } }, { upsert: true });
    await xpCol.updateOne({ groupJid: jid, userJid: perdedor }, { $inc: { moedas: -p.valor } }, { upsert: true });
    await send(`⚔️ Duelo encerrado! *${nomeVencedor}* venceu e levou ${p.valor} moedas! 🏆`);
    return true;
  }

  if (text.startsWith('#roubar')) {
    const alvo = mencionado(msg);
    if (!alvo) { await send('Manda assim: #roubar @pessoa'); return true; }
    const key = `${jid}:${userJid}`;
    if (Date.now() - (roubos.get(key) || 0) < 3600000) { await send('Calma, ladrão. Só pode roubar 1 vez por hora.'); return true; }
    roubos.set(key, Date.now());
    const vitima = await xpCol.findOne({ groupJid: jid, userJid: alvo });
    if (!vitima?.moedas) { await send('Roubar pobre é feio. Essa pessoa não tem moeda 😂'); return true; }
    if (Math.random() < 0.4) {
      const roubo = Math.max(1, Math.floor(vitima.moedas * (0.1 + Math.random() * 0.1)));
      await xpCol.updateOne({ groupJid: jid, userJid: alvo }, { $inc: { moedas: -roubo } });
      await xpCol.updateOne({ groupJid: jid, userJid }, { $inc: { moedas: roubo } }, { upsert: true });
      await send(`🦹 *${nome}* roubou ${roubo} moedas de @${alvo.split('@')[0]}!`, );
    } else {
      const multa = 30;
      await xpCol.updateOne({ groupJid: jid, userJid }, { $inc: { moedas: -multa } }, { upsert: true });
      await send(`🚨 *${nome}* foi pego roubando e pagou ${multa} moedas de multa 😂`);
    }
    return true;
  }

  return false;
}
