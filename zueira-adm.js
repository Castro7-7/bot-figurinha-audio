// Administração inspirada no Zueira Bot, adaptada ao DN BOT.
// Só funciona com liberação do dono no grupo ("liberaradmin).
const advertencias = new Map(); // grupo:user -> n
const mutados = new Map(); // grupo -> Set(user)
const ultimasMsgs = new Map(); // grupo:user -> [timestamps]
const agendas = new Map(); // grupo -> [{id, hora, texto}]
let agendaId = 0;
export function configAdm(settings) {
  if (!settings.adm) settings.adm = {
    bemvindo: false, saida: false, antifake: false, antipalavra: false,
    antiflood: false, regras: '', palavras: [], maxadv: 3,
  };
  return settings.adm;
}
export async function moderacao(sock, msg, jid, textoBruto, helpers) {
  const { settingsOf, isOwner } = helpers;
  const cfg = configAdm(settingsOf(jid));
  const user = msg.key.participant;
  if (!user || isOwner(msg)) return false;
  const meta = await sock.groupMetadata(jid).catch(() => null);
  const isAdmin = meta?.participants.some((p) => p.id === user && p.admin);
  if (isAdmin) return false;
  if (mutados.get(jid)?.has(user)) {
    await sock.sendMessage(jid, { delete: msg.key }).catch(() => {});
    return true;
  }
  if (cfg.antipalavra && cfg.palavras.length) {
    const baixo = textoBruto.toLowerCase();
    if (cfg.palavras.some((p) => baixo.includes(p))) {
      await sock.sendMessage(jid, { delete: msg.key }).catch(() => {});
      await sock.sendMessage(jid, { text: '🛡️ Palavra proibida apagada.' }).catch(() => {});
      return true;
    }
  }
  if (cfg.antiflood) {
    const chave = jid + ':' + user;
    const agora = Date.now();
    const lista = (ultimasMsgs.get(chave) || []).filter((t) => agora - t < 10000);
    lista.push(agora);
    ultimasMsgs.set(chave, lista);
    if (lista.length > 8) {
      await sock.sendMessage(jid, { delete: msg.key }).catch(() => {});
      if (lista.length === 9) await sock.sendMessage(jid, { text: `🌊 @${user.split('@')[0]} para de floodar, campeão.`, mentions: [user] }).catch(() => {});
      return true;
    }
  }
  return false;
}
export async function handleZueiraAdm(sock, msg, jid, textoBruto, legendaBruta, helpers) {
  const { settingsOf, isOwner, isGroup, saveMedia } = helpers;
  if (!isGroup) return false;
  const cmd = textoBruto.trim();
  const lower = cmd.toLowerCase();
  const arg = cmd.replace(/^"\S+\s*/, '').trim();
  const send = (t, mentions) => sock.sendMessage(jid, { text: t, mentions }, { quoted: msg });
  const mencionado = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
  const cfg = configAdm(settingsOf(jid));
  const comandos = ['"ban', '"promover', '"rebaixar', '"marcar', '"bemvindo', '"saida', '"antifake',
    '"regras', '"setregras', '"adv', '"rmadv', '"zeraradv', '"advs', '"maxadv', '"mute', '"desmute',
    '"mutados', '"antipalavra', '"addpalavra', '"rmpalavra', '"palavras', '"antiflood', '"agendar',
    '"agendas', '"rmagenda', '"inativos', '"nomegp', '"descgp', '"fotogp', '"resetlink', '"grupoinfo', '"bot'];
  if (!comandos.some((c) => lower === c || lower.startsWith(c + ' '))) return false;
  if (!settingsOf(jid).adminLiberado && !isOwner(msg)) {
    await send('Função administrativa não liberada neste grupo. Só o dono do bot libera.');
    return true;
  }
  const meta = await sock.groupMetadata(jid).catch(() => null);
  const sender = msg.key.participant;
  const isAdmin = meta?.participants.some((p) => p.id === sender && p.admin);
  const somenteLeitura = ['"regras', '"advs', '"mutados', '"palavras', '"agendas', '"grupoinfo'];
  if (!isAdmin && !isOwner(msg) && !somenteLeitura.some((c) => lower.startsWith(c))) {
    await send('Kkkkk só admin usa isso 😂');
    return true;
  }
  try {
    if (lower.startsWith('"ban')) {
      if (!mencionado) { await send('Marca a pessoa: "ban @pessoa'); return true; }
      await sock.groupParticipantsUpdate(jid, [mencionado], 'remove');
      await send(`🚫 @${mencionado.split('@')[0]} removido do grupo.`, [mencionado]);
    } else if (lower.startsWith('"promover') || lower.startsWith('"rebaixar')) {
      if (!mencionado) { await send('Marca a pessoa.'); return true; }
      const promover = lower.startsWith('"promover');
      await sock.groupParticipantsUpdate(jid, [mencionado], promover ? 'promote' : 'demote');
      await send(promover ? `👑 @${mencionado.split('@')[0]} agora é admin.` : `@${mencionado.split('@')[0]} perdeu o admin.`, [mencionado]);
    } else if (lower.startsWith('"marcar')) {
      const members = (meta?.participants || []).map((p) => p.id);
      await sock.sendMessage(jid, { text: '📢 ' + (arg || 'Atenção todo mundo!') + '\n' + members.map((m) => '@' + m.split('@')[0]).join(' '), mentions: members });
    } else if (lower.startsWith('"bemvindo') || lower.startsWith('"saida') || lower.startsWith('"antifake')
      || lower.startsWith('"antipalavra') || lower.startsWith('"antiflood')) {
      const chave = lower.startsWith('"bemvindo') ? 'bemvindo' : lower.startsWith('"saida') ? 'saida'
        : lower.startsWith('"antifake') ? 'antifake' : lower.startsWith('"antipalavra') ? 'antipalavra' : 'antiflood';
      cfg[chave] = !lower.includes('off');
      await send(`${cfg[chave] ? '✅' : '🚫'} ${chave} ${cfg[chave] ? 'ligado' : 'desligado'}.`);
    } else if (lower === '"regras') {
      await send(cfg.regras ? '📜 *Regras do grupo*\n\n' + cfg.regras : 'Sem regras definidas. Admin manda "setregras texto.');
    } else if (lower.startsWith('"setregras')) {
      cfg.regras = arg;
      await send('📜 Regras atualizadas.');
    } else if (lower.startsWith('"adv') && !lower.startsWith('"advs')) {
      if (!mencionado) { await send('Marca a pessoa: "adv @pessoa'); return true; }
      const chave = jid + ':' + mencionado;
      const n = (advertencias.get(chave) || 0) + 1;
      advertencias.set(chave, n);
      if (n >= cfg.maxadv) {
        await sock.groupParticipantsUpdate(jid, [mencionado], 'remove').catch(() => {});
        advertencias.delete(chave);
        await send(`🚫 @${mencionado.split('@')[0]} juntou ${n} advertências e foi removido.`, [mencionado]);
      } else {
        await send(`⚠️ @${mencionado.split('@')[0]} advertido (${n}/${cfg.maxadv}).`, [mencionado]);
      }
    } else if (lower.startsWith('"rmadv') || lower.startsWith('"zeraradv')) {
      if (!mencionado) { await send('Marca a pessoa.'); return true; }
      const chave = jid + ':' + mencionado;
      if (lower.startsWith('"zeraradv')) advertencias.delete(chave);
      else advertencias.set(chave, Math.max(0, (advertencias.get(chave) || 0) - 1));
      await send(`✅ Advertências de @${mencionado.split('@')[0]}: ${advertencias.get(chave) || 0}`, [mencionado]);
    } else if (lower === '"advs') {
      const lista = [...advertencias.entries()].filter(([k, n]) => k.startsWith(jid + ':') && n > 0);
      await send(lista.length ? '⚠️ *Advertências*\n\n' + lista.map(([k, n]) => `@${k.split(':')[1].split('@')[0]} — ${n}`).join('\n') : 'Ninguém advertido. Grupo comportado 😌', lista.map(([k]) => k.split(':')[1]));
    } else if (lower.startsWith('"maxadv')) {
      cfg.maxadv = parseInt(arg, 10) || 3;
      await send(`⚠️ Remoção na ${cfg.maxadv}ª advertência.`);
    } else if (lower.startsWith('"mute') || lower.startsWith('"desmute')) {
      if (!mencionado) { await send('Marca a pessoa.'); return true; }
      if (!mutados.has(jid)) mutados.set(jid, new Set());
      if (lower.startsWith('"mute') && !lower.startsWith('"mutados')) {
        mutados.get(jid).add(mencionado);
        await send(`🔇 @${mencionado.split('@')[0]} mutado. Tudo que mandar será apagado.`, [mencionado]);
      } else {
        mutados.get(jid).delete(mencionado);
        await send(`🔊 @${mencionado.split('@')[0]} desmutado.`, [mencionado]);
      }
    } else if (lower === '"mutados') {
      const lista = [...(mutados.get(jid) || [])];
      await send(lista.length ? '🔇 *Mutados*\n\n' + lista.map((u) => '@' + u.split('@')[0]).join('\n') : 'Ninguém mutado.', lista);
    } else if (lower.startsWith('"addpalavra') || lower.startsWith('"rmpalavra')) {
      const novas = arg.toLowerCase().split(',').map((p) => p.trim()).filter(Boolean);
      if (lower.startsWith('"addpalavra')) cfg.palavras.push(...novas);
      else cfg.palavras = cfg.palavras.filter((p) => !novas.includes(p));
      cfg.antipalavra = cfg.palavras.length > 0;
      await send(`🛡️ Palavras proibidas: ${cfg.palavras.join(', ') || 'nenhuma'}`);
    } else if (lower === '"palavras') {
      await send(`🛡️ Palavras proibidas: ${cfg.palavras.join(', ') || 'nenhuma'}`);
    } else if (lower.startsWith('"agendar')) {
      const m = arg.match(/^(\d{1,2}):(\d{2})\s+(.+)$/);
      if (!m) { await send('Manda: "agendar 08:00 Bom dia, grupo!'); return true; }
      const lista = agendas.get(jid) || [];
      lista.push({ id: ++agendaId, hora: `${m[1].padStart(2, '0')}:${m[2]}`, texto: m[3] });
      agendas.set(jid, lista);
      await send(`⏰ Agendado todo dia às ${m[1]}:${m[2]}: "${m[3]}"`);
    } else if (lower === '"agendas') {
      const lista = agendas.get(jid) || [];
      await send(lista.length ? '⏰ *Agendamentos*\n\n' + lista.map((a) => `${a.id}. ${a.hora} — ${a.texto}`).join('\n') : 'Nada agendado.');
    } else if (lower.startsWith('"rmagenda')) {
      const id = parseInt(arg, 10);
      agendas.set(jid, (agendas.get(jid) || []).filter((a) => a.id !== id));
      await send('🗑️ Agendamento apagado.');
    } else if (lower.startsWith('"inativos')) {
      await send('👻 O bot conta mensagens no "rank. Quem não aparece lá, tá inativo faz tempo.');
    } else if (lower.startsWith('"nomegp')) {
      await sock.groupUpdateSubject(jid, arg);
      await send('✏️ Nome do grupo atualizado.');
    } else if (lower.startsWith('"descgp')) {
      await sock.groupUpdateDescription(jid, arg);
      await send('✏️ Descrição atualizada.');
    } else if (lower.startsWith('"fotogp')) {
      const alvo = legendaBruta ? msg : null;
      if (!alvo?.message?.imageMessage) { await send('Manda a foto com "fotogp na legenda.'); return true; }
      const imgPath = await saveMedia(alvo, sock, 'jpg');
      await sock.updateProfilePicture(jid, { url: imgPath });
      await send('🖼️ Foto do grupo atualizada.');
    } else if (lower === '"resetlink') {
      await sock.groupRevokeInvite(jid);
      const codigo = await sock.groupInviteCode(jid);
      await send(`🔗 Link novo: https://chat.whatsapp.com/${codigo}`);
    } else if (lower === '"grupoinfo') {
      await send(`👥 *${meta?.subject || 'Grupo'}*\nMembros: ${meta?.participants.length || 0}\nAdmins: ${meta?.participants.filter((p) => p.admin).length || 0}\n\n🛡️ Proteções:\nAnti-link: ${settingsOf(jid).antilink ? '✅' : '❌'}\nAnti-palavra: ${cfg.antipalavra ? '✅' : '❌'}\nAnti-flood: ${cfg.antiflood ? '✅' : '❌'}\nAnti-fake: ${cfg.antifake ? '✅' : '❌'}\nBoas-vindas: ${cfg.bemvindo ? '✅' : '❌'}`);
    } else if (lower.startsWith('"bot')) {
      await send('🤖 Pra silenciar o bot aqui, o dono usa "silenciar. Pra desligar admin, "desativaradmin.');
    }
  } catch (e) {
    console.error('zueira-adm:', e.message);
    await send('Deu erro. O bot precisa ser admin do grupo pra isso.').catch(() => {});
  }
  return true;
}
export function iniciaAgendas(getSock) {
  setInterval(() => {
    const sock = getSock();
    if (!sock) return;
    const agora = new Date().toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false });
    for (const [grupo, lista] of agendas) {
      for (const a of lista) {
        if (a.hora === agora && a.ultimo !== new Date().toDateString()) {
          a.ultimo = new Date().toDateString();
          sock.sendMessage(grupo, { text: `⏰ ${a.texto}` }).catch(() => {});
        }
      }
    }
  }, 30000);
}
export async function boasVindas(sock, update, helpers) {
  const { settingsOf } = helpers;
  const cfg = configAdm(settingsOf(update.id));
  for (const participante of update.participants) {
    const jidP = typeof participante === 'string' ? participante : participante.id;
    if (update.action === 'add') {
      if (cfg.antifake && !jidP.startsWith('55')) {
        await sock.groupParticipantsUpdate(update.id, [jidP], 'remove').catch(() => {});
        continue;
      }
      if (cfg.bemvindo) {
        const meta = await sock.groupMetadata(update.id).catch(() => null);
        await sock.sendMessage(update.id, {
          text: `👋 Bem-vindo(a) @${jidP.split('@')[0]} ao *${meta?.subject || 'grupo'}*!\nManda "menu pra ver o que o bot faz ☣️`,
          mentions: [jidP],
        }).catch(() => {});
      }
    }
    if (update.action === 'remove' && cfg.saida) {
      await sock.sendMessage(update.id, { text: `👋 @${jidP.split('@')[0]} saiu do grupo.`, mentions: [jidP] }).catch(() => {});
    }
  }
}
