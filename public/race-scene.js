import * as T from '/vendor/three.module.js';
import { makeFighter } from './fight-models.js';
import { batchMeshes } from './fight-scene.js';
import { advanceFinisher, finishLine as finish, hasCrossed, replayPosition } from './race-motion.js';

const lane = 2.24;
const start = 5;
const zAt = n => start + n * (finish - start) / 5;
const laneX = i => (i - 2) * lane;
const standard = (color, extra) => new T.MeshStandardMaterial({color,roughness:.72,...extra});
const solid = color => new T.MeshBasicMaterial({color});
const cube = new T.BoxGeometry(1,1,1);
const lerp = T.MathUtils.lerp;
const smooth = (a,b,s,dt) => lerp(a,b,1-Math.exp(-s*dt));

function mesh(group, geometry, material, x, y, z) {
  const m=new T.Mesh(geometry,material);
  m.position.set(x,y,z);
  group.add(m);
  return m;
}
function box(group,mat,x,y,z,w,h,d) {
  const m=mesh(group,cube,mat,x,y,z);
  m.scale.set(w,h,d);
  return m;
}

function sign(group,text,subtitle,x,y,z,w,h) {
  const canvas=document.createElement('canvas');
  canvas.width=1024; canvas.height=256;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#17283e';ctx.fillRect(0,0,1024,256);
  ctx.fillStyle='#f9ff72';ctx.fillRect(0,0,1024,9);ctx.fillRect(0,247,1024,9);
  ctx.textAlign='center';ctx.fillStyle='#faffeb';ctx.font='italic 900 106px sans-serif';ctx.fillText(text,512,123,950);
  ctx.fillStyle='#f9ff72';ctx.font='700 34px monospace';ctx.fillText(subtitle,512,194);
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  mesh(group,new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:texture}),x,y,z);
}

