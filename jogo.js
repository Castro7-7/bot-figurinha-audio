// Mecânicas do grupo: moedas, loja, duelo, missões, roubo, caixa surpresa, casamento
import { nivelDe } from './xp.js';
import sharp from 'sharp';

const pendentes = new Map(); // grupo:alvo -> { tipo, de, valor, nomeDe }

// Sem resposta em 5 minutos, o convite expira e o bot zoa
function expiraPendente(sock, jid, alvo, tipo) {
  setTimeout(async () => {
    const p = pendentes.get(`${jid}:${alvo}`);
    if (!p || p.tipo !== tipo) return;
    pendentes.delete(`${jid}:${alvo}`);
    const texto = tipo === 'duelo' ? `⏰ @${alvo.split('@')[0]} ignorou o duelo. Medo bateu forte.`
      : tipo === 'aposta' ? `⏰ @${alvo.split('@')[0]} ignorou a aposta. Fugiu sem nem recusar.`
      : `⏰ @${alvo.split('@')[0]} ignorou o pedido de casamento. Silêncio também é resposta.`;
    await sock.sendMessage(jid, { text: texto, mentions: [alvo] }).catch(() => {});
  }, 5 * 60 * 1000);
}
const roubos = new Map(); // grupo:user -> timestamp
const caixas = new Map(); // grupo -> { premio }
const ultimaCaixaEstado = new Map(); // grupo -> { estado: 'pega'|'expirada', nome, premio }
const vitrines = new Map(); // grupo:user -> chave da foto da loja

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
    text: `🎁 *CAIXA SURPRESA!* Quem mandar *"pegar* primeiro leva ${premio} moedas!`,
  }).catch(() => {});
  setTimeout(() => {
    if (caixas.delete(groupJid)) ultimaCaixaEstado.set(groupJid, { estado: 'expirada', premio });
  }, 10 * 60 * 1000);
}

export function iniciaTimerCaixa(sock, xpColRef, silenciados) {
  if (timerCaixa) clearInterval(timerCaixa);
  timerCaixa = setInterval(async () => {
    const xpCol = xpColRef();
    if (!xpCol) return;
    const grupos = await xpCol.distinct('groupJid').catch(() => []);
    for (const groupJid of grupos) {
      if (caixas.has(groupJid) || silenciados?.has(groupJid)) continue;
      // mínimo de 2 horas entre caixas no mesmo grupo
      if (Date.now() - (ultimaCaixa.get(groupJid) || 0) < 6 * 3600000) continue;
      // barra enche sozinha com o tempo: +6 a cada 10 minutos
      const barra = Math.min(100, (barraCaixa.get(groupJid) || 0) + 1);
      barraCaixa.set(groupJid, barra);
      // chance de soltar = barra% a cada checagem de 10 min
      if (Math.random() * 100 < barra) await soltaCaixa(sock, groupJid);
    }
  }, 10 * 60 * 1000);
}

function iconeSvg(n, cx, cy, cor) {
  if (n === '1') return `<polygon points="${cx - 34},${cy + 22} ${cx - 34},${cy - 18} ${cx - 12},${cy + 2} ${cx},${cy - 30} ${cx + 12},${cy + 2} ${cx + 34},${cy - 18} ${cx + 34},${cy + 22}" fill="${cor}" filter="url(#glow)"/><rect x="${cx - 34}" y="${cy + 26}" width="68" height="10" rx="5" fill="${cor}"/>`;
  if (n === '2') return `<rect x="${cx - 30}" y="${cy - 8}" width="60" height="42" rx="6" fill="${cor}" filter="url(#glow)"/><rect x="${cx - 36}" y="${cy - 26}" width="72" height="18" rx="6" fill="${cor}"/><rect x="${cx - 6}" y="${cy - 26}" width="12" height="60" fill="#0a0a12" opacity="0.55"/>`;
  if (n === '3') return `<polygon points="${cx},${cy - 36} ${cx + 28},${cy - 2} ${cx + 12},${cy - 2} ${cx + 12},${cy + 34} ${cx - 12},${cy + 34} ${cx - 12},${cy - 2} ${cx - 28},${cy - 2}" fill="${cor}" filter="url(#glow)"/>`;
  return `<path d="M ${cx} ${cy - 38} L ${cx + 32} ${cy - 24} L ${cx + 32} ${cy + 8} Q ${cx + 32} ${cy + 34} ${cx} ${cy + 42} Q ${cx - 32} ${cy + 34} ${cx - 32} ${cy + 8} L ${cx - 32} ${cy - 24} Z" fill="${cor}" filter="url(#glow)"/><path d="M ${cx - 14} ${cy} L ${cx - 4} ${cy + 12} L ${cx + 16} ${cy - 14}" fill="none" stroke="#0a0a12" stroke-width="7" stroke-linecap="round"/>`;
}

