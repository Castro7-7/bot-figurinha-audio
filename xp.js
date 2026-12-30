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

// Gera o banner do perfil (PNG). Visual evolui com a patente.
export async function bannerPerfil({ nome, xp, level, posicao, mensagens, streak, fotoBase64 }) {
  const p = patenteDe(level);
  const xpAtual = xp - xpParaNivel(level);
  const xpProx = xpParaNivel(level + 1) - xpParaNivel(level);
  const pct = Math.min(100, Math.floor((xpAtual / xpProx) * 100));
  const barraW = Math.floor(560 * pct / 100);

  // Partículas/brilhos conforme a patente
  let particulas = '';
  for (let i = 0; i < p.brilho * 14; i++) {
    const x = (i * 173) % 1000;
    const y = (i * 97) % 420;
    const r = 1.5 + (i % 3);
    particulas += `<circle cx="${x}" cy="${y}" r="${r}" fill="${p.destaque}" opacity="${0.25 + (i % 4) * 0.15}"/>`;
  }
  const anel = p.brilho >= 3
    ? `<circle cx="150" cy="210" r="112" fill="none" stroke="${p.destaque}" stroke-width="3" opacity="0.5"/>`
    : '';
  const coroa = p.brilho >= 4
    ? `<text x="150" y="78" font-size="44" text-anchor="middle">👑</text>`
    : '';

  const foto = fotoBase64
    ? `<clipPath id="foto"><circle cx="150" cy="210" r="95"/></clipPath>
       <image href="data:image/jpeg;base64,${fotoBase64}" x="55" y="115" width="190" height="190" clip-path="url(#foto)" preserveAspectRatio="xMidYMid slice"/>`
    : `<circle cx="150" cy="210" r="95" fill="${p.destaque}" opacity="0.25"/>
       <text x="150" y="245" font-size="90" font-family="sans-serif" font-weight="bold" fill="${p.destaque}" text-anchor="middle">${esc((nome || '?')[0].toUpperCase())}</text>`;

  const svg = `<svg width="1000" height="420" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${p.cor1}"/><stop offset="1" stop-color="${p.cor2}"/>
    </linearGradient>
    <linearGradient id="barra" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${p.destaque}"/><stop offset="1" stop-color="#ffffff" stop-opacity="0.85"/>
    </linearGradient>
  </defs>
  <rect width="1000" height="420" fill="url(#bg)"/>
  ${particulas}
  <rect x="8" y="8" width="984" height="404" rx="24" fill="none" stroke="${p.destaque}" stroke-width="${2 + p.brilho}" opacity="0.8"/>
  ${coroa}
  ${anel}
  ${foto}
  <circle cx="150" cy="210" r="98" fill="none" stroke="${p.destaque}" stroke-width="5"/>
  <text x="300" y="120" font-size="52" font-family="sans-serif" font-weight="bold" fill="#ffffff">${esc(nome)}</text>
  <text x="300" y="168" font-size="34" font-family="sans-serif" fill="${p.destaque}">${p.nome} · Nível ${level}</text>
  <text x="300" y="222" font-size="30" font-family="sans-serif" fill="#ccccdd">#${posicao} no grupo · ${mensagens} msgs · ${streak} dias de streak</text>
  <rect x="300" y="262" width="560" height="34" rx="17" fill="#000000" opacity="0.45"/>
  <rect x="300" y="262" width="${barraW}" height="34" rx="17" fill="url(#barra)"/>
  <text x="300" y="340" font-size="28" font-family="sans-serif" fill="#ffffff">${xpAtual} / ${xpProx} XP pro nível ${level + 1} (${pct}%)</text>
  <text x="300" y="385" font-size="24" font-family="sans-serif" fill="#888899">DN Castro Lab ☣️</text>
</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