export class RaceScene {
  constructor(container,fighters,onLost) {
    this.container=container;
    this.scene=new T.Scene();
    this.scene.background=new T.Color('#acd9e6');
    this.scene.fog=new T.Fog('#acd9e6',35,95);
    this.camera=new T.PerspectiveCamera(43,1,.1,120);
    this.renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.45));
    this.renderer.toneMapping=T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=1.35;
    this.renderer.domElement.setAttribute('aria-hidden','true');
    container.append(this.renderer.domElement);
    this.renderer.domElement.addEventListener('webglcontextlost',()=>{
      this.cancelCrossing();
      onLost();
    });
    this.resize=new ResizeObserver(()=>{
      const {clientWidth:w,clientHeight:h}=container;
      this.camera.aspect=Math.max(1,w)/Math.max(1,h);
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w,h,false);
    });
    this.resize.observe(container);
    const sun=new T.DirectionalLight('#fff1d5',3.3);
    sun.position.set(-6,12,9);
    const rim=new T.DirectionalLight('#fcfbff',1.6);
    rim.position.set(6,6,-11);
    this.scene.add(new T.HemisphereLight('#fcf6ff','#67718c',2.3),sun,rim);
    this.build(fighters);
    this.runners=fighters.map((config,i)=>{
      const rig=makeFighter(config);
      rig.base.visible=false;
      rig.shield.visible=false;
      for(const arm of rig.arms) {
        const weapon=arm.getObjectByName('halberd');
        if(weapon) weapon.visible=false;
      }
      batchMeshes(rig.body,true);
      rig.root.scale.setScalar(.9);
      const shadow=mesh(this.scene,new T.CircleGeometry(.68,30),new T.MeshBasicMaterial({color:'#181d38',transparent:true,opacity:.32}),laneX(i),.042,start);
      shadow.rotation.x=-Math.PI/2;
      shadow.scale.y=.67;
      this.scene.add(rig.root);
      return {rig,shadow,id:config.id,index:i,z:start,target:start,pass:0};
    });
    this.mode='ready';
    this.center=start;
    this.focus=new T.Vector3(0,1,start-.55);
    this.camera.position.set(10,6.7,17.8);
    this.prev=performance.now();
    this.reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.loop=this.loop.bind(this);
    this.renderer.setAnimationLoop(this.loop);
  }

  build(fighters) {
    const world=new T.Group();
    this.scene.add(world);
    const slate=standard('#283853'),cream=solid('#d9f1fa'),lime=solid('#eff871'),
      rail=standard('#48628a'), turf=standard('#6badad'), off=solid('#374761');
    box(world,turf,0,-.75,-9,88,.45,87);
    box(world,slate,0,-.36,-8,13.1,.72,36.5);
    for(const [i,f] of fighters.entries()) {
      const tint=new T.Color(f.color).lerp(new T.Color('#2f3b59'),.63);
      box(world,standard(tint),laneX(i),0,-8,2.19,.04,36);
      for(let z=7;z>=-25;z-=1.75) {
        box(world,cream,laneX(i)-1.1,.031,z,.035,.018,.77);
      }
      box(world,solid(f.color),laneX(i),.053,6.25,1.35,.025,.10);
      for(let n=0;n<3;n++) {
        box(world,cream,laneX(i),.042,7.05+n*.21,.28,.022,.04);
      }
    }
    for(const z of [start,finish]) {
      for(let i=0;i<22;i++) for(let j=0;j<2;j++) {
        box(world,(i+j)%2?slate:cream,(i-10.5)*.50,.038,z+(j-.5)*.28,.50,.022,.28);
      }
    }
    for(let gate=1;gate<=5;gate++) {
      const z=zAt(gate);
      for(const side of [-1,1]) {
        box(world,slate,side*5.82,1.6,z,.36,3.2,.40);
        box(world,lime,side*5.82,1.79,z+.22,.10,1.95,.032);
        box(world,rail,side*5.82,.15,z,.73,.25,.91);
      }
      box(world,slate,0,3.2,z,12,.46,.46);
      box(world,lime,0,3.43,z,12,.045,.50);
      sign(world,gate===5?'FINISH':`GATE 0${gate}`,gate===5?'ALL TESTS PASSED':`UNIT TEST / 0${gate}`,0,3.23,z+.24,2.25,.57);
    }
    this.gateLamps=Array.from({length:5},(_,i)=>
      Array.from({length:5},(_,j)=>box(this.scene,off,laneX(i),2.97,zAt(j+1)+.25,.72,.10,.047)));
    this.off=off;
    this.passMats=fighters.map(f=>solid(f.color));
    for(const side of [-1,1]) {
      box(world,rail,side*6.47,.24,-8,.17,.48,36.5);
      box(world,cream,side*6.49,.50,-8,.18,.065,36.5);
      for(let z=9;z>=-24;z-=2.1) box(world,lime,side*6.42,.32,z,.05,.10,.53);
      for(let row=0;row<5;row++) {
        box(world,row%2?rail:slate,side*(9+row*.54),.13+row*.25,-9,1.1,.31,31);
        for(let col=0;col<37;col++) {
          if((col+row*3)%6===0) continue;
          const mat=[cream,turf,rail,lime][(row*11+col*13+Math.floor(col/3))%4];
          box(world,mat,side*(9.1+row*.54),.38+row*.25,5-col*.78,.29,.20,.25);
        }
      }
      for(let z=2;z>=-23;z-=12) {
        box(world,rail,side*8,2.7,z,.17,5.5,.17);
        box(world,slate,side*8,5.35,z,1.65,.62,.24);
        for(let i=0;i<5;i++) box(world,cream,side*8+(i-2)*.28,5.35,z+.15,.23,.32,.08);
      }
      for(let i=0;i<18;i++) {
        const z=12-i*3.4,x=side*(15+(i*13%7));
        const h=1.6+(i*19%6)*.55;
        box(world,standard(i%2?'#8fa9c6':'#94bdcd'),x,h/2-.5,z,1.7,h,2);
        box(world,cream,x,h-.43,z,1.6,.08,1.9);
      }
    }
    sign(world,'BUILD / BREAK / SHIP','THE INTELLIGENCE GAMES',0,6.24,-29,11.5,2.8);
    box(world,slate,-5.4,2.8,-29,.45,5.6,.48);
    box(world,slate,5.4,2.8,-29,.45,5.6,.48);
    batchMeshes(world);
    this.podium=new T.Group();
    this.podium.visible=false;
    this.scene.add(this.podium);
    const gold=standard('#edc65f'), silver=standard('#a7c9de'), bronze=standard('#ca8660');
    this.dais=[
      box(this.podium,gold,0,.62,4,2.5,1.24,2.45),
      box(this.podium,silver,-2.7,.41,4,2.5,.82,2.45),
      box(this.podium,bronze,2.7,.27,4,2.5,.54,2.45),
    ];
    this.podiumLabels=this.dais.map((d,i)=>{
      sign(this.podium,`0${i+1}`,'PLACE',d.position.x,d.position.y,5.24,1.1,.34);
      return this.podium.children.at(-1);
    });
    this.confetti=Array.from({length:48},(_,i)=>box(this.podium,[lime,cream,solid('#e294f3')][i%3],0,0,0,.12,.22,.015));
  }

  setMode(mode) {
    this.mode=mode;
    if(mode==='entrance') for(const r of this.runners) {
      r.z=start+3.3;
      r.target=start;
    }
    if(mode==='ready'||mode==='entrance') {
      this.cancelCrossing();
      this.finishSnapshot=null;
      this.podium.visible=false;
      for(const r of this.runners) this.progress(r.id,0);
    }
  }
  progress(id,passed) {
    const r=this.runners.find(p=>p.id===id);
    if(!r) return;
    r.pass=passed;
    r.target=zAt(passed)-(passed===5?.95:0);
    this.gateLamps[r.index].forEach((m,i)=>{m.material=i<passed?this.passMats[r.index]:this.off;});
  }
  firstFinish(ids) {
    return this.playCrossing('first-finish',ids);
  }
  recapFinish(ids) {
    if(!this.finishSnapshot)return;
    for(const position of this.finishSnapshot) {
      const r=this.runners.find(r=>r.id===position.id);
      this.progress(r.id,position.pass);
      Object.assign(r,replayPosition(position,ids));
    }
    this.center=finish+1;
    this.camera.position.set(9.4,7.2,this.center+11.8);
    return this.playCrossing('finish',ids);
  }
  playCrossing(mode,ids) {
    this.mode=mode;
    return new Promise(resolve=>{this.crossing={ids,resolve};});
  }
  cancelCrossing() {
    this.crossing?.resolve();
    this.crossing=null;
  }
  celebrate(ranking) {
    this.mode='podium';
    this.podium.visible=true;
    this.center=3.7;
    this.camera.position.set(.85,4.6,3.7+this.podiumDistance());
    const qualifiers=ranking.filter(p=>p.finished!==null&&p.place<4);
    this.dais.forEach((d,i)=>{d.visible=this.podiumLabels[i].visible=qualifiers.some(p=>p.place===i+1);});
    for(const r of this.runners) {
      const result=ranking.find(p=>p.id===r.id);
      const d=this.dais[result.place-1];
      const ties=qualifiers.filter(p=>p.place===result.place);
      const j=ties.indexOf(result);
      r.podium=j>=0&&d ? {x:d.position.x+(j-(ties.length-1)/2)*.87,y:d.scale.y,z:4,scale:ties.length>1?.66:.90} :
        {x:laneX(r.index),y:0,z:1.6,scale:.78};
    }
  }
  podiumDistance() {return this.camera.aspect<1.26?15:11.8;}
  loop() {
    const now=performance.now();
    const dt=Math.min(.25,(now-this.prev)/1000);
    this.prev=now;
    const t=now/1000;
    const podium=this.mode==='podium';
    const slow=this.mode==='finish'||this.mode==='first-finish';
    for(const r of this.runners) {
      const crossing=this.crossing?.ids.includes(r.id);
      r.z=crossing?advanceFinisher(r.z,r.target,dt):smooth(r.z,r.target,4.1,dt);
      const running=Math.abs(r.z-r.target)>.15&&!podium;
      const step=this.reduced?0:Math.sin(t*(crossing?9:17)+r.index*1.7)*(running?.58:0);
      const root=r.rig.root;
      root.position.set(podium?r.podium.x:laneX(r.index),(podium?r.podium.y:0)+Math.abs(step)*.20,podium?r.podium.z:r.z);
      root.scale.setScalar(podium?r.podium.scale:.9);
      root.rotation.y=podium?.10:running?2.6:.56;
      r.rig.body.rotation.x=running?.18:0;
      r.rig.legs.forEach((pivot,i)=>{pivot.rotation.x=step*(i?1:-1);});
      r.rig.arms.forEach((pivot,i)=>{pivot.rotation.x=-step*(i?1:-1)-(podium&&r.podium.y?.55:0);});
      r.shadow.visible=!podium;
      r.shadow.position.z=r.z;
    }
    if(podium&&!this.reduced) this.confetti.forEach((m,i)=>{
      m.position.set((i*29%90)/7-6.5,((i*13%40)/5-t*.95+100000)%7,1+(i*19%35)/6);
      m.rotation.set(t+i,t*.6+i,i);
    });
    const front=Math.min(...this.runners.map(r=>r.z));
    const back=Math.max(...this.runners.map(r=>r.z));
    this.center=smooth(this.center,podium?3.7:slow?finish+1:(front+back)/2,2.8,dt);
    const narrow=this.camera.aspect<1.26;
    const x=podium?.85:narrow?6.4:9.4;
    const y=podium?4.6:narrow?8.3:7.2;
    const z=this.center+(podium?this.podiumDistance():narrow?16:11.8);
    this.camera.position.set(smooth(this.camera.position.x,x,3.1,dt),smooth(this.camera.position.y,y,3.1,dt),smooth(this.camera.position.z,z,3.1,dt));
    this.focus.set(0,podium?1.45:1.02,this.center-(podium?0:1.28));
    this.camera.lookAt(this.focus);
    this.renderer.render(this.scene,this.camera);
    if(this.crossing&&hasCrossed(this.runners,this.crossing.ids)) {
      if(this.mode==='first-finish') {
        this.finishSnapshot=this.runners.map(({id,z,pass})=>({id,z,pass}));
      }
      this.cancelCrossing();
    }
  }
}