async function vitrineLoja(moedas) {
  const itens = [
    { n: '1', emoji: '👑', nome: 'Título personalizado', desc: 'Aparece no seu perfil', preco: '500', cor: '#ffc93c' },
    { n: '2', emoji: '🎁', nome: 'Caixa misteriosa', desc: 'Pode vir de 10 a 500 moedas', preco: '100', cor: '#ff3c78' },
    { n: '3', emoji: '⬆️', nome: '+100 XP', desc: 'Sobe de nível mais rápido', preco: '200', cor: '#38b6ff' },
    { n: '4', emoji: '🛡️', nome: 'Escudo anti-roubo', desc: 'Protege suas moedas por 24h', preco: '300', cor: '#2ee59d' },
  ];
  let linhas = '';
  itens.forEach((it, i) => {
    const y = 190 + i * 150;
    linhas += `
    <rect x="50" y="${y}" width="900" height="130" rx="24" fill="#ffffff" opacity="0.13"/>
    <rect x="50" y="${y}" width="900" height="130" rx="24" fill="none" stroke="${it.cor}" stroke-width="3" opacity="0.9"/>
    <circle cx="115" cy="${y + 65}" r="38" fill="${it.cor}" filter="url(#glow)"/>
    <text x="115" y="${y + 79}" font-size="42" font-family="sans-serif" font-weight="bold" fill="#0a0a12" text-anchor="middle">${it.n}</text>
    ${iconeSvg(it.n, 205, y + 65, it.cor)}
    <text x="270" y="${y + 58}" font-size="38" font-family="sans-serif" font-weight="bold" fill="#ffffff">${it.nome}</text>
    <text x="270" y="${y + 98}" font-size="27" font-family="sans-serif" fill="#e8e8f5">${it.desc}</text>
    <rect x="730" y="${y + 28}" width="190" height="74" rx="20" fill="${it.cor}" filter="url(#glow)"/>
    <text x="825" y="${y + 68}" font-size="40" font-family="sans-serif" font-weight="bold" fill="#0a0a12" text-anchor="middle">${it.preco}</text>
    <text x="825" y="${y + 94}" font-size="19" font-family="sans-serif" font-weight="bold" fill="#0a0a12" text-anchor="middle">MOEDAS</text>`;
  });
  const svg = `<svg width="1000" height="880" xmlns="http://www.w3.org/2000/svg">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1c1030"/><stop offset="1" stop-color="#0a0616"/></linearGradient>
  <radialGradient id="halo" cx="0.5" cy="0.08" r="0.55"><stop offset="0" stop-color="#b45cff" stop-opacity="0.35"/><stop offset="1" stop-color="#b45cff" stop-opacity="0"/></radialGradient>
  <pattern id="tex" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="26" stroke="#ffffff" stroke-width="1" opacity="0.05"/></pattern>
  <filter id="glow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
  <rect width="1000" height="880" fill="url(#bg)"/><rect width="1000" height="880" fill="url(#tex)"/><rect width="1000" height="880" fill="url(#halo)"/>
  <rect x="30" y="30" width="940" height="820" rx="28" fill="none" stroke="#b45cff" stroke-width="4"/>
  <text x="500" y="92" font-size="62" font-family="sans-serif" font-weight="bold" fill="#ffffff" text-anchor="middle" filter="url(#glow)">LOJA DN</text>
  <text x="500" y="142" font-size="31" font-family="sans-serif" fill="#d5c5ff" text-anchor="middle">Você tem ${moedas} moedas · compre com "comprar + número</text>
  ${linhas}
  <text x="500" y="842" font-size="24" font-family="sans-serif" fill="#9a9ab0" text-anchor="middle">DN Castro Lab ☣️</text>
  </svg>`;
  return sharp(Buffer.from(svg), { density: 144 }).png().toBuffer();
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
  const meuDoc = await doc().catch(() => null);
  if (meuDoc?.banJogo) { await send('Você tá banido do jogo 🚫 Fala com o dono.'); return true; }

  if (text === '"loja') {
    const d = await doc();
    const img = await vitrineLoja(d?.moedas || 0);
    const enviada = await sock.sendMessage(jid, { image: img, caption: '🛒 *COMO COMPRAR*\nManda o número do item: "comprar 2\n👑 Título personalizado (item 1): "comprar 1 SEU TITULO\nEXEMPLO: "comprar 1 Rei da Resenha\n🪙 Sem moedas? Fala no grupo que ganha.' }, { quoted: msg });
    const chave = `${jid}:${userJid}`;
    const anterior = vitrines.get(chave);
    if (anterior) await sock.sendMessage(jid, { delete: anterior }).catch(() => {});
    vitrines.set(chave, enviada.key);
    // Registrado no banco: apaga em 5 minutos mesmo se o servidor reiniciar
    await xpCol.updateOne({ groupJid: jid, userJid },
      { $set: { lojaKey: enviada.key, lojaEm: Date.now() } }, { upsert: true })
      .then(() => console.log('loja registrada pra apagar:', jid))
      .catch((e) => console.error('loja registro:', e.message));
    // Reserva: apaga em 5 minutos mesmo sem a varredura
    setTimeout(async () => {
      vitrines.delete(chave);
      await sock.sendMessage(jid, { delete: enviada.key })
        .then(() => console.log('foto da loja apagada (reserva)'))
        .catch((e) => console.error('apagar loja:', e.message));
    }, 5 * 60 * 1000);
    return true;
  }

  if (text.startsWith('"comprar')) {
    const chaveVitrine = `${jid}:${userJid}`;
    const fotoLoja = vitrines.get(chaveVitrine);
    if (fotoLoja) {
      vitrines.delete(chaveVitrine);
      await sock.sendMessage(jid, { delete: fotoLoja }).catch(() => {});
    }
    const d = await doc();
    const moedas = d?.moedas || 0;
    if (text.startsWith('"comprar titulo') || text.startsWith('"comprar 1')) {
      const titulo = rawText.replace(/^\"comprar (titulo|1)\s*/i, '').trim().slice(0, 30);
      if (!titulo) { await send('Manda assim: "comprar titulo Rei da Resenha'); return true; }
      if (moedas < 500) { await send(`Kkkkk pobre. Título custa 500, você tem ${moedas} 🪙`); return true; }
      await xpCol.updateOne({ groupJid: jid, userJid }, { $inc: { moedas: -500 }, $set: { titulo } }, { upsert: true });
      await send(`👑 Título comprado: *${titulo}*. Aparece no seu /perfil.`);
      return true;
    }
    if (text === '"comprar caixa' || text === '"comprar 2') {
      if (moedas < 100) { await send(`Caixa custa 100, você tem ${moedas} 🪙`); return true; }
      const premio = Math.random() < 0.08 ? 110 + Math.floor(Math.random() * 391) : 5 + Math.floor(Math.random() * 91);
      await xpCol.updateOne({ groupJid: jid, userJid }, { $inc: { moedas: premio - 100 } }, { upsert: true });
      await send(premio >= 100 ? `🎁 Abriu a caixa e veio *${premio} moedas*! Lucrou ${premio - 100} 🤑` : `🎁 Veio só ${premio} moedas... perdeu ${100 - premio}. Casa sempre vence 😂`);
      return true;
    }
    if (text === '"comprar xp' || text === '"comprar 3') {
      if (moedas < 200) { await send(`XP custa 200, você tem ${moedas} 🪙`); return true; }
      await xpCol.updateOne({ groupJid: jid, userJid }, { $inc: { moedas: -200, xp: 100 } }, { upsert: true });
      await send('⬆️ +100 XP comprado!');
      return true;
    }
    if (text === '"comprar 4' || text === '"comprar escudo') {
      if (moedas < 300) { await send(`Escudo custa 300, você tem ${moedas} 🪙`); return true; }
      await xpCol.updateOne({ groupJid: jid, userJid }, { $inc: { moedas: -300 }, $set: { escudoAte: Date.now() + 24 * 3600000 } }, { upsert: true });
      await send('🛡️ Escudo ativado por 24 horas. Ninguém rouba suas moedas.');
      return true;
    }
    await send('Item não existe. Manda "loja e escolhe direito 😂');
    return true;
  }

  if (text === '"missoes' || text === '"missões') {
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

  if (text === '"pegar') {
    const caixa = caixas.get(jid);
    if (!caixa) {
      const ultima = ultimaCaixaEstado.get(jid);
      if (ultima?.estado === 'pega') await send(`Chegou tarde 😂 *${ultima.nome}* já pegou a caixa de ${ultima.premio} moedas.`);
      else if (ultima?.estado === 'expirada') await send(`Não deu tempo 😂 A caixa de ${ultima.premio} moedas expirou. Tenta na próxima.`);
      else await send('Kkkkk pegar o quê? Não tem caixa nenhuma 😂');
      return true;
    }
    caixas.delete(jid);
    ultimaCaixaEstado.set(jid, { estado: 'pega', nome, premio: caixa.premio });
    await xpCol.updateOne({ groupJid: jid, userJid }, { $inc: { moedas: caixa.premio } }, { upsert: true });
    await send(`🎁 *${nome}* pegou a caixa e levou ${caixa.premio} moedas! 🤑`);
    return true;
  }

  if (text.startsWith('"duelo')) {
    const alvo = mencionado(msg);
    const valor = parseInt((rawText.trim().split(/\s+/).pop() || '').replace(/\D/g, ''), 10) || 50;
    if (!alvo) { await send('Manda assim: "duelo @pessoa 100'); return true; }
    if (alvo === userJid) { await send('Duelar consigo mesmo? Procura ajuda 😂'); return true; }
    const d = await doc();
    if ((d?.moedas || 0) < valor) { await send(`Você só tem ${d?.moedas || 0} moedas, não cobre a aposta de ${valor} 😂`); return true; }
    pendentes.set(`${jid}:${alvo}`, { tipo: 'duelo', de: userJid, valor, nomeDe: nome });
    expiraPendente(sock, jid, alvo, 'duelo');
    await sock.sendMessage(jid, {
      text: `⚔️ *${nome}* desafiou @${alvo.split('@')[0]} pra um duelo valendo ${valor} moedas! Manda *"aceitar* pra lutar ou *"recusar* pra correr.`,
      mentions: [alvo],
    });
    return true;
  }

  if (text.startsWith('"apostar')) {
    const alvo = mencionado(msg);
    const valor = parseInt((rawText.trim().split(/\s+/).pop() || '').replace(/\D/g, ''), 10) || 50;
    if (!alvo) { await send('Manda assim: "apostar @pessoa 100'); return true; }
    if (alvo === userJid) { await send('Apostar contra si mesmo? Você ganha e perde ao mesmo tempo 😂'); return true; }
    const d = await doc();
    if ((d?.moedas || 0) < valor) { await send(`Você só tem ${d?.moedas || 0} moedas, não cobre a aposta de ${valor} 😂`); return true; }
    pendentes.set(`${jid}:${alvo}`, { tipo: 'aposta', de: userJid, valor, nomeDe: nome });
    expiraPendente(sock, jid, alvo, 'aposta');
    await sock.sendMessage(jid, {
      text: `🪙 *${nome}* chamou @${alvo.split('@')[0]} pra apostar ${valor} moedas no cara ou coroa! Manda *"aceitar* pra apostar ou *"recusar* pra correr.`,
      mentions: [alvo],
    });
    return true;
  }

  if (text.startsWith('"casar')) {
    const alvo = mencionado(msg);
    if (!alvo) { await send('Manda assim: "casar @pessoa'); return true; }
    const d = await doc();
    if (d?.casadoCom) { await send('Kkkkk já é casado, quer trair? "divorciar primeiro 😂'); return true; }
    pendentes.set(`${jid}:${alvo}`, { tipo: 'casamento', de: userJid, nomeDe: nome });
    expiraPendente(sock, jid, alvo, 'casamento');
    await sock.sendMessage(jid, {
      text: `💍 *${nome}* pediu @${alvo.split('@')[0]} em casamento! Manda *"aceitar* ou *"recusar*.`,
      mentions: [alvo],
    });
    return true;
  }

  if (text === '"divorciar') {
    const d = await doc();
    if (!d?.casadoCom) { await send('Divorciar de quem? Você é solteiro 😂'); return true; }
    await xpCol.updateOne({ groupJid: jid, userJid }, { $unset: { casadoCom: '' } });
    await xpCol.updateOne({ groupJid: jid, userJid: d.casadoCom }, { $unset: { casadoCom: '' } });
    await send(`💔 *${nome}* se divorciou. Liberdade cantou.`);
    return true;
  }

  if (text === '"aceitar' || text === '"recusar') {
    const p = pendentes.get(`${jid}:${userJid}`);
    if (!p) { await send('Aceitar o quê? Ninguém te chamou pra nada 😂'); return true; }
    pendentes.delete(`${jid}:${userJid}`);
    if (text === '"recusar') {
      await send(p.tipo === 'duelo' ? `🐔 *${nome}* correu do duelo. Vergonha.` : p.tipo === 'aposta' ? `🐔 *${nome}* correu da aposta. Medo de perder, né.` : `💔 *${nome}* recusou o pedido. F no chat.`);
      return true;
    }
    if (p.tipo === 'casamento') {
      await xpCol.updateOne({ groupJid: jid, userJid }, { $set: { casadoCom: p.de } }, { upsert: true });
      await xpCol.updateOne({ groupJid: jid, userJid: p.de }, { $set: { casadoCom: userJid } }, { upsert: true });
      await send(`💒 *${p.nomeDe}* e *${nome}* estão casados! Que dure até o próximo "divorciar 🎉`);
      return true;
    }
    if (p.tipo === 'aposta') {
      const [d1, d2] = await Promise.all([xpCol.findOne({ groupJid: jid, userJid: p.de }), doc()]);
      if ((d1?.moedas || 0) < p.valor || (d2?.moedas || 0) < p.valor) {
        await send('Alguém não tem moeda suficiente mais. Aposta cancelada.');
        return true;
      }
      const cara = Math.random() < 0.5;
      const vencedor = cara ? p.de : userJid;
      const perdedor = cara ? userJid : p.de;
      const nomeVencedor = cara ? p.nomeDe : nome;
      await xpCol.updateOne({ groupJid: jid, userJid: vencedor }, { $inc: { moedas: p.valor } }, { upsert: true });
      await xpCol.updateOne({ groupJid: jid, userJid: perdedor }, { $inc: { moedas: -p.valor } }, { upsert: true });
      await send(`🪙 A moeda girou... deu *${cara ? 'CARA' : 'COROA'}*! *${nomeVencedor}* levou ${p.valor} moedas! 🏆`);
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

  if (text.startsWith('"roubar')) {
    const alvo = mencionado(msg);
    if (!alvo) { await send('Manda assim: "roubar @pessoa'); return true; }
    const key = `${jid}:${userJid}`;
    if (Date.now() - (roubos.get(key) || 0) < 3600000) { await send('Calma, ladrão. Só pode roubar 1 vez por hora.'); return true; }
    roubos.set(key, Date.now());
    const vitima = await xpCol.findOne({ groupJid: jid, userJid: alvo });
    if (!vitima?.moedas) { await send('Roubar pobre é feio. Essa pessoa não tem moeda 😂'); return true; }
    if (vitima.escudoAte && vitima.escudoAte > Date.now()) { await send('🛡️ Essa pessoa tá com escudo anti-roubo. Roubo falhou 😂'); return true; }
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
