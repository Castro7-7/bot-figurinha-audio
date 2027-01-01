import sharp from 'sharp';

// Patentes: quanto maior, mais bonito o banner do perfil
export const PATENTES = [
  { min: 1, nome: 'Novato', cor1: '#2a2a35', cor2: '#17171f', destaque: '#9a9aad', brilho: 0 },
  { min: 5, nome: 'Resenha', cor1: '#123a2a', cor2: '#0a1f16', destaque: '#2ee59d', brilho: 1 },
  { min: 10, nome: 'Veterano', cor1: '#12304a', cor2: '#0a1a2a', destaque: '#38b6ff', brilho: 2 },
  { min: 20, nome: 'Lenda do Grupo', cor1: '#3a1450', cor2: '#1c0a2e', destaque: '#b45cff', brilho: 3 },
  { min: 35, nome: 'Entidade', cor1: '#4a3208', cor2: '#241803', destaque: '#ffc93c', brilho: 4 },
  { min: 50, nome: 'Deus da Resenha', cor1: '#4a0d1e', cor2: '#1a0510', destaque: '#ff3c78', brilho: 5 },
];

export function patenteDe(level) {
  let atual = PATENTES[0];
  for (const p of PATENTES) if (level >= p.min) atual = p;
  return atual;
}

// XP total necessário pra estar num nível (curva cada vez mais difícil)
export function xpParaNivel(level) {
  if (level <= 1) return 0;
  return Math.floor(100 * Math.pow(level - 1, 1.7));
}

export function nivelDe(xp) {
  let level = 1;
  while (xpParaNivel(level + 1) <= xp) level++;
  return level;
}

