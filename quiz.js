// Quiz do grupo: pergunta sorteada, primeira resposta certa ganha moedas
const PERGUNTAS = [
  ['Qual é a capital do Brasil?', ['brasília', 'brasilia']],
  ['Quantos lados tem um triângulo?', ['3', 'três', 'tres']],
  ['Qual planeta é conhecido como planeta vermelho?', ['marte']],
  ['Quantos minutos tem 2 horas?', ['120']],
  ['Quem pintou a Mona Lisa?', ['leonardo da vinci', 'da vinci']],
  ['Qual é o maior oceano do mundo?', ['pacífico', 'pacifico']],
  ['Quantos continentes existem?', ['7', 'sete']],
  ['Qual animal é conhecido como melhor amigo do homem?', ['cachorro', 'cão', 'cao']],
  ['Em que ano o Brasil foi descoberto pelos portugueses?', ['1500']],
  ['Qual é a fórmula química da água?', ['h2o']],
  ['Quantos jogadores um time de futebol tem em campo?', ['11', 'onze']],
  ['Qual é o maior país do mundo?', ['rússia', 'russia']],
  ['Quem escreveu Dom Casmurro?', ['machado de assis']],
  ['Qual gás as plantas absorvem do ar?', ['co2', 'gás carbônico', 'gas carbonico', 'dióxido de carbono']],
  ['Quantos dias tem um ano bissexto?', ['366']],
  ['Qual é a moeda do Japão?', ['iene', 'yen']],
  ['Qual órgão bombeia sangue pelo corpo?', ['coração', 'coracao']],
  ['Qual é o rio mais longo do Brasil?', ['amazonas']],
  ['Quantas cores tem o arco-íris?', ['7', 'sete']],
  ['Quem foi o primeiro presidente do Brasil?', ['deodoro da fonseca', 'deodoro']],
  ['Qual é o metal líquido em temperatura ambiente?', ['mercúrio', 'mercurio']],
  ['Quantos graus tem um ângulo reto?', ['90']],
  ['Qual país tem a maior população do mundo?', ['índia', 'india']],
  ['Em que continente fica o Egito?', ['áfrica', 'africa']],
  ['Qual é a velocidade da luz em km/s, aproximadamente?', ['300000', '300 mil', '300.000']],
  ['Quem inventou a lâmpada elétrica prática?', ['edison', 'thomas edison']],
  ['Qual bicho bota o maior ovo?', ['avestruz']],
  ['Quantos ossos tem o corpo humano adulto, aproximadamente?', ['206']],
  ['Qual é a capital da Argentina?', ['buenos aires']],
  ['Qual instrumento mede a temperatura?', ['termômetro', 'termometro']],
  ['Quem canta "Evidências"?', ['chitãozinho e xororó', 'chitaozinho e xororo', 'chitãozinho', 'xororó']],
  ['Quantos títulos mundiais tem a seleção brasileira de futebol?', ['5', 'cinco']],
  ['Qual é o nome do mascote do Sonic?', ['tails', 'miles tails']],
  ['Em que cidade fica a Torre Eiffel?', ['paris']],
  ['Qual é o maior mamífero do mundo?', ['baleia azul', 'baleia-azul']],
  ['Quantos segundos tem 5 minutos?', ['300']],
  ['Qual estado brasileiro tem a sigla PR?', ['paraná', 'parana']],
  ['Quem pintou o teto da Capela Sistina?', ['michelangelo']],
  ['Qual é o elemento químico de símbolo O?', ['oxigênio', 'oxigenio']],
  ['Quantas patas tem uma aranha?', ['8', 'oito']],
  ['Qual é a capital de Portugal?', ['lisboa']],
  ['Quem foi o autor de "Os Lusíadas"?', ['camões', 'camoes', 'luís de camões']],
  ['Qual planeta fica mais perto do Sol?', ['mercúrio', 'mercurio']],
  ['Quantos meses têm 31 dias?', ['7', 'sete']],
  ['Qual é o nome do rio que corta o Egito?', ['nilo']],
  ['Em que ano o homem pisou na Lua pela primeira vez?', ['1969']],
  ['Qual é a maior floresta tropical do mundo?', ['amazônia', 'amazonia']],
  ['Quem descobriu a penicilina?', ['fleming', 'alexander fleming']],
  ['Qual é o sobrenome do personagem Harry, de Hogwarts?', ['potter']],
  ['Quantas letras tem o alfabeto português?', ['26']],
];

