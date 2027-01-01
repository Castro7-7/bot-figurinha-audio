// Cérebro do DN BOT: página 3D limpa, dados reais do banco
let getDados = async () => ({});
export function setCerebroDados(fn) { getDados = fn; }
const pagina = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>DN BOT ☣️</title>
<style>body{margin:0;background:radial-gradient(circle at 50% 45%,#160536,#030108 72%);overflow:hidden;touch-action:none}
canvas{display:block}</style></head><body>
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
<script>
const cena=new THREE.Scene();const cam=new THREE.PerspectiveCamera(55,innerWidth/innerHeight,.1,100);cam.position.set(0,0.3,8.4);
const ren=new THREE.WebGLRenderer({antialias:true,alpha:true});ren.setSize(innerWidth,innerHeight);ren.setPixelRatio(Math.min(devicePixelRatio,2));document.body.appendChild(ren.domElement);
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
  const paleta=[[0.72,0.36,1],[0.25,0.85,1],[1,0.42,0.8],[0.62,0.45,1]];
  for(let i=0;i<N;i++){pos.set(pontoCerebro(),i*3);
    const c=paleta[Math.floor(Math.random()*paleta.length)],b=0.75+Math.random()*0.45;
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
fetch('/cerebro/dados').then(r=>r.json()).then(d=>{montar((d.grupos||0)*3+(d.pessoas||0));nos(d.nos||[]);}).catch(()=>{});
function nos(lista){
  lista.forEach((p,i)=>{
    const cv=document.createElement('canvas');cv.width=256;cv.height=96;
    const cx=cv.getContext('2d');
    cx.fillStyle='rgba(20,8,45,0.72)';cx.strokeStyle='rgba(168,85,247,0.9)';cx.lineWidth=3;
    cx.beginPath();cx.roundRect(4,14,248,68,18);cx.fill();cx.stroke();
    cx.fillStyle='#fff';cx.font='bold 30px sans-serif';cx.textAlign='center';
    cx.fillText(String(p.nome).slice(0,16),150,48);
    if(p.foto){const im=new Image();im.crossOrigin='anonymous';
      im.onload=()=>{cx.save();cx.beginPath();cx.arc(42,48,28,0,7);cx.clip();
        cx.drawImage(im,14,20,56,56);cx.restore();tex.needsUpdate=true;};
      im.src=p.foto;}
    cx.fillStyle='#c4b5fd';cx.font='22px sans-serif';
    cx.fillText(p.xp+' XP · '+p.moedas+' moedas',150,74);
    const tex=new THREE.CanvasTexture(cv);
    const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false}));
    const ang=(i/lista.length)*Math.PI*2, raio=3.6+(i%3)*0.55;
    sp.position.set(Math.cos(ang)*raio,Math.sin(i*2.4)*1.5,Math.sin(ang)*raio);
    sp.scale.set(1.7,0.64,1);grupo.add(sp);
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
let t=0;function anim(){requestAnimationFrame(anim);t+=0.016;
  if(!arrastando){alvoY+=velY;velY+=(0.004-velY)*0.01;}
  grupo.rotation.y+=(alvoY-grupo.rotation.y)*0.12;
  grupo.rotation.x+=(alvoX-grupo.rotation.x)*0.12;
  const pulso=1+Math.sin(t*2.2)*0.03;grupo.scale.set(pulso,pulso,pulso);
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