function esc(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Gera o banner do perfil (PNG). Visual e anel da foto evoluem com a patente.
export async function bannerPerfil({ nome, xp, level, posicao, mensagens, streak, fotoBase64 }) {
  const p = patenteDe(level);
  const g = p.brilho;
  const xpAtual = xp - xpParaNivel(level);
  const xpProx = xpParaNivel(level + 1) - xpParaNivel(level);
  const pct = Math.min(100, Math.floor((xpAtual / xpProx) * 100));
  const barraW = Math.floor(590 * pct / 100);

  let particulas = '';
  for (let i = 0; i < 30 + g * 40; i++) {
    const x = (i * 197) % 1000, y = (i * 149) % 420;
    particulas += `<circle cx="${x}" cy="${y}" r="${0.8 + (i % 4) * 0.7}" fill="${i % 5 ? '#ffffff' : p.destaque}" opacity="${0.15 + (i % 6) * 0.13}"/>`;
  }
  let raios = '';
  for (let i = 0; i < g * 3; i++) {
    const a = i * 40;
    raios += `<line x1="160" y1="215" x2="${160 + Math.cos(a) * 700}" y2="${215 + Math.sin(a) * 700}" stroke="${p.destaque}" stroke-width="26" opacity="0.05"/>`;
  }

  // Anel da foto conforme a patente
  let anel = '';
  if (g >= 1) anel += `<circle cx="160" cy="215" r="124" fill="none" stroke="${p.destaque}" stroke-width="2" opacity="0.55" stroke-dasharray="4 10" filter="url(#glow)"/>`;
  if (g >= 2) anel += `<circle cx="160" cy="215" r="114" fill="none" stroke="${p.destaque}" stroke-width="2" opacity="0.7"/>`;
  if (g >= 3) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      anel += `<circle cx="${160 + Math.cos(a) * 124}" cy="${215 + Math.sin(a) * 124}" r="5" fill="url(#metal)" filter="url(#glow)"/>`;
    }
  }
  if (g >= 4) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const x = 160 + Math.cos(a) * 104, y = 215 + Math.sin(a) * 104;
      anel += `<rect x="${x - 9}" y="${y - 9}" width="18" height="18" rx="3" fill="url(#metal)" transform="rotate(45 ${x} ${y})" filter="url(#glow)"/>`;
    }
  }
  if (g >= 5) {
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      anel += `<line x1="${160 + Math.cos(a) * 128}" y1="${215 + Math.sin(a) * 128}" x2="${160 + Math.cos(a) * 146}" y2="${215 + Math.sin(a) * 146}" stroke="${p.destaque}" stroke-width="4" opacity="0.85" filter="url(#glow)"/>`;
    }
  }
  const coroa = g >= 4 ? `<polygon points="118,78 118,38 140,58 160,28 180,58 202,38 202,78" fill="url(#metal)" filter="url(#glow)"/><rect x="118" y="82" width="84" height="11" rx="5" fill="url(#metal)"/>` : '';

  const foto = fotoBase64
    ? `<clipPath id="foto"><circle cx="160" cy="215" r="100"/></clipPath>
       <image href="data:image/jpeg;base64,${fotoBase64}" x="60" y="115" width="200" height="200" clip-path="url(#foto)" preserveAspectRatio="xMidYMid slice"/>`
    : `<circle cx="160" cy="215" r="100" fill="${p.destaque}" opacity="0.2"/>
       <text x="160" y="256" font-size="102" font-family="sans-serif" font-weight="bold" fill="url(#metal)" text-anchor="middle" filter="url(#glow)">${esc((nome || '?')[0].toUpperCase())}</text>`;

  const svg = `<svg width="1000" height="420" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${p.cor1}"/><stop offset=".55" stop-color="${p.cor2}"/><stop offset="1" stop-color="${p.cor1}"/>
    </linearGradient>
    <radialGradient id="halo" cx="0.16" cy="0.51" r="0.4">
      <stop offset="0" stop-color="${p.destaque}" stop-opacity="${0.25 + g * 0.09}"/><stop offset="1" stop-color="${p.destaque}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="metal" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="${p.destaque}"/><stop offset=".55" stop-color="${p.destaque}"/><stop offset="1" stop-color="#ffffff" stop-opacity="0.7"/>
    </linearGradient>
    <linearGradient id="barra" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${p.destaque}"/><stop offset="1" stop-color="#ffffff"/>
    </linearGradient>
    <pattern id="tex" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <line x1="0" y1="0" x2="0" y2="26" stroke="#ffffff" stroke-width="1" opacity="0.05"/>
    </pattern>
    <filter id="glow" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="${3 + g * 2}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <rect width="1000" height="420" fill="url(#bg)"/>
  ${raios}
  <rect width="1000" height="420" fill="url(#tex)"/>
  <rect width="1000" height="420" fill="url(#halo)"/>
  ${particulas}
  <text x="950" y="380" font-size="300" font-family="sans-serif" font-weight="bold" fill="${p.destaque}" opacity="${0.07 + g * 0.025}" text-anchor="end">${level}</text>
  <rect x="30" y="30" width="940" height="360" rx="28" fill="none" stroke="url(#metal)" stroke-width="${2 + g * 1.4}"/>
  ${coroa}
  ${anel}
  ${foto}
  <circle cx="160" cy="215" r="104" fill="none" stroke="url(#metal)" stroke-width="7" filter="url(#glow)"/>
  <rect x="310" y="58" width="${p.nome.length * 18 + 44}" height="44" rx="22" fill="url(#metal)" filter="url(#glow)"/>
  <text x="332" y="89" font-size="25" font-family="sans-serif" font-weight="bold" fill="#0a0a12">${p.nome.toUpperCase()}</text>
  <text x="310" y="172" font-size="62" font-family="sans-serif" font-weight="bold" fill="#ffffff" filter="url(#glow)">${esc(nome)}</text>
  <text x="310" y="222" font-size="34" font-family="sans-serif" font-weight="bold" fill="${p.destaque}">Nível ${level} · #${posicao} no grupo</text>
  <text x="310" y="264" font-size="28" font-family="sans-serif" fill="#d5d5e5">${mensagens} msgs · ${streak} dias de streak</text>
  <rect x="310" y="290" width="590" height="38" rx="19" fill="#000000" opacity="0.55"/>
  <rect x="310" y="290" width="${barraW}" height="38" rx="19" fill="url(#barra)" filter="url(#glow)"/>
  <text x="310" y="364" font-size="28" font-family="sans-serif" fill="#ffffff">${xpAtual} / ${xpProx} XP pro nível ${level + 1} (${pct}%)</text>
  <text x="310" y="398" font-size="22" font-family="sans-serif" fill="#9a9ab0">DN Castro Lab ☣️</text>
</svg>`;
  return sharp(Buffer.from(svg), { density: 144 }).png().toBuffer();
}

