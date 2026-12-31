// Brincadeiras do DN BOT — DN Castro Lab ☣️
const sorteia = (arr) => arr[Math.floor(Math.random() * arr.length)];
const hoje = () => new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
function hashDe(texto) { let h = 0; for (const ch of texto) h = (h * 31 + ch.charCodeAt(0)) % 100000; return h; }
const MEDIDORES = {
  gado: '🐂', corno: '🐂', rico: '💰', pobre: '🪙', lindo: '😍', feio: '👹',
  inteligente: '🧠', burro: '🫏', forte: '💪', preguiçoso: '🦥', sortudo: '🍀',
  azarado: '💀', gay: '🌈', macho: '🦍', fofinho: '🧸', malvado: '😈',
};
const INTERACOES = {
  beijar: ['💋', 'beijou'], abraçar: ['🤗', 'abraçou'], abracar: ['🤗', 'abraçou'],
  tapa: ['👋', 'deu um tapa em'], soco: ['👊', 'deu um soco em'],
  chutar: ['🦶', 'chutou'], morder: ['🦷', 'mordeu'], lamber: ['👅', 'lambeu'],
  cafuné: ['🫳', 'fez cafuné em'], cafune: ['🫳', 'fez cafuné em'],
  dançar: ['💃', 'dançou com'], dancar: ['💃', 'dançou com'],
};
const contagens = new Map(); // grupo:acao:alvo -> n
const amigoSecreto = new Map(); // grupo -> { participantes:Set, sorteio:Map, aberto }
export async function handleBrincadeiras(sock, msg, jid, textoBruto, helpers) {
  const { askAI, isGroup } = helpers;
  const cmd = textoBruto.trim();
  const lower = cmd.toLowerCase();
  const arg = cmd.replace(/^"\S+\s*/, '').trim();
  const nome = msg.pushName || 'Alguém';
  const send = (t, mentions) => sock.sendMessage(jid, { text: t, mentions }, { quoted: msg });
  const mencionado = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
  const participantes = async () => {
    const meta = await sock.groupMetadata(jid).catch(() => null);
    return (meta?.participants || []).map((p) => p.id);
  };
  const ia = async (prompt, fallback) => {
    const r = await askAI(prompt, jid + ':dn' + Math.random()).catch(() => null);
    return r && !r.startsWith('ERRO') && r !== 'SEM_CHAVE' ? r : fallback;
  };

  if (lower === '"casal' && isGroup) {
    const lista = await participantes();
    if (lista.length < 2) return false;
    const h = hashDe(jid + hoje());
    const a = lista[h % lista.length];
    let b = lista[(h >> 3) % lista.length];
    if (b === a) b = lista[(h + 1) % lista.length];
    await send(`💘 *Casal do dia*\n\n@${a.split('@')[0]} ❤️ @${b.split('@')[0]}\n\nO destino escolheu, não reclama 😂`, [a, b]);
    return true;
  }
  if (lower.startsWith('"chance')) {
    const pct = Math.floor(Math.random() * 101);
    await send(`🎲 Chance ${arg ? `de ${arg}` : 'disso'}: *${pct}%*`);
    return true;
  }
  if (lower.startsWith('"pergunta')) {
    const respostas = ['Sim, com certeza.', 'Não. Nem tenta.', 'Provavelmente sim.', 'As chances são baixas.', 'Pergunta de novo depois.', 'Óbvio que sim.', 'Jamais.', 'Talvez. O destino tá indeciso.', 'Sim, mas vai dar trabalho.', 'Não, e você sabe disso.'];
    await send(`🎱 ${sorteia(respostas)}`);
    return true;
  }
  if (lower === '"piada') {
    await send(await ia('Conte UMA piada curta e ruim de propósito, estilo tiozão brasileiro, no máximo 3 frases. Só a piada.', 'Por que o livro de matemática se suicidou? Tinha muitos problemas.'));
    return true;
  }
  if (lower.startsWith('"cantada')) {
    const alvo = mencionado ? `@${mencionado.split('@')[0]}` : '';
    const texto = await ia('Crie UMA cantada engraçada e criativa em português, curta, sem ser vulgar. Só a cantada.', 'Você não é Wi-Fi, mas tô sentindo uma conexão forte aqui.');
    await send(`😏 ${alvo} ${texto}`, mencionado ? [mencionado] : undefined);
    return true;
  }
  if (lower === '"conselho') {
    await send('💡 ' + await ia('Dê UM conselho de vida curto, direto e um pouco ácido, em português. Só o conselho.', 'Não empresta dinheiro pra quem você quer manter como amigo.'));
    return true;
  }
  if (lower === '"fato') {
    await send('🤯 ' + await ia('Conte UM fato curioso verdadeiro e surpreendente, curto, em português. Só o fato.', 'Polvos têm três corações.'));
    return true;
  }
  if (lower === '"charada') {
    const texto = await ia('Crie UMA charada curta em português com a resposta escondida no final entre parênteses invertida, assim: (resposta: ...). Só a charada e a resposta escondida.', 'O que é, o que é: tem dentes mas não morde? (resposta: o pente)');
    await send('🤔 ' + texto);
    return true;
  }
  if (lower.startsWith('"escolher')) {
    const opcoes = arg.split(',').map((o) => o.trim()).filter(Boolean);
    if (opcoes.length < 2) { await send('Manda assim: "escolher pizza, sushi, hambúrguer'); return true; }
    await send(`🤔 Escolhi: *${sorteia(opcoes)}*`);
    return true;
  }
  if (lower.startsWith('"numero')) {
    const nums = arg.match(/\d+/g)?.map(Number) || [1, 100];
    const [min, max] = nums.length >= 2 ? [Math.min(...nums), Math.max(...nums)] : [1, nums[0]];
    await send(`🔢 ${min + Math.floor(Math.random() * (max - min + 1))}`);
    return true;
  }
  if (lower === '"eununca') {
    const texto = await ia('Crie UMA frase de "eu nunca" engraçada pra grupo de WhatsApp brasileiro, leve, sem vulgaridade pesada. Só a frase começando com "Eu nunca".', 'Eu nunca mandei mensagem pra pessoa errada.');
    await send('🍻 ' + texto + '\n\nQuem já fez, reage com 🍺');
    return true;
  }
  if (lower === '"vod' && isGroup) {
    const lista = await participantes();
    if (!lista.length) return false;
    const alvo = sorteia(lista);
    await send(`🍾 A garrafa girou e apontou pra @${alvo.split('@')[0]}! Verdade ou desafio?`, [alvo]);
    return true;
  }
  if (lower === '"medidores') {
    await send('📏 *Medidores*\n\n' + Object.keys(MEDIDORES).map((m) => `"${m} @pessoa`).join('\n'));
    return true;
  }
  const medidor = Object.keys(MEDIDORES).find((m) => lower === '"' + m || lower.startsWith('"' + m + ' '));
  if (medidor) {
    const alvoJid = mencionado || msg.key.participant || jid;
    const pct = hashDe(alvoJid + medidor + hoje()) % 101;
    const barra = '█'.repeat(Math.round(pct / 10)) + '░'.repeat(10 - Math.round(pct / 10));
    await send(`${MEDIDORES[medidor]} *Medidor de ${medidor}*\n\n@${alvoJid.split('@')[0]}\n${barra} *${pct}%*`, [alvoJid]);
    return true;
  }
  if (lower === '"interacoes' || lower === '"interações') {
    await send('💞 *Interações*\n\n' + [...new Set(Object.keys(INTERACOES))].map((i) => `"${i} @pessoa`).join('\n'));
    return true;
  }
  const interacao = Object.keys(INTERACOES).find((i) => lower.startsWith('"' + i));
  if (interacao) {
    if (!mencionado) { await send(`Marca alguém: "${interacao} @pessoa`); return true; }
    const [emoji, verbo] = INTERACOES[interacao];
    const chave = `${jid}:${interacao}:${mencionado}`;
    const n = (contagens.get(chave) || 0) + 1;
    contagens.set(chave, n);
    await send(`${emoji} *${nome}* ${verbo} @${mencionado.split('@')[0]}! (já foram ${n}x)`, [mencionado]);
    return true;
  }
  if (lower === '"casais') {
    await send('💍 Os casais do grupo aparecem no "perfil de cada um. Shippa alguém com "ship @pessoa @pessoa 😏');
    return true;
  }
  if (lower === '"amigosecreto' && isGroup) {
    let jogo = amigoSecreto.get(jid);
    if (!jogo || jogo.sorteio) {
      jogo = { participantes: new Set(), sorteio: null };
      amigoSecreto.set(jid, jogo);
      await send('🎁 *Amigo secreto aberto!*\n\nQuem quiser entrar manda *"participar*. Quando tiver todo mundo, o dono manda *"sortearamigo*.');
    } else {
      await send(`🎁 Amigo secreto com ${jogo.participantes.size} participante(s). Manda *"participar* pra entrar.`);
    }
    return true;
  }
  if (lower === '"participar' && isGroup) {
    const jogo = amigoSecreto.get(jid);
    if (!jogo || jogo.sorteio) { await send('Nenhum amigo secreto aberto. Manda "amigosecreto pra abrir.'); return true; }
    jogo.participantes.add(msg.key.participant);
    await send(`✅ *${nome}* entrou! (${jogo.participantes.size} no total)`);
    return true;
  }
  if (lower === '"sairamigo' && isGroup) {
    const jogo = amigoSecreto.get(jid);
    if (jogo && !jogo.sorteio) jogo.participantes.delete(msg.key.participant);
    await send(`👋 *${nome}* saiu do amigo secreto.`);
    return true;
  }
  if (lower === '"sortearamigo' && isGroup) {
    const jogo = amigoSecreto.get(jid);
    if (!jogo || jogo.participantes.size < 3) { await send('Precisa de pelo menos 3 participantes.'); return true; }
    const lista = [...jogo.participantes];
    let embaralhado;
    do { embaralhado = [...lista].sort(() => Math.random() - 0.5); }
    while (embaralhado.some((p, i) => p === lista[i]));
    jogo.sorteio = new Map(lista.map((p, i) => [p, embaralhado[i]]));
    await send('🎁 *Sorteio feito!* Cada um manda *"meuamigo* no privado do bot pra saber quem tirou 🤫');
    return true;
  }
  if (lower === '"meuamigo') {
    const eu = msg.key.participant || jid;
    const norm = (j) => String(j).split('@')[0].replace(/\D/g, '').slice(-8);
    let participando = false, aberto = false;
    for (const jogo of amigoSecreto.values()) {
      if (!jogo.sorteio) { aberto = true; continue; }
      for (const [quem, tirou] of jogo.sorteio) {
        if (quem === eu || norm(quem) === norm(eu)) {
          await send(`🎁 Você tirou: @${tirou.split('@')[0]} 🤫`, [tirou]);
          return true;
        }
      }
      if ([...jogo.participantes].some((p) => norm(p) === norm(eu))) participando = true;
    }
    if (participando) await send('Você tá no amigo secreto, mas o sorteio ainda não foi feito. Espera o "sortearamigo no grupo.');
    else if (aberto) await send('Tem amigo secreto aberto, mas você não entrou nele. Manda "participar no grupo antes do sorteio.');
    else await send('Não tem nenhum amigo secreto rolando agora, ou o evento já foi encerrado. Quando abrirem outro no grupo, entra com "participar.');
    return true;
  }
  if (lower === '"level') {
    await send('⭐ Seu nível tá no *"perfil*, com banner e tudo.');
    return true;
  }
  return false;
}
