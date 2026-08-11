import * as THREE from 'three';
import { seededRandom, terrainHeight, smoothstep } from '../engine/math.js';
import { createDeer, animateDeer } from './models.js';

const mat = (color, roughness=.9, metalness=0, extra={}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading:true, ...extra });
const box = new THREE.BoxGeometry(1,1,1);
const ico = new THREE.IcosahedronGeometry(1,1);
const cyl = new THREE.CylinderGeometry(1,1,1,7);
function mesh(g,m,s,p,parent,shadow=true){const o=new THREE.Mesh(g,m);o.scale.set(...s);o.position.set(...p);o.castShadow=shadow;o.receiveShadow=true;parent?.add(o);return o;}

export class World {
  constructor(engine) {
    this.engine=engine; this.scene=engine.scene; this.random=seededRandom(72491);
    this.resources=[]; this.animals=[]; this.staticProps=[]; this.placed=[];
    this.time=0;
    this.materials={
      bark:mat(0x51442e), barkDark:mat(0x352e23), pine:mat(0x365c3e), pine2:mat(0x547347), dead:mat(0x6b624c),
      rock:mat(0x777a70), rockDark:mat(0x565d57), rust:mat(0x7d4f37,.72,.35), metal:mat(0x657072,.58,.68),
      concrete:mat(0x76756c), wood:mat(0x684c32), roof:mat(0x353a37), glass:mat(0x6f9a9d,.28,.25,{transparent:true,opacity:.55}),
    };
    this.createLighting();
    this.createSky();
    this.createTerrain();
    this.createSettlement();
    this.scatterNature();
    this.createAmbientParticles();
  }

  heightAt(x,z){ return terrainHeight(x,z); }

  createLighting(){
    this.hemi=new THREE.HemisphereLight(0xaec9cc,0x252a1e,1.5);this.scene.add(this.hemi);
    this.sun=new THREE.DirectionalLight(0xffdfa1,3.2);this.sun.position.set(-35,48,-20);this.sun.castShadow=true;
    this.sun.shadow.mapSize.set(2048,2048);this.sun.shadow.camera.left=-55;this.sun.shadow.camera.right=55;this.sun.shadow.camera.top=55;this.sun.shadow.camera.bottom=-55;this.sun.shadow.camera.near=.1;this.sun.shadow.camera.far=130;this.sun.shadow.bias=-.0003;this.scene.add(this.sun);
    this.moon=new THREE.DirectionalLight(0x8ca9d6,.15);this.moon.position.set(30,40,20);this.scene.add(this.moon);
    this.scene.fog=new THREE.FogExp2(0xa8a58c,.0085);
  }

