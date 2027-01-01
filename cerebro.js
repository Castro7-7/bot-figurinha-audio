// Cérebro do DN BOT: sensores reais + página 3D. Nada de conteúdo de conversa ou IDs sai daqui.
let getDados = null, cache = null, cacheEm = 0, buscando = null, dbOk = false;
export function setCerebroDados(fn) { getDados = fn; }
const eventos = [], memorias = new Map(), ativos = { pensando: 0, respondendo: 0 };
let seq = 0, total = 0, ultimo = { estado: 'AGUARDANDO', ate: 0 };
const ESTADO = { recebida: 'RECEBENDO', comando: 'ANALISANDO', resposta: 'RESPONDENDO', memoria: 'MEMORIZANDO', erro: 'ERRO' };
export function registrar(tipo, jid = '') {
  if (tipo === 'recebida' || tipo === 'comando') total++;
  if (tipo === 'memoria') { const m = memorias.get(jid) || { n: 0 }; memorias.delete(jid); memorias.set(jid, { n: m.n + 1, em: Date.now() }); if (memorias.size > 30) memorias.delete(memorias.keys().next().value); }
  eventos.push({ id: ++seq, tipo, jid, em: Date.now() }); if (eventos.length > 300) eventos.shift();
  if (ESTADO[tipo]) ultimo = { estado: ESTADO[tipo], ate: Date.now() + 4000 };
}
const estado = () => ativos.respondendo ? 'RESPONDENDO' : ativos.pensando ? 'PENSANDO' : Date.now() < ultimo.ate ? ultimo.estado : 'AGUARDANDO';
// Observa as chamadas ao Gemini (a URL com a chave nunca é guardada)
const fetchOriginal = globalThis.fetch;
globalThis.fetch = async function (url, opts) {
  if (!String(url?.url || url).includes('generativelanguage.googleapis.com')) return fetchOriginal(url, opts);
  ativos.pensando++; registrar('ia');
  try { const r = await fetchOriginal(url, opts); if (!r.ok) registrar('erro'); return r; }
  catch (e) { registrar('erro'); throw e; }
  finally { ativos.pensando--; }
};
export function instalarSensor(sock) {
  const enviar = sock.sendMessage.bind(sock);
  sock.sendMessage = async (jid, conteudo, opts) => {
    if (conteudo?.react || conteudo?.delete) return enviar(jid, conteudo, opts);
    ativos.respondendo++;
    try { const r = await enviar(jid, conteudo, opts); registrar('resposta', jid); return r; }
    catch (e) { registrar('erro', jid); throw e; }
    finally { ativos.respondendo--; }
  };
}
// Banco e WhatsApp: no máximo 1 consulta por minuto, não importa quantos visitantes
async function dadosLentos() {
  if (getDados && Date.now() - cacheEm > 60000 && !buscando) {
    cacheEm = Date.now();
    buscando = getDados().then((d) => { cache = d; dbOk = true; }).catch(() => { dbOk = false; }).finally(() => { buscando = null; });
  }
  if (!cache && buscando) await buscando;
  return cache || { pessoas: 0, grupos: 0, nos: [], nomesGrupos: [] };
}
export async function snapshot(desde = 0) {
  const d = await dadosLentos();
  const ids = d.nomesGrupos.map((g) => g.id), hora = Date.now() - 3600000;
  return {
    db: dbOk, estado: estado(), msgs: total, uptime: Math.floor(process.uptime()), pessoas: d.pessoas, grupos: d.grupos, seq,
    nos: d.nos.map((p) => ({ nome: p.nome, xp: p.xp, moedas: p.moedas, rei: p.rei, foto: p.foto, g: ids.indexOf(p.grupo) })),
    nomesGrupos: d.nomesGrupos.map((g) => ({ nome: g.nome, membros: g.membros, foto: g.foto, atividade: eventos.filter((e) => e.jid === g.id && e.em > hora).length })),
    memorias: [...memorias].slice(-8).map(([jid, m]) => ({ tipo: jid.endsWith('@g.us') ? 'Memória de grupo' : 'Conversa privada', n: m.n, em: m.em })),
    eventos: eventos.filter((e) => e.id > desde).slice(-20).map((e) => ({ tipo: e.tipo, g: ids.indexOf(e.jid) })),
  };
}
const pagina = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>DN BOT ☣️</title>
<style>body{margin:0;background:#050208;overflow:hidden;color:#e9dcff;font:12px system-ui,sans-serif}canvas{display:block}
#c{touch-action:none}#topo,#base{position:fixed;left:0;right:0;text-align:center;pointer-events:none;padding:0 8px}
#topo{top:calc(10px + env(safe-area-inset-top))}#base{bottom:calc(8px + env(safe-area-inset-bottom))}
#estado{font-size:18px;letter-spacing:3px;text-shadow:0 0 14px currentColor}#eeg{width:min(100%,800px);height:52px;margin:auto}
button{pointer-events:auto;background:#1a0b33cc;color:#fff;border:1px solid #7c3aed;border-radius:18px;padding:7px 10px;margin:2px;font:inherit}button.on{background:#7c3aed}
#painel{position:fixed;right:10px;top:72px;max-width:70vw;background:#140828ee;border:1px solid #a855f7;border-radius:12px;padding:12px;white-space:pre-line;display:none}</style></head><body>
<div id="topo"><div id="estado">CONECTANDO</div><div id="info"></div></div><div id="painel"></div>
<div id="base"><canvas id="eeg" width="800" height="52"></canvas><small>Indicador visual de atividade computacional</small><div id="botoes"></div></div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
<script>
const $=id=>document.getElementById(id),fraco=innerWidth<700||(navigator.hardwareConcurrency||4)<=4;
const ren=new THREE.WebGLRenderer({antialias:!fraco});ren.setPixelRatio(Math.min(devicePixelRatio,fraco?1.5:2));ren.domElement.id='c';document.body.appendChild(ren.domElement);
const cena=new THREE.Scene();cena.fog=new THREE.FogExp2(0x050208,.025);const cam=new THREE.PerspectiveCamera(55,1,.1,100);
const mundo=new THREE.Group(),cerebro=new THREE.Group(),social=new THREE.Group(),mem=new THREE.Group();mundo.add(cerebro,social,mem);cena.add(mundo);
const V=(x,y,z)=>new THREE.Vector3(x,y,z),cores={frontal:[.72,.36,1],temporal:[.15,.9,1],occipital:[1,.42,.8],parietal:[.35,.5,1]};
function ponto(camada){const lado=Math.random()<.5?-1:1,t=Math.random()*6.283,p=Math.acos(2*Math.random()-1);
 const s=camada*(1+Math.sin(t*7+p*4)*.07+Math.sin(p*11+t*2)*.045);
 const x=Math.abs(Math.sin(p)*Math.cos(t))*1.15*s+.09,z=Math.sin(p)*Math.sin(t)*1.6*s;let y=Math.cos(p)*1.02*s;
 if(y<-.55)y=-.55-Math.random()*.08;return V(lado*x,y+.15,z)}
const regiao=v=>v.z>.65?cores.frontal:v.z<-.9?cores.occipital:v.y<.05?cores.temporal:cores.parietal;
function nuvem(lista,tam,op){const pos=[],cor=[];lista.forEach(v=>{const b=.55+Math.random()*.6,c=regiao(v);pos.push(v.x,v.y,v.z);cor.push(c[0]*b,c[1]*b,c[2]*b)});
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(cor,3));
 const m=new THREE.PointsMaterial({size:tam,vertexColors:true,transparent:true,opacity:op,blending:THREE.AdditiveBlending,depthWrite:false});const o=new THREE.Points(g,m);cerebro.add(o);return o}
const N=fraco?3500:8000,casca=Array.from({length:N},()=>ponto(1));
const pele=nuvem(casca,.042,.9);nuvem(Array.from({length:N/4},()=>ponto(.4+Math.random()*.45)),.03,.5);
nuvem(Array.from({length:500},()=>{const a=Math.random()*6.283,y=Math.random(),r=.32-y*.18;return V(Math.cos(a)*r,-.6-y*1.2,Math.sin(a)*r-.5-y*.2)}),.045,.9);
const fios=[],seg=[];for(let i=0;i<(fraco?600:1400);i++){const a=casca[i*2%N];let b=null,md=.5;for(let k=0;k<20;k++){const c=casca[Math.random()*N|0],d=a.distanceTo(c);if(d>.05&&d<md){md=d;b=c}}if(b){seg.push(a,b);fios.push([a,b])}}
const rede=new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(seg),new THREE.LineBasicMaterial({color:0xa855f7,transparent:true,opacity:.22,blending:THREE.AdditiveBlending,depthWrite:false}));cerebro.add(rede);
// sinapses: pontos que correm pelas fibras
const bola=new THREE.SphereGeometry(1,10,10),luz=c=>new THREE.MeshBasicMaterial({color:c,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false});
const faiscas=Array.from({length:fraco?25:60},()=>{const m=new THREE.Mesh(bola,luz(0xffffff));m.scale.setScalar(.018);cerebro.add(m);return {m,f:fios[Math.random()*fios.length|0],t:Math.random()}});
const TIPOS={recebida:[0x3b82f6,[0,.2,.4]],comando:[0x3b82f6,[0,.2,.4]],resposta:[0x22c55e,[0,0,1.4]],ia:[0xa855f7,[0,.6,1.1]],memoria:[0xfbbf24,[.9,-.1,.2]],erro:[0xef4444,[0,.2,0]]};
const pool=Array.from({length:8},()=>{const m=new THREE.Mesh(bola,luz(0));m.visible=false;mundo.add(m);return {m}}),fila=[];let energia=0,ultPulso=0,clarao=0;
function disparar(t){const e=fila[0],p=pool.find(x=>!x.m.visible);if(!e||!p||t-ultPulso<.25)return;fila.shift();ultPulso=t;const [cor,alvo]=TIPOS[e.tipo];
 p.alvo=V(...alvo);const g=social.userData.grupos&&social.userData.grupos[e.g];p.de=g?g.clone():V(Math.random()<.5?-5:5,Math.random()*4-2,2);
 if(e.tipo==='resposta'){const a=p.de;p.de=p.alvo;p.alvo=a}p.t=0;p.cor=cor;p.m.material.color.setHex(cor);p.m.visible=true;energia=Math.min(1,energia+.25);som()}
