// Cérebro do DN BOT: página 3D espectral servida pelo próprio bot
const pagina = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Cérebro do DN BOT ☣️</title>
<style>body{margin:0;background:radial-gradient(circle at 50% 42%,#1b0636,#050208 70%);color:#e8e4ff;font-family:sans-serif;overflow:hidden}
#titulo{position:fixed;top:14px;width:100%;text-align:center;font-size:22px;font-weight:bold;text-shadow:0 0 18px #a855f7;z-index:2}
#sub{position:fixed;top:46px;width:100%;text-align:center;color:#b9a8ff;font-size:13px;z-index:2}
#legenda{position:fixed;bottom:14px;width:100%;text-align:center;color:#8f7fd6;font-size:12px;z-index:2}
canvas{display:block}</style></head><body>
<div id="titulo">🧠 CÉREBRO DO DN BOT</div><div id="sub">DN Castro Lab ☣️ · memória viva</div>
<div id="legenda">arrasta pra girar · cada ponto é uma memória</div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
<script>
const cena=new THREE.Scene();const cam=new THREE.PerspectiveCamera(55,innerWidth/innerHeight,.1,100);cam.position.set(0,0.4,8.2);
const ren=new THREE.WebGLRenderer({antialias:true,alpha:true});ren.setSize(innerWidth,innerHeight);ren.setPixelRatio(Math.min(devicePixelRatio,2));document.body.appendChild(ren.domElement);
const grupo=new THREE.Group();cena.add(grupo);
// Cérebro: dois hemisférios alongados, achatados embaixo, sulcos por ruído
function pontoCerebro(){
  const lado=Math.random()<0.5?-1:1;
  let x,y,z,tent=0;
  do{
    const t=Math.random()*Math.PI*2,p=Math.acos(2*Math.random()-1);
    const sulco=1+Math.sin(t*7+p*4)*0.055+Math.sin(p*11)*0.04;
    x=Math.sin(p)*Math.cos(t)*1.05*sulco;
    y=Math.cos(p)*0.92*sulco;
    z=Math.sin(p)*Math.sin(t)*1.55*sulco;
    tent++;
  }while(y<-0.55&&tent<8);
  if(y<-0.55)y=-0.55-Math.random()*0.12;
  return [lado*(0.16+Math.abs(x)),y+0.15,z];
}
const N=5200,pos=new Float32Array(N*3),cor=new Float32Array(N*3);
const paleta=[[0.72,0.36,1],[0.25,0.85,1],[1,0.42,0.8],[0.62,0.45,1]];
for(let i=0;i<N;i++){const p=pontoCerebro();pos.set(p,i*3);
  const c=paleta[Math.floor(Math.random()*paleta.length)];
  const brilho=0.75+Math.random()*0.45;cor.set([c[0]*brilho,c[1]*brilho,c[2]*brilho],i*3);}
const geo=new THREE.BufferGeometry();
geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
geo.setAttribute('color',new THREE.BufferAttribute(cor,3));
grupo.add(new THREE.Points(geo,new THREE.PointsMaterial({size:0.05,vertexColors:true,transparent:true,opacity:0.95,blending:THREE.AdditiveBlending,depthWrite:false})));
// Tronco cerebral
const NT=500,posT=new Float32Array(NT*3);
for(let i=0;i<NT;i++){const a=Math.random()*Math.PI*2,r=Math.random()*0.3;
  posT.set([Math.cos(a)*r,-0.75-Math.random()*1.15,Math.sin(a)*r-0.55],i*3);}
const geoT=new THREE.BufferGeometry();geoT.setAttribute('position',new THREE.BufferAttribute(posT,3));
grupo.add(new THREE.Points(geoT,new THREE.PointsMaterial({size:0.05,color:0x38bdf8,transparent:true,opacity:0.9,blending:THREE.AdditiveBlending,depthWrite:false})));
// Sinapses curtas entre vizinhos
const linhas=[];
for(let i=0;i<900;i++){const a=Math.floor(Math.random()*N);
  let melhor=-1,md=0.55;
  for(let k=0;k<14;k++){const b=Math.floor(Math.random()*N);
    const d=Math.hypot(pos[a*3]-pos[b*3],pos[a*3+1]-pos[b*3+1],pos[a*3+2]-pos[b*3+2]);
    if(d<md&&d>0.05){md=d;melhor=b;}}
  if(melhor>=0)linhas.push(pos[a*3],pos[a*3+1],pos[a*3+2],pos[melhor*3],pos[melhor*3+1],pos[melhor*3+2]);}
const lg=new THREE.BufferGeometry();lg.setAttribute('position',new THREE.BufferAttribute(new Float32Array(linhas),3));
grupo.add(new THREE.LineSegments(lg,new THREE.LineBasicMaterial({color:0xa855f7,transparent:true,opacity:0.28,blending:THREE.AdditiveBlending})));
grupo.rotation.x=0.18;
let arrastando=false,px=0,py=0;
addEventListener('pointerdown',e=>{arrastando=true;px=e.clientX;py=e.clientY});
addEventListener('pointerup',()=>arrastando=false);
addEventListener('pointermove',e=>{if(!arrastando)return;grupo.rotation.y+=(e.clientX-px)*0.008;grupo.rotation.x+=(e.clientY-py)*0.006;px=e.clientX;py=e.clientY});
let t=0;function anim(){requestAnimationFrame(anim);t+=0.016;
if(!arrastando)grupo.rotation.y+=0.004;
const pulso=1+Math.sin(t*2.2)*0.03;grupo.scale.set(pulso,pulso,pulso);
ren.render(cena,cam)}anim();
addEventListener('resize',()=>{cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();ren.setSize(innerWidth,innerHeight)});
</script></body></html>`;
export function handleCerebroHttp(req, res) {
  if (!req.url.startsWith('/cerebro')) return false;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(pagina);
  return true;
}
