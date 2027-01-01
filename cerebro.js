// Cérebro do DN BOT: página 3D limpa, dados reais do banco
let getDados = async () => ({});
export function setCerebroDados(fn) { getDados = fn; }
const pagina = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>DN BOT ☣️</title>
<style>body{margin:0;background:radial-gradient(circle at 50% 45%,#160536,#030108 72%);overflow:hidden;touch-action:none}
canvas{display:block;position:fixed;inset:0;z-index:0}</style></head><body>
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
<script>
const cena=new THREE.Scene();const cam=new THREE.PerspectiveCamera(55,innerWidth/innerHeight,.1,100);cam.position.set(0,0.3,10.5);
const ren=new THREE.WebGLRenderer({antialias:true});ren.setClearColor(0x050208,1);ren.setSize(innerWidth,innerHeight);ren.setPixelRatio(Math.min(devicePixelRatio,2));document.body.appendChild(ren.domElement);
const grupo=new THREE.Group();cena.add(grupo);
function pontoCerebro(){
  const lado=Math.random()<0.5?-1:1;let x,y,z,tent=0;
  do{const t=Math.random()*Math.PI*2,p=Math.acos(2*Math.random()-1);
    const sulco=1+Math.sin(t*7+p*4)*0.055+Math.sin(p*11)*0.04;
    x=Math.sin(p)*Math.cos(t)*1.05*sulco;y=Math.cos(p)*0.92*sulco;z=Math.sin(p)*Math.sin(t)*1.55*sulco;tent++;
  }while(y<-0.55&&tent<8);
  if(y<-0.55)y=-0.55-Math.random()*0.12;
  return [lado*(0.16+Math.abs(x)),y+0.15,z];
}
let pontos=null,linhasMesh=null;
function montar(intensidade){
  if(pontos){grupo.remove(pontos);grupo.remove(linhasMesh);}
  const N=4200+Math.min(3800,intensidade*40);
  const pos=new Float32Array(N*3),cor=new Float32Array(N*3);
  for(let i=0;i<N;i++){const p=pontoCerebro();pos.set(p,i*3);
    // regioes: frontal roxo, temporal ciano, occipital rosa, parietal azul
    const c=p[2]>0.7?[0.72,0.36,1]:p[2]<-0.9?[1,0.42,0.8]:p[1]<0?[0.25,0.85,1]:[0.4,0.55,1];
    const b=0.75+Math.random()*0.45;
    cor.set([c[0]*b,c[1]*b,c[2]*b],i*3);}
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.BufferAttribute(cor,3));
  pontos=new THREE.Points(geo,new THREE.PointsMaterial({size:0.05,vertexColors:true,transparent:true,opacity:0.95,blending:THREE.AdditiveBlending,depthWrite:false}));
  grupo.add(pontos);
  const linhas=[];
  for(let i=0;i<1000;i++){const a=Math.floor(Math.random()*N);let melhor=-1,md=0.55;
    for(let k=0;k<14;k++){const b=Math.floor(Math.random()*N);
      const d=Math.hypot(pos[a*3]-pos[b*3],pos[a*3+1]-pos[b*3+1],pos[a*3+2]-pos[b*3+2]);
      if(d<md&&d>0.05){md=d;melhor=b;}}
    if(melhor>=0)linhas.push(pos[a*3],pos[a*3+1],pos[a*3+2],pos[melhor*3],pos[melhor*3+1],pos[melhor*3+2]);}
  const lg=new THREE.BufferGeometry();lg.setAttribute('position',new THREE.BufferAttribute(new Float32Array(linhas),3));
  linhasMesh=new THREE.LineSegments(lg,new THREE.LineBasicMaterial({color:0xa855f7,transparent:true,opacity:0.28,blending:THREE.AdditiveBlending}));
  grupo.add(linhasMesh);
}
montar(30);
let ultimoPulsoVisto=0;
function carregar(){fetch('/cerebro/dados').then(r=>r.json()).then(d=>{
  montar((d.grupos||0)*3+(d.pessoas||0));nos(d.nos||[]);gruposNos(d.nomesGrupos||[]);memoriasNos(d.memorias||[]);
  if(d.pulso&&d.pulso!==ultimoPulsoVisto){ultimoPulsoVisto=d.pulso;pulso();}
}).catch(()=>{});}
carregar();const hud=document.createElement('div');
hud.style.cssText='position:fixed;top:14px;left:14px;color:#c4b5fd;font-family:monospace;font-size:12px;text-shadow:0 0 10px #a855f7;z-index:10;pointer-events:none';
document.body.appendChild(hud);
let ultimoEvento=0;
setInterval(()=>{fetch('/cerebro/dados').then(r=>r.json()).then(d=>{
  hud.textContent='● '+(d.estado||'AGUARDANDO')+' · '+d.pessoas+' usuários · '+d.grupos+' grupos · '+d.msgs+' msgs · uptime '+Math.floor((d.uptime||0)/60)+'min';
  (d.eventos||[]).filter(e=>e.em>ultimoEvento).forEach(e=>{ultimoEvento=e.em;
    pulso(e.tipo==='ia'?0xa855f7:e.tipo==='erro'?0xef4444:0x38bdf8);});
}).catch(()=>{hud.textContent='● sem conexão';});},3000);
let pausado=false,girarAuto=true;
function botao(txt,left,fn){const b=document.createElement('button');b.textContent=txt;
  b.style.cssText='position:fixed;bottom:16px;left:'+left+'px;background:rgba(30,10,60,.7);color:#fff;border:1px solid #a855f7;border-radius:50%;width:48px;height:48px;font-size:18px;z-index:3';
  b.onclick=fn;document.body.appendChild(b);return b;}
botao('⏸',124,()=>{pausado=!pausado;});
botao('🔄',188,()=>{girarAuto=!girarAuto;});
botao('🎯',252,()=>{alvoY=0;alvoX=0.15;cam.position.z=10.5;});
addEventListener('wheel',e=>{cam.position.z=Math.max(5.5,Math.min(16,cam.position.z+e.deltaY*0.01));});
function pulso(corPulso){
  const m=new THREE.Mesh(new THREE.SphereGeometry(0.14,16,16),
    new THREE.MeshBasicMaterial({color:corPulso||0x67e8f9,transparent:true,opacity:0.95,blending:THREE.AdditiveBlending}));
  const ang=Math.random()*Math.PI*2;m.position.set(Math.cos(ang)*4,Math.sin(ang)*2,Math.sin(ang)*4);
  grupo.add(m);pulsos.push(m);tocarSinapse();
}
const pulsos=[];
function cartao(titulo,sub,foto,dourado){
  const cv=document.createElement('canvas');cv.width=256;cv.height=96;const cx=cv.getContext('2d');
  cx.fillStyle=dourado?'rgba(60,40,4,0.8)':'rgba(20,8,45,0.72)';
  cx.strokeStyle=dourado?'#fbbf24':'rgba(168,85,247,0.9)';cx.lineWidth=3;
  cx.beginPath();cx.roundRect(4,14,248,68,18);cx.fill();cx.stroke();
  cx.fillStyle='#fff';cx.font='bold 28px sans-serif';cx.textAlign='center';
  cx.fillText(String(titulo).slice(0,16),150,48);
  cx.fillStyle='#c4b5fd';cx.font='21px sans-serif';cx.fillText(sub,150,74);
  const tex=new THREE.CanvasTexture(cv);
  if(foto){const im=new Image();im.crossOrigin='anonymous';
    im.onload=()=>{cx.save();cx.beginPath();cx.arc(36,48,20,0,7);cx.clip();
      cx.drawImage(im,16,28,40,40);cx.restore();tex.needsUpdate=true;};im.src=foto;}
  return tex;
}
function gruposNos(lista){
  lista.forEach((g,i)=>{
    const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:cartao(g.nome,g.membros+' membros',g.foto,false),transparent:true,depthWrite:false}));
    const ang=(i/Math.max(lista.length,1))*Math.PI*2;
    sp.position.set(Math.cos(ang)*7.2,Math.cos(i*1.7)*2.8,Math.sin(ang)*7.2);
    sp.scale.set(2.1,0.79,1);sp.userData={titulo:g.nome,sub:g.membros+' membros'};grupo.add(sp);clicaveis.push(sp);
    const lg2=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0,0.2,0),sp.position.clone()]);
    grupo.add(new THREE.Line(lg2,new THREE.LineBasicMaterial({color:0x38bdf8,transparent:true,opacity:0.3,blending:THREE.AdditiveBlending})));
  });
}
function memoriasNos(lista){
  lista.forEach((m,i)=>{
    const cv=document.createElement('canvas');cv.width=320;cv.height=80;const cx=cv.getContext('2d');
    cx.fillStyle='rgba(8,20,40,0.66)';cx.strokeStyle='rgba(56,189,248,0.8)';cx.lineWidth=2;
    cx.beginPath();cx.roundRect(4,10,312,60,16);cx.fill();cx.stroke();
    cx.fillStyle='#bae6fd';cx.font='italic 22px sans-serif';cx.textAlign='center';
    cx.fillText(String(m).slice(0,30),160,48);
    const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(cv),transparent:true,depthWrite:false}));
    const ang=(i/Math.max(lista.length,1))*Math.PI*2+0.4;
    sp.position.set(Math.cos(ang)*6.2,Math.sin(i*2.1)*3.2,Math.sin(ang)*6.2);
    sp.scale.set(2.2,0.55,1);grupo.add(sp);
  });
}
const clicaveis=[];
let audioCtx=null,somLigado=false;
function tocarSinapse(){if(!somLigado||!audioCtx)return;
  const o=audioCtx.createOscillator(),g=audioCtx.createGain();
  o.frequency.value=600+Math.random()*900;g.gain.setValueAtTime(0.05,audioCtx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001,audioCtx.currentTime+0.35);
  o.connect(g).connect(audioCtx.destination);o.start();o.stop(audioCtx.currentTime+0.36);}