  createSky(){
    const geo=new THREE.SphereGeometry(260,24,16);
    const material=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{top:{value:new THREE.Color(0x668ba0)},bottom:{value:new THREE.Color(0xe0b175)},offset:{value:26},exponent:{value:.72},night:{value:0}},vertexShader:`varying vec3 vWorldPosition; void main(){vec4 worldPosition=modelMatrix*vec4(position,1.0);vWorldPosition=worldPosition.xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,fragmentShader:`uniform vec3 top;uniform vec3 bottom;uniform float offset;uniform float exponent;uniform float night;varying vec3 vWorldPosition;void main(){float h=normalize(vWorldPosition+vec3(0.0,offset,0.0)).y;vec3 day=mix(bottom,top,max(pow(max(h,0.0),exponent),0.0));vec3 dark=mix(vec3(.025,.035,.065),vec3(.01,.015,.03),h);gl_FragColor=vec4(mix(day,dark,night),1.0);}`});
    this.sky=new THREE.Mesh(geo,material);this.scene.add(this.sky);
    const starGeo=new THREE.BufferGeometry(), points=[];
    for(let i=0;i<700;i++){const t=this.random()*Math.PI*2,p=Math.acos(this.random()*.88+.1),r=230;points.push(Math.sin(p)*Math.cos(t)*r,Math.abs(Math.cos(p))*r+12,Math.sin(p)*Math.sin(t)*r);}
    starGeo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    this.stars=new THREE.Points(starGeo,new THREE.PointsMaterial({color:0xe5edff,size:.45,transparent:true,opacity:0,depthWrite:false}));this.scene.add(this.stars);
  }

  createTerrain(){
    const size=220, segments=90, geo=new THREE.PlaneGeometry(size,size,segments,segments);geo.rotateX(-Math.PI/2);
    const pos=geo.attributes.position,colors=[];
    const low=new THREE.Color(0x4a5840),high=new THREE.Color(0x778061),road=new THREE.Color(0x5f5b4d),c=new THREE.Color();
    for(let i=0;i<pos.count;i++){const x=pos.getX(i),z=pos.getZ(i),h=this.heightAt(x,z);pos.setY(i,h);const roadMix=1-smoothstep(2.2,7,Math.abs(x+9));c.copy(low).lerp(high,Math.min(1,(h+1.8)/4));c.lerp(road,roadMix*.7);const variation=(this.random()-.5)*.07;c.offsetHSL(0,0,variation);colors.push(c.r,c.g,c.b);}
    geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
    const ground=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:0}));ground.receiveShadow=true;this.scene.add(ground);this.ground=ground;
    const roadLine=mesh(new THREE.PlaneGeometry(.14,195),new THREE.MeshBasicMaterial({color:0xbab190,transparent:true,opacity:.28}),[1,1,1],[-9,.04,0],this.scene,false);roadLine.rotation.x=-Math.PI/2;
    for(let z=-90;z<90;z+=7.5){const mark=mesh(new THREE.PlaneGeometry(.11,3.2),new THREE.MeshBasicMaterial({color:0xd1c18f,transparent:true,opacity:.35}),[1,1,1],[-9.05,this.heightAt(-9,z)+.055,z],this.scene,false);mark.rotation.x=-Math.PI/2;}
    const boundary=mesh(new THREE.RingGeometry(106,150,64),mat(0x1e2822),[1,1,1],[0,-1.2,0],this.scene,false);boundary.rotation.x=-Math.PI/2;
  }

  createSettlement(){
    // Survivor camp in the central clearing.
    this.makeTent(3.8,2.4,.3);this.makeTent(-3.8,1.8,-.5);
    const barrel=new THREE.Group();mesh(new THREE.CylinderGeometry(.42,.47,.9,12),this.materials.rust,[1,1,1],[0,.45,0],barrel);for(const y of [.12,.76])mesh(new THREE.TorusGeometry(.44,.025,5,12),this.materials.metal,[1,1,1],[0,y,0],barrel).rotation.x=Math.PI/2;mesh(new THREE.CylinderGeometry(.39,.39,.04,12),mat(0x34515a,.35),[1,1,1],[0,.91,0],barrel);barrel.position.set(-2.25,this.heightAt(-2.25,1.8),1.8);this.scene.add(barrel);
    const table=new THREE.Group();mesh(box,this.materials.wood,[1.8,.12,.7],[0,.9,0],table);for(const x of [-.7,.7])for(const z of [-.25,.25])mesh(cyl,this.materials.wood,[.06,.85,.06],[x,.42,z],table);table.position.set(1.6,this.heightAt(1.6,-2.4),-2.4);this.scene.add(table);
    // Abandoned county road structures.
    this.makeHouse(-24,-11,0,0x6d7468);this.makeHouse(13,-27,Math.PI/2,0x746b5c);this.makeHouse(-27,27,.2,0x656a62);
    this.makeGasStation(12,23);this.makeWaterTower(-33,-31);this.makeWatchTower(30,33);
    for(const data of [[-7,15,.1,0x5b725e],[-11,-31,-.2,0x8a573c],[-7,48,.08,0x52656c]]) this.makeCar(...data);
    for(let z=-48;z<55;z+=4.2){if(Math.abs(z-5)>9)this.makeRoadBarrier(-18.5,z);}
    const sign=new THREE.Group();mesh(cyl,this.materials.metal,[.08,2.5,.08],[0,1.25,0],sign);const board=mesh(box,mat(0x435e48),[2.6,1,.12],[0,2.75,0],sign);const canvas=document.createElement('canvas');canvas.width=512;canvas.height=180;const ctx=canvas.getContext('2d');ctx.fillStyle='#3f5845';ctx.fillRect(0,0,512,180);ctx.strokeStyle='#bdc59a';ctx.lineWidth=5;ctx.strokeRect(8,8,496,164);ctx.fillStyle='#e6e9cc';ctx.font='bold 48px sans-serif';ctx.textAlign='center';ctx.fillText('ASHWOOD',256,75);ctx.font='25px sans-serif';ctx.fillStyle='#c7cba9';ctx.fillText('POP. 1,204  •  STAY SAFE',256,125);const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;board.material=new THREE.MeshStandardMaterial({map:tex,roughness:.8});sign.position.set(-14,this.heightAt(-14,-52),-52);sign.rotation.y=.07;this.scene.add(sign);
  }

  makeTent(x,z,rotation){const root=new THREE.Group();const tentGeo=new THREE.BufferGeometry();tentGeo.setAttribute('position',new THREE.Float32BufferAttribute([-1.5,0,-1,1.5,0,-1,0,1.6,-1,-1.5,0,1,0,1.6,1,1.5,0,1],3));tentGeo.setIndex([0,1,2,3,4,5,0,2,4,0,4,3,2,1,5,2,5,4]);tentGeo.computeVertexNormals();const tent=new THREE.Mesh(tentGeo,mat(0x5f6d4c));tent.castShadow=true;tent.receiveShadow=true;root.add(tent);for(const sx of [-1,1])mesh(cyl,this.materials.wood,[.035,1.9,.035],[sx*1.46,.1,0],root);root.position.set(x,this.heightAt(x,z),z);root.rotation.y=rotation;this.scene.add(root);}
  makeHouse(x,z,rotation,color){const root=new THREE.Group();mesh(box,mat(color),[7,3.8,6],[0,1.9,0],root);const roof=mesh(new THREE.ConeGeometry(5.2,2.2,4),this.materials.roof,[1,1,1],[0,4.8,0],root);roof.rotation.y=Math.PI/4;mesh(box,mat(0x332821),[1.2,2.3,.18],[0,1.15,3.06],root);for(const wx of [-2.1,2.1])mesh(box,this.materials.glass,[1.25,1.05,.12],[wx,2.25,3.1],root);const vines=mesh(box,mat(0x3d5837),[1.4,.06,.08],[-2.1,1.68,3.17],root);vines.rotation.z=.12;root.position.set(x,this.heightAt(x,z),z);root.rotation.y=rotation;this.scene.add(root);this.staticProps.push(root);}
  makeGasStation(x,z){const root=new THREE.Group();for(const dx of [-3,3])mesh(cyl,this.materials.metal,[.16,3.2,.16],[dx,1.6,0],root);mesh(box,mat(0x7c2e27),[9,.35,5],[0,3.2,0],root);mesh(box,mat(0xc1b88d),[8.5,.1,4.5],[0,2.98,0],root);for(const dx of [-2.2,2.2]){mesh(box,this.materials.rust,[.75,1.35,.65],[dx,.67,0],root);mesh(box,mat(0x252b2a),[.46,.35,.04],[dx,.95,.67],root);}root.position.set(x,this.heightAt(x,z),z);root.rotation.y=.03;this.scene.add(root);}
  makeWaterTower(x,z){const root=new THREE.Group();for(const dx of [-1,1])for(const dz of [-1,1]){const leg=mesh(cyl,this.materials.metal,[.08,6,.08],[dx*.9,3,dz*.9],root);leg.rotation.z=dx*.04;}mesh(new THREE.CylinderGeometry(2.3,1.9,2.7,12),this.materials.rust,[1,1,1],[0,7.1,0],root);mesh(new THREE.ConeGeometry(2.3,1,12),this.materials.metal,[1,1,1],[0,8.95,0],root);root.position.set(x,this.heightAt(x,z),z);this.scene.add(root);}
  makeWatchTower(x,z){const root=new THREE.Group();for(const dx of [-1,1])for(const dz of [-1,1])mesh(cyl,this.materials.wood,[.1,5,.1],[dx,2.5,dz],root);mesh(box,this.materials.wood,[3.2,.25,3.2],[0,5,0],root);mesh(box,mat(0x4a554a),[2.8,1.4,2.8],[0,5.8,0],root);mesh(new THREE.ConeGeometry(2.4,1.2,4),this.materials.roof,[1,1,1],[0,7.1,0],root).rotation.y=Math.PI/4;root.position.set(x,this.heightAt(x,z),z);this.scene.add(root);}
  makeCar(x,z,rotation,color){const root=new THREE.Group();mesh(box,mat(color,.55,.25),[3.4,.7,1.65],[0,.65,0],root);mesh(box,this.materials.glass,[1.7,.65,1.48],[-.2,1.27,0],root);for(const sx of [-1,1])for(const sz of [-1,1]){const tire=mesh(new THREE.CylinderGeometry(.38,.38,.2,12),mat(0x171918),[1,1,1],[sx*1.15,.37,sz*.85],root);tire.rotation.x=Math.PI/2;}root.position.set(x,this.heightAt(x,z),z);root.rotation.y=rotation;this.scene.add(root);}
  makeRoadBarrier(x,z){const root=new THREE.Group();mesh(cyl,this.materials.rust,[.05,1.4,.05],[-.85,.65,0],root);mesh(cyl,this.materials.rust,[.05,1.4,.05],[.85,.65,0],root);mesh(box,this.materials.rust,[1.9,.14,.1],[0,.7,0],root);root.position.set(x,this.heightAt(x,z),z);this.scene.add(root);}

  scatterNature(){
    for(let i=0;i<62;i++){const p=this.randomPosition(13,101);if(Math.abs(p.x+9)<9 || this.nearStructure(p.x,p.z))continue;const dead=this.random()<.18;const tree=this.makeTree(dead);tree.position.set(p.x,this.heightAt(p.x,p.z),p.z);tree.rotation.y=this.random()*6.28;tree.scale.setScalar(.75+this.random()*.7);this.scene.add(tree);this.resources.push({type:'wood',root:tree,health:dead?55:80,maxHealth:dead?55:80,amount:dead?2:3,radius:1.1,dead:false});}
    for(let i=0;i<42;i++){const p=this.randomPosition(10,100);if(Math.abs(p.x+9)<6 || this.nearStructure(p.x,p.z))continue;const rock=this.makeRock();rock.position.set(p.x,this.heightAt(p.x,p.z),p.z);rock.rotation.y=this.random()*6.28;rock.scale.setScalar(.55+this.random()*.75);this.scene.add(rock);this.resources.push({type:'stone',root:rock,health:72,maxHealth:72,amount:2,radius:.85,dead:false});}
    for(const [x,z] of [[10,18],[-24,-7],[14,-24],[-31,25],[-8,45],[30,31],[5,5]]){const crate=this.makeCrate();crate.position.set(x,this.heightAt(x,z)+.35,z);crate.rotation.y=this.random()*6.28;this.scene.add(crate);this.resources.push({type:'scrap',root:crate,health:1,maxHealth:1,amount:2+Math.floor(this.random()*2),radius:.8,dead:false,interactable:true,label:'Salvage supply crate'});}
    for(let i=0;i<6;i++){const p=this.randomPosition(25,82);const deer=createDeer();deer.position.set(p.x,this.heightAt(p.x,p.z),p.z);deer.rotation.y=this.random()*6.28;this.scene.add(deer);this.animals.push({root:deer,health:65,maxHealth:65,speed:0,heading:this.random()*6.28,wander:2+this.random()*4,dead:false,amount:2});}
  }
  randomPosition(min,max){const a=this.random()*Math.PI*2,r=min+this.random()*(max-min);return{x:Math.cos(a)*r,z:Math.sin(a)*r};}
  nearStructure(x,z){return [[-24,-11],[13,-27],[-27,27],[12,23],[-33,-31],[30,33]].some(([a,b])=>Math.hypot(x-a,z-b)<9);}
  makeTree(dead=false){const root=new THREE.Group();const trunk=mesh(cyl,dead?this.materials.dead:this.materials.bark,[.32,3.8,.32],[0,1.9,0],root);trunk.rotation.z=(this.random()-.5)*.08;if(!dead){for(const [y,s] of [[2.5,1.7],[3.6,1.5],[4.6,1.1]]){const crown=mesh(new THREE.ConeGeometry(s,2.5,7),this.random()<.5?this.materials.pine:this.materials.pine2,[1,1,1],[0,y,0],root);crown.rotation.y=this.random()*2;}}else{for(const side of [-1,1]){const branch=mesh(cyl,this.materials.dead,[.08,1.45,.08],[side*.44,3.05,0],root);branch.rotation.z=side*-.62;}}return root;}
  makeRock(){const root=new THREE.Group();mesh(ico,this.random()<.5?this.materials.rock:this.materials.rockDark,[.9,.68,1],[0,.54,0],root);if(this.random()>.5)mesh(ico,this.materials.rock,[.45,.36,.5],[.55,.28,.15],root);return root;}
  makeCrate(){const root=new THREE.Group();mesh(box,this.materials.rust,[1.05,.7,.75],[0,0,0],root);for(const y of [-.26,.26])mesh(box,this.materials.metal,[1.1,.06,.78],[0,y,0],root);const glow=new THREE.PointLight(0x7fc9a2,.55,4);glow.position.y=.5;root.add(glow);return root;}

  createAmbientParticles(){const positions=[];for(let i=0;i<420;i++)positions.push((this.random()-.5)*180,this.random()*16,(this.random()-.5)*180);const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));this.dust=new THREE.Points(geo,new THREE.PointsMaterial({color:0xe2d29e,size:.045,transparent:true,opacity:.38,depthWrite:false}));this.scene.add(this.dust);}

  update(dt, playerPos){
    this.time+=dt;this.dust.rotation.y+=dt*.006;
    for(const animal of this.animals){if(animal.dead)continue;const dx=animal.root.position.x-playerPos.x,dz=animal.root.position.z-playerPos.z,dist=Math.hypot(dx,dz);animal.wander-=dt;if(dist<12){animal.heading=Math.atan2(dx,dz);animal.speed=Math.min(1,animal.speed+dt*2.5);}else{animal.speed=Math.max(.22,animal.speed-dt*.7);if(animal.wander<=0){animal.wander=2+this.random()*5;animal.heading+=(this.random()-.5)*1.6;}}
      animal.root.rotation.y=animal.heading;animal.root.position.x+=Math.sin(animal.heading)*dt*(1.2+animal.speed*3.4);animal.root.position.z+=Math.cos(animal.heading)*dt*(1.2+animal.speed*3.4);const radius=Math.hypot(animal.root.position.x,animal.root.position.z);if(radius>99)animal.heading+=Math.PI;animal.root.position.y=this.heightAt(animal.root.position.x,animal.root.position.z);animateDeer(animal.root,this.time,.4+animal.speed);
    }
    this.placed.forEach((p)=>p.userData.update?.(this.time));
  }

  updateAtmosphere(minutes){
    const phase=(minutes/1440)*Math.PI*2-Math.PI/2;const altitude=Math.sin(phase);const daylight=smoothstep(-.18,.22,altitude);const night=1-daylight;
    this.sky.material.uniforms.night.value=night;this.stars.material.opacity=smoothstep(.2,.75,night)*.85;
    this.sun.position.set(Math.cos(phase)*58,Math.max(-12,altitude*62),Math.sin(phase)*32);this.sun.intensity=daylight*(altitude<.25?2.3:3.3);this.sun.color.set(altitude<.25?0xffb15f:0xffefd2);
    this.moon.intensity=night*.85;this.hemi.intensity=.28+daylight*1.22;this.hemi.color.set(daylight>.4?0xaec9cc:0x31405c);
    const dayFog=new THREE.Color(0xa8a58c),nightFog=new THREE.Color(0x111b23),duskFog=new THREE.Color(0x806b5d);let fog=dayFog.clone().lerp(nightFog,night);if(daylight>.15&&daylight<.55)fog.lerp(duskFog,.35);this.scene.fog.color.copy(fog);this.scene.fog.density=.0085+night*.0045;this.scene.background=fog;
    this.engine.renderer.toneMappingExposure=.58+daylight*.52;
    return {daylight,night,altitude};
  }

  addPlaced(object,x,z,rotation=0){object.position.set(x,this.heightAt(x,z),z);object.rotation.y=rotation;this.scene.add(object);this.placed.push(object);return object;}
}