const ativos = new Map(); // grupo -> { respostas, premio, expira }

export async function handleQuiz(sock, msg, jid, rawText, xpCol, userJid) {
  const text = rawText.trim().toLowerCase();

  if (text === '"quiz') {
    if (!jid.endsWith('@g.us')) {
      await sock.sendMessage(jid, { text: 'Quiz só funciona em grupo 😂' }, { quoted: msg });
      return true;
    }
    if (ativos.has(jid)) {
      await sock.sendMessage(jid, { text: 'Já tem um quiz rolando, responde esse primeiro 😂' }, { quoted: msg });
      return true;
    }
    // Pergunta gerada pela IA na hora: nunca repete. Banco fixo é só reserva.
    let pergunta, respostas;
    try {
      const temas = ['geografia', 'história do Brasil', 'ciência', 'futebol', 'música brasileira', 'cinema', 'animais', 'matemática fácil', 'cultura geral', 'tecnologia', 'comida', 'esportes'];
      const tema = temas[Math.floor(Math.random() * temas.length)];
      let res;
      for (const model of ['gemini-3.5-flash-lite', 'gemini-3.6-flash']) {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: `Crie UMA pergunta de quiz sobre ${tema}, nível fácil a médio, resposta curta de 1 a 3 palavras. Responda SOMENTE um JSON válido, sem markdown: {"pergunta":"...","respostas":["resposta principal","variação sem acento","outra variação aceitável"]}. Inclua variações com e sem acento e sinônimos óbvios. Número aleatório pra variar: ${Math.random()}` }] }] }),
        });
        if (res.ok || res.status !== 503) break;
        await new Promise((r) => setTimeout(r, 2000));
      }
      const data = await res.json();
      const txt = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
      const parsed = JSON.parse(txt.replace(/```json|```/g, '').trim());
      pergunta = parsed.pergunta;
      respostas = parsed.respostas.map((r) => String(r).toLowerCase().trim());
      if (!pergunta || !respostas.length) throw new Error('quiz IA inválido');
    } catch (e) {
      [pergunta, respostas] = PERGUNTAS[Math.floor(Math.random() * PERGUNTAS.length)];
    }
    const premio = 20 + Math.floor(Math.random() * 31); // 20 a 50
    ativos.set(jid, { respostas, premio, expira: Date.now() + 60000 });
    await sock.sendMessage(jid, {
      text: `🧠 *QUIZ DN*\n\n${pergunta}\n\nPrimeira resposta certa ganha *${premio} moedas* 🪙\nVocês têm 1 minuto!`,
    });
    setTimeout(async () => {
      const atual = ativos.get(jid);
      if (atual && atual.expira <= Date.now()) {
        ativos.delete(jid);
        await sock.sendMessage(jid, { text: `⏰ Tempo esgotado! A resposta era: *${respostas[0]}*. Ninguém ganhou as ${premio} moedas 😂` }).catch(() => {});
      }
    }, 61000);
    return true;
  }

  // Resposta a um quiz ativo
  const quiz = ativos.get(jid);
  if (quiz && jid.endsWith('@g.us') && !text.startsWith('"')) {
    const normaliza = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[.!?,]/g, '').trim();
    const limpo = normaliza(text);
    const acertou = quiz.respostas.some((r) => {
      const resp = normaliza(r);
      return limpo === resp || (resp.length > 2 && limpo.split(' ').includes(resp)) || limpo.includes(resp);
    });
    if (acertou) {
      ativos.delete(jid);
      if (xpCol) {
        await xpCol.updateOne({ groupJid: jid, userJid },
          { $inc: { moedas: quiz.premio }, $set: { name: msg.pushName || '' } }, { upsert: true }).catch(() => {});
      }
      await sock.sendMessage(jid, { react: { text: '🏆', key: msg.key } }).catch(() => {});
      await sock.sendMessage(jid, { text: `🏆 Acertou! +${quiz.premio} moedas 🪙 Cérebro funcionando hoje, hein 😂` }, { quoted: msg });
      return true;
    }
  }
  return false;
}