let ac=null,somOn=false;function som(){if(!somOn)return;const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=500+Math.random()*900;g.gain.setValueAtTime(.04,ac.currentTime);g.gain.exponentialRampToValueAtTime(.0001,ac.currentTime+.3);o.connect(g).connect(ac.destination);o.start();o.stop(ac.currentTime+.31)}
const clicaveis=[];
function cartao(grupo,pos,titulo,sub,foto,cor,esc,detalhe){const cv=document.createElement('canvas');cv.width=320;cv.height=96;const x=cv.getContext('2d'),tex=new THREE.CanvasTexture(cv);
 function pintar(img){x.clearRect(0,0,320,96);x.fillStyle='rgba(20,8,45,.82)';x.fillRect(4,8,312,80);x.strokeStyle=cor;x.lineWidth=3;x.strokeRect(4,8,312,80);
  const ini=img?84:16;if(img){x.save();x.beginPath();x.arc(46,48,30,0,7);x.clip();x.drawImage(img,16,18,60,60);x.restore()}
  x.fillStyle='#fff';x.font='bold 26px sans-serif';x.fillText(titulo.slice(0,17),ini,42,312-ini);x.fillStyle='#c4b5fd';x.font='20px sans-serif';x.fillText(sub,ini,72,312-ini);tex.needsUpdate=true}
 pintar();if(foto){const i=new Image();i.crossOrigin='anonymous';i.onload=()=>pintar(i);i.src=foto}
 const s=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false}));s.position.copy(pos);s.scale.set(1.8*esc,.54*esc,1);s.userData.detalhe=titulo+'\\n'+detalhe;grupo.add(s);clicaveis.push(s)}
