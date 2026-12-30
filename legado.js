// Histórico legado de faturamento — módulo SEPARADO do faturamento
// operacional atual ("fatura/"preco/"dias), que não é tocado aqui.
//
// Regra inegociável: só existem os valores que o dono declarou.
// Nenhum mês é estimado, reconstruído ou preenchido. Mês sem registro
// responde "sem registro recuperado", nunca um número inventado.

export const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

const CLASSIFICACAO = 'declarado pelo dono, sem comprovação';
const ORIGEM_SEED = 'anotação manual antiga informada pelo Daniel';
const ORIGEM_LANCAMENTO = 'informado pelo dono';

// Únicos valores declarados pelo Daniel. R$ 984,19 foi erro de digitação
// declarado por ele e não entra.
export const SEED_LEGADO = [
  { ano: 2021, mes: 2, valor: 12.0, classificacao: CLASSIFICACAO, origem: ORIGEM_SEED },
  { ano: 2024, mes: 7, valor: 918.6, classificacao: CLASSIFICACAO, origem: ORIGEM_SEED },
];

export function fmtBRL(v) {
  return 'R$ ' + Number(v).toFixed(2).replace('.', ',');
}

export function nomeMes(mes) {
  return MESES[mes - 1] || String(mes);
}

// Aceita nome do mês (com ou sem acento) ou número 1-12. null se inválido.
export function parseMes(token) {
  if (!token) return null;
  const t = String(token).trim().toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const idx = MESES.findIndex((m) =>
    m.normalize('NFD').replace(/[\u0300-\u036f]/g, '') === t);
  if (idx >= 0) return idx + 1;
  const n = parseInt(t, 10);
  if (Number.isInteger(n) && n >= 1 && n <= 12 && String(n) === t.replace(/^0+/, '') || /^0[1-9]$/.test(t)) {
    return n >= 1 && n <= 12 ? n : null;
  }
  return null;
}