const btnSom=document.createElement('button');btnSom.textContent='🔊';
btnSom.style.cssText='position:fixed;bottom:16px;right:16px;background:rgba(30,10,60,.7);color:#fff;border:1px solid #a855f7;border-radius:50%;width:48px;height:48px;font-size:20px;z-index:3';
btnSom.onclick=()=>{somLigado=!somLigado;if(somLigado&&!audioCtx)audioCtx=new (window.AudioContext||window.webkitAudioContext)();btnSom.textContent=somLigado?'🔊':'🔇';};
document.body.appendChild(btnSom);
const btnFull=document.createElement('button');btnFull.textContent='⛶';
btnFull.style.cssText='position:fixed;bottom:16px;left:16px;background:rgba(30,10,60,.7);color:#fff;border:1px solid #a855f7;border-radius:50%;width:48px;height:48px;font-size:20px;z-index:3';
btnFull.onclick=()=>{if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen();};
document.body.appendChild(btnFull);
const painel=document.createElement('div');
painel.style.cssText='position:fixed;top:16px;left:50%;transform:translateX(-50%);background:rgba(20,8,45,.85);border:1px solid #a855f7;border-radius:16px;padding:12px 22px;color:#fff;font-family:sans-serif;text-align:center;display:none;z-index:3';
document.body.appendChild(painel);
addEventListener('click',e=>{
  const mouse=new THREE.Vector2((e.clientX/innerWidth)*2-1,-(e.clientY/innerHeight)*2+1);
  const ray=new THREE.Raycaster();ray.setFromCamera(mouse,cam);
  const hit=ray.intersectObjects(clicaveis)[0];
  if(hit){painel.innerHTML='<b>'+hit.object.userData.titulo+'</b><br>'+hit.object.userData.sub;painel.style.display='block';
    setTimeout(()=>painel.style.display='none',3500);}
});
function nos(lista){
  lista.forEach((p,i)=>{
    const cv=document.createElement('canvas');cv.width=256;cv.height=96;
    const cx=cv.getContext('2d');
    cx.fillStyle='rgba(20,8,45,0.72)';cx.strokeStyle=p.rei?'#fbbf24':'rgba(168,85,247,0.9)';cx.lineWidth=p.rei?5:3;
    cx.beginPath();cx.roundRect(4,14,248,68,18);cx.fill();cx.stroke();
    cx.fillStyle='#fff';cx.font='bold 30px sans-serif';cx.textAlign='center';
    cx.fillText(String(p.nome).slice(0,16),150,48);
    if(p.foto){const im=new Image();im.crossOrigin='anonymous';
      im.onload=()=>{cx.save();cx.beginPath();cx.arc(36,48,20,0,7);cx.clip();
        cx.drawImage(im,16,28,40,40);cx.restore();tex.needsUpdate=true;};
      im.src=p.foto;}
    cx.fillStyle='#c4b5fd';cx.font='22px sans-serif';
    cx.fillText(p.xp+' XP · '+p.moedas+' moedas',150,74);
    const tex=new THREE.CanvasTexture(cv);
    const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false}));
    const ang=(i/lista.length)*Math.PI*2, raio=4.6+(i%4)*0.9;
    sp.position.set(Math.cos(ang)*raio,Math.sin(i*2.4)*1.5,Math.sin(ang)*raio);
    const esc=1.25+Math.min(1.1,(p.xp||0)/2500);sp.scale.set(1.7*esc,0.64*esc,1);sp.userData={titulo:(p.rei?'👑 ':'')+p.nome,sub:p.xp+' XP · '+p.moedas+' moedas'};grupo.add(sp);clicaveis.push(sp);
    const lg2=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0,0.2,0),sp.position.clone()]);
    grupo.add(new THREE.Line(lg2,new THREE.LineBasicMaterial({color:0x7c3aed,transparent:true,opacity:0.35,blending:THREE.AdditiveBlending})));
  });
}
// tronco
const NT=500,posT=new Float32Array(NT*3);
for(let i=0;i<NT;i++){const a=Math.random()*Math.PI*2,r=Math.random()*0.3;
  posT.set([Math.cos(a)*r,-0.75-Math.random()*1.15,Math.sin(a)*r-0.55],i*3);}