function linha(g,a,b,cor,op){g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([a,b]),new THREE.LineBasicMaterial({color:cor,transparent:true,opacity:op,blending:THREE.AdditiveBlending,depthWrite:false})))}
function limpar(g){g.children.slice().forEach(o=>{g.remove(o);if(o.isSprite){o.material.map.dispose();clicaveis.splice(clicaveis.indexOf(o),1)}else o.geometry.dispose();o.material.dispose()})}
const esfera=(i,n,r)=>{const y=n>1?1-2*i/(n-1):0,k=Math.sqrt(1-y*y*.8),a=i*2.4;return V(Math.cos(a)*k*r,y*3,Math.sin(a)*k*r)};
function montarSocial(d){limpar(social);const gs=d.nomesGrupos.map((g,i)=>esfera(i,d.nomesGrupos.length,6.8));social.userData.grupos=gs;
 d.nomesGrupos.forEach((g,i)=>{linha(social,V(0,.2,0),gs[i],0x22d3ee,Math.min(.8,.2+g.atividade/50));cartao(social,gs[i],g.nome,g.membros+' membros',g.foto,'#22d3ee',1.1,g.membros+' participantes\\n'+g.atividade+' eventos na última hora')});
 const max=Math.max(1,...d.nos.map(p=>p.xp));d.nos.forEach((p,i)=>{const pos=esfera(i,d.nos.length,4.4),rei=p.rei;linha(social,V(0,.2,0),pos,rei?0xfbbf24:0x7c3aed,.3);if(gs[p.g])linha(social,pos,gs[p.g],0x22d3ee,.15);
  cartao(social,pos,(rei?'👑 ':'')+p.nome,p.xp+' XP, '+p.moedas+' moedas',p.foto,rei?'#fbbf24':'#a855f7',.75+.5*p.xp/max+(rei?.2:0),'Posição '+(i+1)+'\\n'+p.xp+' XP\\n'+p.moedas+' moedas');
  if(rei){const q=[];for(let k=0;k<60;k++)q.push(V((Math.random()-.5)*2,(Math.random()-.5)*.9,(Math.random()-.5)*2).add(pos));social.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(q),new THREE.PointsMaterial({color:0xfbbf24,size:.05})))}})}