export async function podioXp(top) {
  const medalhas = ['#ffc93c', '#cfd8dc', '#ff9e57', '#b45cff', '#38b6ff'];
  let linhas = '';
  top.forEach((d, i) => {
    const y = 180 + i * 140;
    const level = nivelDe(d.xp || 0);
    const pat = patenteDe(level);
    const nome = String(d.name || 'Sem nome').replace(/[<>&"]/g, '').slice(0, 22);
    linhas += `
    <rect x="50" y="${y}" width="900" height="118" rx="24" fill="#ffffff" opacity="0.13"/>
    <rect x="50" y="${y}" width="900" height="118" rx="24" fill="none" stroke="${medalhas[i]}" stroke-width="3"/>
    <circle cx="118" cy="${y + 59}" r="40" fill="${medalhas[i]}" filter="url(#glow)"/>
    <text x="118" y="${y + 74}" font-size="44" font-family="sans-serif" font-weight="bold" fill="#0a0a12" text-anchor="middle">${i + 1}</text>
    <text x="190" y="${y + 54}" font-size="38" font-family="sans-serif" font-weight="bold" fill="#ffffff">${nome}</text>
    <text x="190" y="${y + 94}" font-size="27" font-family="sans-serif" fill="${pat.cor}">${pat.nome} · Nível ${level}</text>
    <text x="920" y="${y + 72}" font-size="40" font-family="sans-serif" font-weight="bold" fill="#ffffff" text-anchor="end">${d.xpMes || 0} XP no mês</text>`;
  });
  const svg = `<svg width="1000" height="960" xmlns="http://www.w3.org/2000/svg">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1c1030"/><stop offset="1" stop-color="#0a0616"/></linearGradient>
  <radialGradient id="halo" cx="0.5" cy="0.06" r="0.5"><stop offset="0" stop-color="#ffc93c" stop-opacity="0.3"/><stop offset="1" stop-color="#ffc93c" stop-opacity="0"/></radialGradient>
  <pattern id="tex" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="26" stroke="#ffffff" stroke-width="1" opacity="0.05"/></pattern>
  <filter id="glow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
  <rect width="1000" height="960" fill="url(#bg)"/><rect width="1000" height="960" fill="url(#tex)"/><rect width="1000" height="960" fill="url(#halo)"/>
  <rect x="30" y="30" width="940" height="900" rx="28" fill="none" stroke="#ffc93c" stroke-width="4"/>
  <text x="500" y="105" font-size="60" font-family="sans-serif" font-weight="bold" fill="#ffffff" text-anchor="middle" filter="url(#glow)">PÓDIO DE XP</text>
  ${linhas}
  <text x="500" y="925" font-size="24" font-family="sans-serif" fill="#9a9ab0" text-anchor="middle">DN Castro Lab ☣️</text>
  </svg>`;
  return sharp(Buffer.from(svg), { density: 144 }).png().toBuffer();
}

export async function podioTemporada(top3, mesNome, mesAtualNome, fotos) {
  const posicoes = [
    { x: 500, yFoto: 340, r: 125, cor: '#ffc93c', rotulo: '1º', altura: 150 },
    { x: 235, yFoto: 450, r: 98, cor: '#cfd8dc', rotulo: '2º', altura: 95 },
    { x: 765, yFoto: 450, r: 98, cor: '#ff9e57', rotulo: '3º', altura: 65 },
  ];
  let defs = '', corpo = '', confetes = '', raios = '';
  // Raios de luz atrás do campeão
  for (let i = 0; i < 12; i++) {
    const ang = (i * 30) * Math.PI / 180;
    const x2 = 500 + Math.cos(ang) * 430, y2 = 340 + Math.sin(ang) * 430;
    raios += `<line x1="500" y1="340" x2="${x2}" y2="${y2}" stroke="#ffc93c" stroke-width="26" opacity="0.07"/>`;
  }
  // Confetes coloridos
  const coresConfete = ['#ffc93c', '#ff3c78', '#38b6ff', '#2ee59d', '#b45cff', '#ff9e57'];
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * 1000, y = Math.random() * 1000;
    const c = coresConfete[i % coresConfete.length];
    confetes += i % 3 === 0
      ? `<circle cx="${x}" cy="${y}" r="${3 + Math.random() * 4}" fill="${c}" opacity="0.75"/>`
      : `<rect x="${x}" y="${y}" width="${6 + Math.random() * 8}" height="4" rx="2" fill="${c}" opacity="0.75" transform="rotate(${Math.random() * 180} ${x} ${y})"/>`;
  }
  top3.forEach((d, i) => {
    if (!d) return;
    const p = posicoes[i];
    const nome = String(d.name || 'Sem nome').replace(/[<>&"]/g, '').slice(0, 20);
    const level = nivelDe(d.xp || 0);
    const pat = patenteDe(level);
    // Pedestal do pódio
    const yBase = 800;
    corpo += `<rect x="${p.x - 130}" y="${yBase - p.altura}" width="260" height="${p.altura}" rx="14" fill="url(#pedestal${i})" opacity="0.92"/>
    <rect x="${p.x - 130}" y="${yBase - p.altura}" width="260" height="${p.altura}" rx="14" fill="none" stroke="${p.cor}" stroke-width="3"/>
    <text x="${p.x}" y="${yBase - p.altura / 2 + 34}" font-size="92" font-family="sans-serif" font-weight="bold" fill="#0a0a12" opacity="0.55" text-anchor="middle">${i + 1}</text>`;
    // Halo atrás da foto
    corpo += `<circle cx="${p.x}" cy="${p.yFoto}" r="${p.r + 26}" fill="${p.cor}" opacity="0.18"/>`;
    if (fotos[i]) {
      defs += `<clipPath id="foto${i}"><circle cx="${p.x}" cy="${p.yFoto}" r="${p.r}"/></clipPath>`;
      corpo += `<image href="data:image/jpeg;base64,${fotos[i]}" x="${p.x - p.r}" y="${p.yFoto - p.r}" width="${p.r * 2}" height="${p.r * 2}" clip-path="url(#foto${i})" preserveAspectRatio="xMidYMid slice"/>`;
    } else {
      corpo += `<circle cx="${p.x}" cy="${p.yFoto}" r="${p.r}" fill="#2a1b4a"/><text x="${p.x}" y="${p.yFoto + p.r * 0.35}" font-size="${p.r}" font-family="sans-serif" font-weight="bold" fill="${p.cor}" text-anchor="middle">${nome.charAt(0).toUpperCase()}</text>`;
    }
    corpo += `<circle cx="${p.x}" cy="${p.yFoto}" r="${p.r}" fill="none" stroke="url(#anel${i})" stroke-width="9" filter="url(#glow)"/>`;
    if (i === 0) {
      // Coroa 3D: gradiente dourado, sombra, brilho e pedras
      const cx = p.x, cy = p.yFoto - p.r + 6;
      corpo += `
      <ellipse cx="${cx}" cy="${cy + 14}" rx="86" ry="16" fill="#000000" opacity="0.35"/>
      <polygon points="${cx - 88},${cy} ${cx - 88},${cy - 88} ${cx - 34},${cy - 40} ${cx},${cy - 112} ${cx + 34},${cy - 40} ${cx + 88},${cy - 88} ${cx + 88},${cy}" fill="url(#ouro)" filter="url(#glow)"/>
      <polygon points="${cx - 88},${cy} ${cx - 88},${cy - 88} ${cx - 34},${cy - 40} ${cx - 20},${cy}" fill="#ffffff" opacity="0.22"/>
      <polygon points="${cx + 20},${cy} ${cx + 34},${cy - 40} ${cx + 88},${cy - 88} ${cx + 88},${cy}" fill="#7a4d00" opacity="0.35"/>
      <circle cx="${cx - 88}" cy="${cy - 96}" r="13" fill="url(#ouro)" filter="url(#glow)"/>
      <circle cx="${cx}" cy="${cy - 122}" r="15" fill="url(#ouro)" filter="url(#glow)"/>
      <circle cx="${cx + 88}" cy="${cy - 96}" r="13" fill="url(#ouro)" filter="url(#glow)"/>
      <rect x="${cx - 88}" y="${cy}" width="176" height="26" rx="12" fill="url(#ouro2)"/>
      <polygon points="${cx},${cy - 66} ${cx + 17},${cy - 42} ${cx},${cy - 18} ${cx - 17},${cy - 42}" fill="#ff3c78" filter="url(#glow)"/>
      <circle cx="${cx - 52}" cy="${cy - 30}" r="10" fill="#38b6ff" filter="url(#glow)"/>
      <circle cx="${cx + 52}" cy="${cy - 30}" r="10" fill="#2ee59d" filter="url(#glow)"/>
      <circle cx="${cx - 52}" cy="${cy + 13}" r="7" fill="#b45cff"/>
      <circle cx="${cx}" cy="${cy + 13}" r="8" fill="#ff3c78"/>
      <circle cx="${cx + 52}" cy="${cy + 13}" r="7" fill="#38b6ff"/>`;
    }
    const yNome = p.yFoto + p.r + 50;
    corpo += `
    <text x="${p.x}" y="${yNome}" font-size="37" font-family="sans-serif" font-weight="bold" fill="#ffffff" text-anchor="middle">${nome}</text>
    <text x="${p.x}" y="${yNome + 42}" font-size="29" font-family="sans-serif" font-weight="bold" fill="${p.cor}" text-anchor="middle">${d.xpMes || 0} XP no mês</text>
    <text x="${p.x}" y="${yNome + 80}" font-size="25" font-family="sans-serif" fill="#e8e4ff" text-anchor="middle">${pat.nome} · Nível ${level}</text>`;
  });
  const svg = `<svg width="1000" height="1000" xmlns="http://www.w3.org/2000/svg">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2b1250"/><stop offset="0.55" stop-color="#160a30"/><stop offset="1" stop-color="#0a0616"/></linearGradient>
  <linearGradient id="ouro" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset="0.45" stop-color="#ffc93c"/><stop offset="1" stop-color="#e08a00"/></linearGradient>
  <linearGradient id="ouro2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd968"/><stop offset="1" stop-color="#b96f00"/></linearGradient>
  <linearGradient id="anel0" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset="1" stop-color="#e08a00"/></linearGradient>
  <linearGradient id="anel1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#90a4ae"/></linearGradient>
  <linearGradient id="anel2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffcc9e"/><stop offset="1" stop-color="#d2691e"/></linearGradient>
  <linearGradient id="pedestal0" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd968"/><stop offset="1" stop-color="#b96f00"/></linearGradient>
  <linearGradient id="pedestal1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eceff1"/><stop offset="1" stop-color="#78909c"/></linearGradient>
  <linearGradient id="pedestal2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb37a"/><stop offset="1" stop-color="#a0522d"/></linearGradient>
  <radialGradient id="halo" cx="0.5" cy="0.32" r="0.55"><stop offset="0" stop-color="#ffc93c" stop-opacity="0.4"/><stop offset="1" stop-color="#ffc93c" stop-opacity="0"/></radialGradient>
  <pattern id="tex" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="26" stroke="#ffffff" stroke-width="1" opacity="0.05"/></pattern>
  <filter id="glow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  ${defs}</defs>
  <rect width="1000" height="1000" fill="url(#bg)"/><rect width="1000" height="1000" fill="url(#tex)"/>${raios}<rect width="1000" height="1000" fill="url(#halo)"/>${confetes}
  <rect x="30" y="30" width="940" height="940" rx="28" fill="none" stroke="url(#ouro)" stroke-width="5"/>
  <text x="500" y="102" font-size="58" font-family="sans-serif" font-weight="bold" fill="url(#ouro)" text-anchor="middle" filter="url(#glow)">REI DE ${mesNome.toUpperCase()}</text>
  <text x="500" y="140" font-size="26" font-family="sans-serif" fill="#d5c5ff" text-anchor="middle">Pódio da temporada</text>
  ${corpo}
  <text x="500" y="868" font-size="30" font-family="sans-serif" font-style="italic" font-weight="bold" fill="#ffffff" text-anchor="middle">Quem vai ser o grande desocupado</text>
  <text x="500" y="906" font-size="30" font-family="sans-serif" font-style="italic" font-weight="bold" fill="#ffffff" text-anchor="middle">desse mês de ${mesAtualNome}?</text>
  <text x="500" y="950" font-size="20" font-family="sans-serif" fill="#9a9ab0" text-anchor="middle">DN Castro Lab ☣️</text>
  </svg>`;
  return sharp(Buffer.from(svg), { density: 110 }).png().toBuffer();
}
