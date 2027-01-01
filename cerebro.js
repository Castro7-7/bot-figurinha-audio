// Cérebro do DN BOT: página 3D espectral servida pelo próprio bot
const pagina = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Cérebro do DN BOT ☣️</title>
<style>body{margin:0;background:#050208;color:#e8e4ff;font-family:sans-serif;overflow:hidden}
#titulo{position:fixed;top:14px;width:100%;text-align:center;font-size:22px;font-weight:bold;text-shadow:0 0 18px #a855f7}
#sub{position:fixed;top:46px;width:100%;text-align:center;color:#b9a8ff;font-size:13px}
#legenda{position:fixed;bottom:14px;width:100%;text-align:center;color:#8f7fd6;font-size:12px}
canvas{display:block}</style></head><body>
<div id="titulo">🧠 CÉREBRO DO DN BOT</div><div id="sub">DN Castro Lab ☣️ · memória viva</div>
<div id="legenda">arrasta pra girar · cada ponto é uma memória</div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
<script>
const cena=new THREE.Scene();const cam=new THREE.PerspectiveCamera(60,innerWidth/innerHeight,.1,100);cam.position.z=7;
const ren=new THREE.WebGLRenderer({antialias:true,alpha:true});ren.setSize(innerWidth,innerHeight);document.body.appendChild(ren.domElement);
const grupo=new THREE.Group();cena.add(grupo);
// forma de cérebro: dois hemisférios de pontos
const N=2600,pos=new Float32Array(N*3),cor=new Float32Array(N*3);
const cores=[[0.66,0.33,1],[0.2,0.9,1],[1,0.35,0.75],[0.55,1,0.4]];
for(let i=0;i<N;i++){const lado=i%2?1:-1;const t=Math.random()*Math.PI*2,p=Math.acos(2*Math.random()-1);
const r=1.55+Math.sin(t*5)*0.12+Math.random()*0.25;
pos[i*3]=lado*0.75+Math.sin(p)*Math.cos(t)*r*0.82;
pos[i*3+1]=Math.cos(p)*r*0.78;
pos[i*3+2]=Math.sin(p)*Math.sin(t)*r;
const c=cores[i%4];cor.set(c,i*3);}
const geo=new THREE.BufferGeometry();
geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
geo.setAttribute('color',new THREE.BufferAttribute(cor,3));
grupo.add(new THREE.Points(geo,new THREE.PointsMaterial({size:0.045,vertexColors:true,transparent:true,opacity:0.9})));
// sinapses: linhas entre pontos próximos
const linhas=[];for(let i=0;i<420;i++){const a=Math.floor(Math.random()*N),b=Math.floor(Math.random()*N);
linhas.push(pos[a*3],pos[a*3+1],pos[a*3+2],pos[b*3],pos[b*3+1],pos[b*3+2]);}
const lg=new THREE.BufferGeometry();lg.setAttribute('position',new THREE.BufferAttribute(new Float32Array(linhas),3));
grupo.add(new THREE.LineSegments(lg,new THREE.LineBasicMaterial({color:0x7c3aed,transparent:true,opacity:0.22})));
let arrastando=false,px=0,py=0,vel=0.004;
addEventListener('pointerdown',e=>{arrastando=true;px=e.clientX;py=e.clientY});
addEventListener('pointerup',()=>arrastando=false);
addEventListener('pointermove',e=>{if(!arrastando)return;grupo.rotation.y+=(e.clientX-px)*0.008;grupo.rotation.x+=(e.clientY-py)*0.008;px=e.clientX;py=e.clientY});
let t=0;function anim(){requestAnimationFrame(anim);t+=0.016;
if(!arrastando)grupo.rotation.y+=vel;
const pulso=1+Math.sin(t*2.2)*0.035;grupo.scale.set(pulso,pulso,pulso);
ren.render(cena,cam)}anim();
addEventListener('resize',()=>{cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();ren.setSize(innerWidth,innerHeight)});
</script></body></html>`;
export function handleCerebroHttp(req, res) {
  if (!req.url.startsWith('/cerebro')) return false;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(pagina);
  return true;
}