export function parseValor(token) {
  if (!token) return null;
  const v = parseFloat(String(token).trim().replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null;
}

// Cadastra os dois valores declarados apenas se ainda não existirem.
// Nunca sobrescreve lançamento/correção posterior do dono.
export async function seedLegado(col) {
  if (!col) return;
  for (const doc of SEED_LEGADO) {
    await col.updateOne(
      { ano: doc.ano, mes: doc.mes },
      { $setOnInsert: { ...doc, lancadoEm: new Date() } },
      { upsert: true },
    );
  }
}

function linhaRegistro(r) {
  return `• *${nomeMes(r.mes)}/${r.ano}*: ${fmtBRL(r.valor)}\n` +
    `  Classificação: ${r.classificacao}\n  Origem: ${r.origem}`;
}

function ressalva(n) {
  return `\n\n_⚠️ Base: apenas ${n} registro${n === 1 ? '' : 's'} declarado${n === 1 ? '' : 's'} pelo dono, sem comprovação. ` +
    'Meses sem registro não entram em nenhum cálculo — nada aqui é estimado._';
}

async function todos(col) {
  return col.find({}).sort({ ano: 1, mes: 1 }).toArray();
}

const AJUDA =
  '📊 *HISTÓRICO LEGADO DE FATURAMENTO*\n' +
  '_Separado do faturamento atual. Só valores declarados pelo dono, sem comprovação. Mês sem registro = sem registro recuperado, nada é estimado._\n\n' +
  '• *"legado tudo* — todos os registros existentes\n' +
  '• *"legado fevereiro 2021* — um mês (nome ou número)\n' +
  '• *"legado 2021* — um ano\n' +
  '• *"legado total* — soma só dos registros existentes\n' +
  '• *"legado melhor* / *"legado pior* — entre os registros existentes\n' +
  '• *"lancarlegado março 2022 150,50* — lança/corrige um valor real seu';

// Retorna true se tratou a mensagem.
export async function handleLegado(sock, msg, jid, text, rawText, isOwner, col) {
  const ehLegado = text === '"legado' || text.startsWith('"legado ') || text.startsWith('"lancarlegado');
  if (!ehLegado) return false;

  if (!isOwner(msg)) {
    await sock.sendMessage(jid, {
      text: ['Kkkkk isso não é pra você 😂', 'Tentou. Não é pra você 💀', 'Esse menu não existe pra você 😌'][Math.floor(Math.random() * 3)],
    }, { quoted: msg });
    return true;
  }
  if (!col) {
    await sock.sendMessage(jid, { text: '📊 Histórico legado indisponível agora (banco não conectado). Tenta de novo em instantes.' }, { quoted: msg });
    return true;
  }

  const responder = (t) => sock.sendMessage(jid, { text: t }, { quoted: msg });

  // Lançamento/correção de valor real fornecido pelo dono.
  if (text.startsWith('"lancarlegado')) {
    const partes = rawText.replace(/^"lancarlegado\s*/i, '').trim().split(/\s+/).filter(Boolean);
    const mes = parseMes(partes[0]);
    const ano = parseInt(partes[1], 10);
    const valor = parseValor(partes[2]);
    if (!mes || !Number.isInteger(ano) || ano < 2000 || ano > 2100 || !valor) {
      await responder('Manda assim: *"lancarlegado março 2022 150,50* (mês, ano e o valor real).');
      return true;
    }
    await col.updateOne(
      { ano, mes },
      { $set: { ano, mes, valor, classificacao: CLASSIFICACAO, origem: ORIGEM_LANCAMENTO, lancadoEm: new Date() } },
      { upsert: true },
    );
    const regs = await todos(col);
    await responder(
      `✅ Lançado: *${nomeMes(mes)}/${ano}* = ${fmtBRL(valor)}\n` +
      `Classificação: ${CLASSIFICACAO}\nOrigem: ${ORIGEM_LANCAMENTO} em ${new Date().toLocaleDateString('pt-BR')}` +
      ressalva(regs.length),
    );
    return true;
  }

  const resto = rawText.replace(/^"legado\s*/i, '').trim();
  const partes = resto.split(/\s+/).filter(Boolean);
  const regs = await todos(col);

  if (!resto) {
    await responder(AJUDA + ressalva(regs.length));
    return true;
  }

  const chave = partes[0].toLowerCase();

  if (chave === 'tudo' || chave === 'periodo' || chave === 'período') {
    if (!regs.length) { await responder('📊 Nenhum registro legado cadastrado.' + ressalva(0)); return true; }
    await responder('📊 *HISTÓRICO LEGADO — REGISTROS EXISTENTES*\n\n' +
      regs.map(linhaRegistro).join('\n\n') + ressalva(regs.length));
    return true;
  }

  if (chave === 'total') {
    const soma = regs.reduce((a, r) => a + r.valor, 0);
    await responder(`📊 *TOTAL DO HISTÓRICO LEGADO*\n\n${fmtBRL(soma)}` + ressalva(regs.length));
    return true;
  }

  if (chave === 'melhor' || chave === 'pior') {
    if (!regs.length) { await responder('📊 Nenhum registro legado cadastrado.' + ressalva(0)); return true; }
    const escolhido = regs.reduce((a, r) =>
      (chave === 'melhor' ? r.valor > a.valor : r.valor < a.valor) ? r : a);
    await responder(
      `📊 *${chave === 'melhor' ? 'MELHOR' : 'PIOR'} MÊS ENTRE OS REGISTROS EXISTENTES*\n\n` +
      linhaRegistro(escolhido) + ressalva(regs.length),
    );
    return true;
  }

  // "legado 02/2021 ou "legado fevereiro 2021 ou "legado 2 2021
  let mes = null; let ano = null;
  const barra = resto.match(/^(\d{1,2})\/(\d{4})$/);
  if (barra) { mes = parseMes(barra[1]); ano = parseInt(barra[2], 10); }
  else if (partes.length >= 2) { mes = parseMes(partes[0]); ano = parseInt(partes[1], 10); }

  if (mes && Number.isInteger(ano)) {
    const r = regs.find((x) => x.ano === ano && x.mes === mes);
    if (!r) {
      await responder(`📊 *${nomeMes(mes)}/${ano}*: sem registro recuperado.` + ressalva(regs.length));
    } else {
      await responder('📊 *HISTÓRICO LEGADO*\n\n' + linhaRegistro(r) + ressalva(regs.length));
    }
    return true;
  }

  // "legado 2021 — ano inteiro
  if (/^\d{4}$/.test(partes[0])) {
    ano = parseInt(partes[0], 10);
    const doAno = regs.filter((r) => r.ano === ano);
    if (!doAno.length) {
      await responder(`📊 *${ano}*: nenhum registro recuperado nesse ano.` + ressalva(regs.length));
    } else {
      const soma = doAno.reduce((a, r) => a + r.valor, 0);
      await responder(
        `📊 *HISTÓRICO LEGADO — ${ano}*\n\n` + doAno.map(linhaRegistro).join('\n\n') +
        `\n\nSoma dos registros existentes de ${ano}: ${fmtBRL(soma)}` +
        `\n_${12 - doAno.length} mês(es) de ${ano} sem registro recuperado._` + ressalva(regs.length),
      );
    }
    return true;
  }

  await responder(AJUDA + ressalva(regs.length));
  return true;
}
