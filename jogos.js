// Jogos do DN BOT — DN Castro Lab ☣️
import { criarSalaXadrez } from './xadrez.js';
const sorteia = (arr) => arr[Math.floor(Math.random() * arr.length)];
const PALAVRAS = ['banana', 'computador', 'futebol', 'churrasco', 'bicicleta', 'cachorro', 'guitarra', 'praia', 'escola', 'chocolate', 'telefone', 'janela', 'montanha', 'pipoca', 'carro', 'viagem', 'musica', 'amizade', 'verao', 'inverno', 'abacaxi', 'elefante', 'girafa', 'tigre', 'oceano', 'estrela', 'lua', 'sol', 'rio', 'floresta'];
const BANDEIRAS = [['🇧🇷', 'brasil'], ['🇦🇷', 'argentina'], ['🇺🇸', 'estados unidos'], ['🇯🇵', 'japao'], ['🇫🇷', 'franca'], ['🇮🇹', 'italia'], ['🇪🇸', 'espanha'], ['🇵🇹', 'portugal'], ['🇩🇪', 'alemanha'], ['🇬🇧', 'reino unido'], ['🇲🇽', 'mexico'], ['🇨🇦', 'canada'], ['🇦🇺', 'australia'], ['🇰🇷', 'coreia do sul'], ['🇨🇳', 'china'], ['🇮🇳', 'india'], ['🇷🇺', 'russia'], ['🇿🇦', 'africa do sul'], ['🇨🇱', 'chile'], ['🇨🇴', 'colombia']];
const semAcento = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const jogos = new Map(); // grupo -> { tipo, ... }
const pontos = new Map(); // grupo:user -> n
function pontua(jid, user) {
  const chave = jid + ':' + user;
  pontos.set(chave, (pontos.get(chave) || 0) + 1);
}
export async function handleJogos(sock, msg, jid, textoBruto, helpers) {
  const { isGroup, xpCol } = helpers;
  const cmd = textoBruto.trim();
  const lower = cmd.toLowerCase();
  const arg = cmd.replace(/^"\S+\s*/, '').trim();
  const nome = msg.pushName || 'Alguém';
  const user = msg.key.participant || jid;
  const send = (t, mentions) => sock.sendMessage(jid, { text: t, mentions }, { quoted: msg });
  // Jogos solo funcionam no privado também; os de grupo seguem no grupo
  if (!isGroup && !['"matematica', '"matemática', '"forca', '"anagrama', '"bandeira', '"ppt', '"parar'].some((c) => lower.startsWith(c)) && !jogo) return false;
  const jogo = jogos.get(jid);

  // Respostas dos jogos ativos (mensagem comum)
  if (jogo && !lower.startsWith('"')) {
    const resposta = semAcento(cmd);
    if (jogo.tipo === 'forca' && resposta.length === 1) {
      if (jogo.tentadas.includes(resposta)) return false;
      jogo.tentadas.push(resposta);
      if (!jogo.palavra.includes(resposta)) jogo.erros++;
      const mostrada = jogo.palavra.split('').map((l) => jogo.tentadas.includes(l) ? l.toUpperCase() : '_').join(' ');
      if (!mostrada.includes('_')) {
        jogos.delete(jid); pontua(jid, user);
        await send(`🎉 *${nome}* completou a forca: *${jogo.palavra.toUpperCase()}*! +1 ponto`);
      } else if (jogo.erros >= 6) {
        jogos.delete(jid);
        await send(`💀 Enforcado! A palavra era *${jogo.palavra.toUpperCase()}*.`);
      } else {
        await send(`🪢 ${mostrada}\nErros: ${jogo.erros}/6 · Letras: ${jogo.tentadas.join(', ')}`);
      }
      return true;
    }
    if (jogo.tipo === 'anagrama' && resposta === jogo.palavra) {
      jogos.delete(jid); pontua(jid, user);
      await send(`🎉 *${nome}* desembaralhou: *${jogo.palavra.toUpperCase()}*! +1 ponto`);
      return true;
    }
    if (jogo.tipo === 'bandeira' && resposta === jogo.pais) {
      jogos.delete(jid); pontua(jid, user);
      await send(`🎉 *${nome}* acertou: *${jogo.pais.toUpperCase()}*! +1 ponto`);
      return true;
    }
    if (jogo.tipo === 'matematica' && Number(resposta) === jogo.resultado) {
      jogos.delete(jid); pontua(jid, user);
      await send(`⚡ *${nome}* foi o mais rápido: *${jogo.resultado}*! +1 ponto`);
      return true;
    }
    if (jogo.tipo === 'velha' && /^[1-9]$/.test(resposta) && user === jogo.vez) {
      const pos = Number(resposta) - 1;
      if (jogo.tab[pos]) return false;
      jogo.tab[pos] = jogo.simbolo[user];
      const tabuleiro = [0, 3, 6].map((i) => jogo.tab.slice(i, i + 3).map((c) => c || '⬜').join('')).join('\n');
      const linhas = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
      const venceu = linhas.some((l) => l.every((i) => jogo.tab[i] === jogo.simbolo[user]));
      if (venceu) {
        jogos.delete(jid); pontua(jid, user);
        await send(`${tabuleiro}\n\n🏆 *${nome}* venceu o jogo da velha! +1 ponto`);
      } else if (jogo.tab.every(Boolean)) {
        jogos.delete(jid);
        await send(`${tabuleiro}\n\n🤝 Deu velha! Empate.`);
      } else {
        jogo.vez = jogo.jogadores.find((j) => j !== user);
        await send(`${tabuleiro}\n\nVez de @${jogo.vez.split('@')[0]} (${jogo.simbolo[jogo.vez]}), manda um número de 1 a 9.`, [jogo.vez]);
      }
      return true;
    }
    return false;
  }

  if (lower === '"parar') {
    if (jogo) { jogos.delete(jid); await send('🛑 Jogo encerrado.'); }
    else await send('Nenhum jogo rolando.');
    return true;
  }
  if (lower === '"rankjogos') {
    const lista = [...pontos.entries()].filter(([k]) => k.startsWith(jid + ':'))
      .sort((a, b) => b[1] - a[1]).slice(0, 10);
    if (!lista.length) { await send('Ninguém pontuou ainda. Manda "forca, "quiz ou "matematica!'); return true; }
    const linhas = lista.map(([k, n], i) => `${i + 1}. @${k.split(':')[1].split('@')[0]} — ${n} ponto(s)`);
    await send('🏆 *Rank dos jogos*\n\n' + linhas.join('\n'), lista.map(([k]) => k.split(':')[1]));
    return true;
  }

  if (lower.startsWith('"xadrez')) {
    const mencionados = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
    if (!mencionados.length) { await send('Marca quem você quer enfrentar: "xadrez @pessoa (ou "xadrez apostado 100 @pessoa)'); return true; }
    const minutosMatch = lower.match(/\b(3|5|10|15)\s*min/);
    const minutos = minutosMatch ? Number(minutosMatch[1]) : 10;
    let aposta = 0;
    if (lower.includes('apostado')) {
      aposta = parseInt((lower.match(/apostado\s+(\d+)/) || [])[1] || '0', 10);
      if (!aposta) { await send('Manda assim: "xadrez apostado 100 @pessoa'); return true; }
      if (!xpCol) { await send('Banco de moedas indisponível agora.'); return true; }
      const d1 = await xpCol.findOne({ groupJid: jid, userJid: user });
      const d2 = await xpCol.findOne({ groupJid: jid, userJid: mencionados[0] });
      if ((d1?.moedas || 0) < aposta) { await send(`Você não tem ${aposta} moedas. Seu saldo: ${d1?.moedas || 0}.`); return true; }
      if ((d2?.moedas || 0) < aposta) { await send(`@${mencionados[0].split('@')[0]} não tem ${aposta} moedas pra cobrir a aposta.`, mencionados); return true; }
      await xpCol.updateOne({ groupJid: jid, userJid: user }, { $inc: { moedas: -aposta } });
      await xpCol.updateOne({ groupJid: jid, userJid: mencionados[0] }, { $inc: { moedas: -aposta } });
    }
    const { sala, chave1, chave2 } = criarSalaXadrez(msg.pushName || 'Jogador 1', '@' + mencionados[0].split('@')[0],
      { minutos, aposta, grupoJid: jid, user1: user, user2: mencionados[0] });
    const link = `https://bot-figurinha-audio.onrender.com/xadrez?sala=${sala}`;
    await sock.sendMessage(user, { text: '♟️ Seu código de jogador de xadrez (BRANCAS), abre o link do grupo e digita ele. Não compartilha:' }).catch(() => {});
    await sock.sendMessage(user, { text: chave1 }).catch(() => {});
    await sock.sendMessage(mencionados[0], { text: '♟️ Seu código de jogador de xadrez (PRETAS), abre o link do grupo e digita ele. Não compartilha:' }).catch(() => {});
    await sock.sendMessage(mencionados[0], { text: chave2 }).catch(() => {});
    await sock.sendMessage(jid, {
      text: `♟️ *DESAFIO DE XADREZ*${aposta ? ` — 💰 APOSTADO: ${aposta} moedas de cada um, vencedor leva ${aposta * 2}` : ''}\n\n@${mencionados[0].split('@')[0]}, você foi desafiado!\n\n${link}\n\nOs dois jogadores receberam o código no privado. O resto do grupo pode abrir o link e assistir. ${minutos} minutos pra cada um, relógio só anda quando os dois entrarem.`,
      mentions: mencionados,
    }, { quoted: msg });
    return true;
  }
  if (lower.startsWith('"ppt')) {
    const escolha = semAcento(arg);
    const opcoes = ['pedra', 'papel', 'tesoura'];
    if (!opcoes.includes(escolha)) { await send('Manda: "ppt pedra, papel ou tesoura'); return true; }
    const bot = sorteia(opcoes);
    const emoji = { pedra: '🪨', papel: '📄', tesoura: '✂️' };
    const ganhou = (escolha === 'pedra' && bot === 'tesoura') || (escolha === 'papel' && bot === 'pedra') || (escolha === 'tesoura' && bot === 'papel');
    if (ganhou) pontua(jid, user);
    await send(`${emoji[escolha]} Você: ${escolha}\n${emoji[bot]} Bot: ${bot}\n\n${escolha === bot ? '🤝 Empate!' : ganhou ? '🎉 Você ganhou! +1 ponto' : '😂 Perdeu pro bot!'}`);
    return true;
  }
  if (jogo && ['"forca', '"anagrama', '"velha', '"bandeira', '"matematica', '"adedonha'].some((c) => lower.startsWith(c))) {
    await send(`Já tem um jogo de ${jogo.tipo} rolando. Termina ele ou manda "parar.`);
    return true;
  }
  if (lower === '"forca') {
    const palavra = sorteia(PALAVRAS);
    jogos.set(jid, { tipo: 'forca', palavra, tentadas: [], erros: 0 });
    await send(`🪢 *Jogo da forca*\n\n${palavra.split('').map(() => '_').join(' ')}\n\nMandem uma letra por vez. 6 erros e enforca!`);
    return true;
  }
  if (lower === '"anagrama') {
    const palavra = sorteia(PALAVRAS.filter((p) => p.length >= 5));
    const embaralhada = palavra.split('').sort(() => Math.random() - 0.5).join('').toUpperCase();
    jogos.set(jid, { tipo: 'anagrama', palavra });
    await send(`🔤 *Anagrama*\n\nDesembaralhe: *${embaralhada}*\n\nPrimeiro que acertar ganha ponto!`);
    return true;
  }
  if (lower === '"bandeira') {
    const [emoji, pais] = sorteia(BANDEIRAS);
    jogos.set(jid, { tipo: 'bandeira', pais });
    await send(`🏳️ *Que país é esse?*\n\n${emoji}\n\nPrimeiro que acertar ganha ponto!`);
    return true;
  }
  if (lower === '"matematica' || lower === '"matemática') {
    const a = 3 + Math.floor(Math.random() * 40);
    const b = 3 + Math.floor(Math.random() * 40);
    const op = sorteia(['+', '-', '×']);
    const resultado = op === '+' ? a + b : op === '-' ? a - b : a * b;
    jogos.set(jid, { tipo: 'matematica', resultado });
    await send(`🧮 *Conta rápida*\n\nQuanto é *${a} ${op} ${b}*?\n\nPrimeiro que acertar ganha ponto!`);
    return true;
  }
  if (lower.startsWith('"velha')) {
    const oponente = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
    if (!oponente) { await send('Marca o oponente: "velha @pessoa'); return true; }
    jogos.set(jid, {
      tipo: 'velha', tab: Array(9).fill(null),
      jogadores: [user, oponente], vez: user,
      simbolo: { [user]: '❌', [oponente]: '⭕' },
    });
    await send(`❌⭕ *Jogo da velha*\n\n@${user.split('@')[0]} (❌) contra @${oponente.split('@')[0]} (⭕)\n\nPosições:\n1️⃣2️⃣3️⃣\n4️⃣5️⃣6️⃣\n7️⃣8️⃣9️⃣\n\n@${user.split('@')[0]} começa, manda um número.`, [user, oponente]);
    return true;
  }
  if (lower === '"adedonha') {
    const letra = sorteia('ABCDEFGHILMNOPRSTV'.split(''));
    const temas = ['nome', 'animal', 'comida', 'cidade', 'objeto', 'profissão', 'fruta', 'cor', 'filme', 'marca'].sort(() => Math.random() - 0.5).slice(0, 3);
    await send(`✏️ *Adedonha*\n\nLetra: *${letra}*\nTemas: ${temas.join(', ')}\n\n60 segundos, valendo! ⏱️`);
    return true;
  }
  return false;
}