const geoT=new THREE.BufferGeometry();geoT.setAttribute('position',new THREE.BufferAttribute(posT,3));
grupo.add(new THREE.Points(geoT,new THREE.PointsMaterial({size:0.05,color:0x38bdf8,transparent:true,opacity:0.9,blending:THREE.AdditiveBlending,depthWrite:false})));
grupo.rotation.x=0.15;
// arrastar com inércia, sem travar
let alvoY=0,alvoX=0.15,arrastando=false,px=0,py=0,velY=0.004;
addEventListener('pointerdown',e=>{arrastando=true;px=e.clientX;py=e.clientY;velY=0});
addEventListener('pointerup',()=>{arrastando=false});
addEventListener('pointercancel',()=>{arrastando=false});
addEventListener('pointermove',e=>{if(!arrastando)return;
  const dx=e.clientX-px,dy=e.clientY-py;px=e.clientX;py=e.clientY;
  alvoY+=dx*0.008;alvoX=Math.max(-1.1,Math.min(1.1,alvoX+dy*0.006));velY=dx*0.0006;});
const eeg=document.createElement('canvas');eeg.width=900;eeg.height=90;
eeg.style.cssText='position:fixed;bottom:76px;left:50%;transform:translateX(-50%);width:min(92vw,900px);height:64px;opacity:.85;z-index:2;pointer-events:none';
document.body.appendChild(eeg);const ectx=eeg.getContext('2d');let fase=0,atividade=0.3;
const pensamento=document.createElement('div');
pensamento.style.cssText='position:fixed;top:18px;left:50%;transform:translateX(-50%);color:#c4b5fd;font-family:monospace;font-size:14px;text-shadow:0 0 12px #a855f7;z-index:2;text-align:center;max-width:92vw';
document.body.appendChild(pensamento);
setInterval(()=>{fetch('/cerebro/dados').then(r=>r.json()).then(d=>{
  atividade=Math.min(1,0.25+((Date.now()-(d.pulso||0))<20000?0.65:0));
  const mem=(d.memorias||[]).slice(-1)[0];
  pensamento.textContent=mem?'💭 '+mem:'';
}).catch(()=>{});},5000);
function desenhaEeg(){
  const hora=new Date().getHours(),dormindo=hora>=2&&hora<6;
  ectx.clearRect(0,0,900,90);ectx.strokeStyle=dormindo?'#38bdf8':'#a855f7';ectx.lineWidth=2;ectx.beginPath();
  for(let x=0;x<900;x++){const f=dormindo?0.012:0.02+atividade*0.05;
    const amp=dormindo?26:10+atividade*26;
    const y=45+Math.sin(x*f+fase)*amp*Math.sin(x*0.004+fase*0.3)+(Math.random()-0.5)*atividade*7;
    x===0?ectx.moveTo(x,y):ectx.lineTo(x,y);}
  ectx.stroke();fase+=dormindo?0.06:0.14+atividade*0.25;
}
let t=0;function anim(){requestAnimationFrame(anim);t+=0.016;desenhaEeg();
  if(!arrastando&&!pausado&&girarAuto){alvoY+=velY;velY+=(0.004-velY)*0.01;}
  grupo.rotation.y+=(alvoY-grupo.rotation.y)*0.12;
  grupo.rotation.x+=(alvoX-grupo.rotation.x)*0.12;
  const pulso=1+Math.sin(t*2.2)*0.03;grupo.scale.set(pulso,pulso,pulso);
  for(let i=pulsos.length-1;i>=0;i--){const m=pulsos[i];m.position.lerp(new THREE.Vector3(0,0.2,0),0.06);
    if(m.position.length()<0.4){grupo.remove(m);pulsos.splice(i,1);}}
  ren.render(cena,cam)}anim();
addEventListener('resize',()=>{cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();ren.setSize(innerWidth,innerHeight)});
</script></body></html>`;
export function handleCerebroHttp(req, res) {
  if (req.url.startsWith('/cerebro/dados')) {
    getDados().then((d) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(d));
    }).catch(() => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{}'); });
    return true;
  }
  if (!req.url.startsWith('/cerebro')) return false;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(pagina);
  return true;
}