function montarMem(d){limpar(mem);d.memorias.forEach((m,i)=>{const a=i/d.memorias.length*6.283,pos=V(Math.cos(a)*3.1,Math.sin(a*3)*1.6,Math.sin(a)*3.1),q=new Date(m.em).toLocaleString('pt-BR');
 linha(mem,V(Math.cos(a),.2,Math.sin(a)),pos,0xfbbf24,.4);cartao(mem,pos,m.tipo,m.n+' registros',null,'#fbbf24',.7,'Região: temporal\\nÚltimo registro: '+q+'\\nConteúdo privado, não exibido')})}
let desde=null,chaveS='',chaveM='';
async function atualizar(){if(!document.hidden){try{const r=await fetch('/cerebro/dados?desde='+(desde===null?1e12:desde),{cache:'no-store'});if(!r.ok)throw 0;const d=await r.json();
  if(desde!==null&&d.seq>=desde)fila.push(...d.eventos.slice(0,30-fila.length));desde=d.seq;
  $('estado').textContent=d.estado;$('estado').style.color=d.estado==='ERRO'?'#ef4444':'#c4b5fd';
  $('info').textContent=(d.db?'● online':'● banco indisponível')+' | '+d.pessoas+' usuários | '+d.grupos+' grupos | '+d.memorias.length+' memórias | '+d.msgs+' msgs | '+Math.floor(d.uptime/60)+' min';
  const s=JSON.stringify([d.nos,d.nomesGrupos]),m=JSON.stringify(d.memorias);if(s!==chaveS){chaveS=s;montarSocial(d)}if(m!==chaveM){chaveM=m;montarMem(d)}
 }catch(e){$('estado').textContent='SEM CONEXÃO'}}setTimeout(atualizar,3000)}
let pausa=false,gira=true,forte=true,ry=.5,rx=.15,vy=0,dist=11,alvoDist=11;const dedos=new Map();let mov=0,pinca=0;
function botao(txt,fn){const b=document.createElement('button');b.textContent=txt;b.onclick=()=>fn(b);$('botoes').appendChild(b);return b}
const vistas={Anatomia:[0,0,7],Neural:[0,0,5.5],'Memória':[0,1,11],Social:[1,0,15]},abas=[];
function ver(n){const [s,m,z]=vistas[n];social.visible=!!s;mem.visible=!!m;alvoDist=z;rede.material.opacity=n==='Neural'?.55:.22;pele.material.opacity=n==='Neural'?.45:.9;abas.forEach(b=>b.classList.toggle('on',b.textContent===n));$('painel').style.display='none'}
Object.keys(vistas).forEach(n=>abas.push(botao(n,()=>ver(n))));$('botoes').appendChild(document.createElement('br'));
botao('Som',b=>{somOn=!somOn;ac=ac||new (window.AudioContext||window.webkitAudioContext)();ac.resume();b.classList.toggle('on',somOn)});
botao('Pausar',b=>{pausa=!pausa;b.classList.toggle('on',pausa)});botao('Girar',b=>{gira=!gira;b.classList.toggle('on',gira)}).classList.add('on');
botao('Brilho',()=>{forte=!forte});botao('Resetar',()=>{ry=.5;rx=.15;vy=0;ver('Social')});
botao('Tela cheia',()=>{const d=document;d.fullscreenElement?d.exitFullscreen():d.documentElement.requestFullscreen&&d.documentElement.requestFullscreen()});
const el=ren.domElement,zoom=v=>alvoDist=Math.max(5,Math.min(20,v));
el.addEventListener('wheel',e=>zoom(alvoDist+e.deltaY*.01),{passive:true});
el.onpointerdown=e=>{el.setPointerCapture(e.pointerId);dedos.set(e.pointerId,e);mov=dedos.size>1?99:0;vy=0;pinca=0};
el.onpointermove=e=>{const a=dedos.get(e.pointerId);if(!a)return;dedos.set(e.pointerId,e);
 if(dedos.size===2){const [p,q]=[...dedos.values()],d=Math.hypot(p.clientX-q.clientX,p.clientY-q.clientY);if(pinca)zoom(alvoDist*pinca/d);pinca=d;return}
 const dx=e.clientX-a.clientX,dy=e.clientY-a.clientY;mov+=Math.abs(dx)+Math.abs(dy);ry+=dx*.008;vy=dx*.008;rx=Math.max(-1,Math.min(1,rx+dy*.006))};
el.onpointercancel=e=>dedos.delete(e.pointerId);
el.onpointerup=e=>{dedos.delete(e.pointerId);pinca=0;if(mov>8)return;const r=new THREE.Raycaster();r.setFromCamera({x:e.clientX/innerWidth*2-1,y:1-e.clientY/innerHeight*2},cam);
 const h=r.intersectObjects(clicaveis).find(h=>h.object.parent.visible);$('painel').style.display=h?'block':'none';if(h)$('painel').textContent=h.object.userData.detalhe};
function tamanho(){ren.setSize(innerWidth,innerHeight);cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix()}addEventListener('resize',tamanho);tamanho();
const ctx=$('eeg').getContext('2d');let antes=0,t=0,fase=0;
function anim(ms){requestAnimationFrame(anim);if(ms-antes<(fraco?32:15))return;const dt=Math.min(.05,(ms-antes)/1000);antes=ms;
 if(!pausa){t+=dt;energia*=Math.pow(.6,dt);clarao*=Math.pow(.05,dt);fase+=dt*(2+energia*10);disparar(t);
  if(!dedos.size){ry+=vy+(gira?dt*.18:0);vy*=.93}cerebro.scale.setScalar(1+Math.sin(t*1.8)*.018+clarao*.05);
  pele.material.size=(forte?.042:.028)*(1+energia*.5+Math.sin(t*3)*.08);
  faiscas.forEach(s=>{s.t+=dt*(.8+energia*3);if(s.t>1){s.t=0;s.f=fios[Math.random()*fios.length|0]}s.m.position.lerpVectors(s.f[0],s.f[1],s.t)});
  pool.forEach(p=>{if(!p.m.visible)return;p.t+=dt*.9;p.m.position.lerpVectors(p.de,p.alvo,Math.min(1,p.t));p.m.scale.setScalar(.12);if(p.t>=1){p.m.visible=false;clarao=1;rede.material.color.setHex(p.cor)}});
  if(clarao<.05)rede.material.color.setHex(0xa855f7);
  ctx.clearRect(0,0,800,52);ctx.strokeStyle='#a855f7';ctx.shadowColor='#a855f7';ctx.shadowBlur=8;ctx.beginPath();
  for(let x=0;x<=800;x+=3){const y=26+(Math.sin(x*.03+fase)+Math.sin(x*.083+fase*1.7)*energia)*(5+energia*9);x?ctx.lineTo(x,y):ctx.moveTo(x,y)}ctx.stroke()}
 mundo.rotation.set(rx,ry,0);dist+=(alvoDist*Math.max(1,.8/cam.aspect)-dist)*.07;cam.position.set(0,0,dist);ren.render(cena,cam)}
ver('Social');atualizar();requestAnimationFrame(anim);
</script></body></html>`;
export function handleCerebroHttp(req, res) {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/cerebro/dados') {
    snapshot(Number(url.searchParams.get('desde')) || 0).then((d) => {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(d));
    }).catch(() => { res.writeHead(503); res.end(); });
    return true;
  }
  if (url.pathname !== '/cerebro' && url.pathname !== '/cerebro/') return false;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(pagina);
  return true;
}
