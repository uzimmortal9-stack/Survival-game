import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const MAT = (color, roughness = .8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.IcosahedronGeometry(1, 1),
  cylinder: new THREE.CylinderGeometry(1, 1, 1, 7),
};

function mesh(geometry, material, scale, position, parent) {
  const value = new THREE.Mesh(geometry, material);
  value.scale.set(...scale);
  value.position.set(...position);
  value.castShadow = true;
  value.receiveShadow = true;
  parent?.add(value);
  return value;
}

export class SurvivorModel {
  constructor(gltf, sharedClips, type = 'male') {
    this.root = new THREE.Group();
    this.model = gltf.scene;
    this.root.add(this.model);
    this.model.traverse((node) => {
      if (node.isMesh) {
        node.castShadow = true;
        node.receiveShadow = true;
        node.frustumCulled = false;
        if (node.material) {
          node.material.roughness = Math.max(.6, node.material.roughness ?? .7);
          node.material.envMapIntensity = .55;
        }
      }
    });
    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = new Map();
    // Maya shares the Mixamo bone vocabulary with the male survivor, but her
    // proportions differ. Retarget rotations only so her own bone lengths and
    // bind-pose translations remain intact.
    const clips = type === 'female'
      ? sharedClips.filter((c) => ['Idle','Walk','Run'].includes(c.name)).map((clip) => new THREE.AnimationClip(
          clip.name,
          clip.duration,
          clip.tracks.filter((track) => track.name.endsWith('.quaternion')).map((track) => track.clone()),
        ))
      : gltf.animations;
    clips.forEach((clip) => this.actions.set(clip.name, this.mixer.clipAction(clip, this.model)));
    this.current = null;
    this.setAnimation('Idle', 0);
    this.weapon = createAxe();
    const hand = this.model.getObjectByName('mixamorig:RightHand');
    if (hand) {
      hand.add(this.weapon);
      this.weapon.position.set(type === 'female' ? .02 : 0, .05, .02);
      this.weapon.rotation.set(0, 0, Math.PI * .5);
      this.weapon.scale.setScalar(type === 'female' ? .72 : .62);
    } else {
      this.root.add(this.weapon);
      this.weapon.position.set(.55, 1.05, .2);
    }
    this.type = type;
    this.swing = 0;
  }

  setAnimation(name, fade = .18) {
    const next = this.actions.get(name) || this.actions.get('Idle') || [...this.actions.values()][0];
    if (!next || next === this.current) return;
    next.enabled = true;
    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(fade).play();
    this.current?.fadeOut(fade);
    this.current = next;
  }

  setWeapon(name) {
    const parent = this.weapon.parent;
    this.weapon.removeFromParent();
    this.weapon = name === 'rifle' ? createRifle() : createAxe();
    parent?.add(this.weapon);
    this.weapon.position.set(this.type === 'female' ? .02 : 0, .05, .02);
    this.weapon.rotation.set(name === 'rifle' ? 0 : 0, 0, Math.PI * .5);
    this.weapon.scale.setScalar(this.type === 'female' ? .72 : .62);
  }

  playSwing() { this.swing = 1; }
  update(dt) {
    this.mixer.update(dt);
    if (this.swing > 0) {
      this.swing = Math.max(0, this.swing - dt * 3.7);
      const phase = Math.sin((1 - this.swing) * Math.PI);
      this.weapon.rotation.x = -phase * 1.7;
    } else this.weapon.rotation.x *= Math.exp(-dt * 12);
  }
}

export async function loadSurvivors(onProgress = () => {}) {
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_url, loaded, total) => onProgress(loaded / total);
  const loader = new GLTFLoader(manager);
  const male = await loader.loadAsync('/models/survivor-male.glb');
  onProgress(.62);
  const female = await loader.loadAsync('/models/survivor-female.glb');
  onProgress(1);
  return {
    player: new SurvivorModel(male, male.animations, 'male'),
    companion: new SurvivorModel(female, male.animations, 'female'),
  };
}

export function createAxe() {
  const group = new THREE.Group();
  mesh(new THREE.CylinderGeometry(.025, .035, .8, 7), MAT(0x5c3922), [1,1,1], [0,.38,0], group);
  const head = mesh(new THREE.BoxGeometry(.38,.19,.07), MAT(0x586268,.52,.55), [1,1,1], [.12,.78,0], group);
  head.geometry = head.geometry.clone();
  return group;
}

export function createRifle() {
  const group = new THREE.Group();
  mesh(GEO.box, MAT(0x29302d,.45,.7), [.09,.09,.92], [0,.05,.22], group);
  mesh(GEO.box, MAT(0x604327), [.12,.15,.42], [0,0,-.43], group);
  mesh(GEO.cylinder, MAT(0x171b1b,.35,.8), [.035,.58,.035], [0,.06,.97], group).rotation.x = Math.PI / 2;
  return group;
}

export function createZombie(variant = 0) {
  const root = new THREE.Group();
  const pivot = new THREE.Group(); root.add(pivot);
  const skin = MAT([0x71866b, 0x82917a, 0x667d75][variant % 3]);
  const shirt = MAT([0x493e38, 0x3d4850, 0x57413e, 0x35453a][variant % 4]);
  const trousers = MAT(0x252b2d);
  const body = mesh(GEO.box, shirt, [.63,.78,.32], [0,1.27,0], pivot);
  body.rotation.z = (variant - 1) * .04;
  const headJoint = new THREE.Group(); headJoint.position.set(0,1.93,0); pivot.add(headJoint);
  mesh(GEO.sphere, skin, [.29,.34,.28], [0,0,0], headJoint);
  mesh(GEO.sphere, MAT(0xe2402b,.3), [.025,.025,.018], [-.1,.06,.255], headJoint);
  mesh(GEO.sphere, MAT(0xe2402b,.3), [.025,.025,.018], [.1,.06,.255], headJoint);
  const jaw = mesh(GEO.box, skin, [.25,.1,.22], [0,-.19,.04], headJoint); jaw.rotation.x = .18;
  const arms = [], legs = [];
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group(); shoulder.position.set(side*.39,1.61,0); pivot.add(shoulder);
    const upper = mesh(GEO.cylinder, shirt, [.11,.52,.11], [0,-.26,0], shoulder); upper.rotation.z = side * .07;
    const elbow = new THREE.Group(); elbow.position.set(0,-.52,0); shoulder.add(elbow);
    mesh(GEO.cylinder, skin, [.085,.48,.085], [0,-.24,0], elbow);
    arms.push({ shoulder, elbow, side });
    const hip = new THREE.Group(); hip.position.set(side*.19,.9,0); pivot.add(hip);
    mesh(GEO.cylinder, trousers, [.135,.57,.135], [0,-.28,0], hip);
    const knee = new THREE.Group(); knee.position.set(0,-.56,0); hip.add(knee);
    mesh(GEO.cylinder, trousers, [.11,.5,.11], [0,-.25,0], knee);
    mesh(GEO.box, MAT(0x191d1c), [.16,.1,.3], [0,-.52,.09], knee);
    legs.push({ hip, knee, side });
  }
  root.userData.rig = { pivot, headJoint, arms, legs };
  root.userData.phase = Math.random() * Math.PI * 2;
  root.userData.radius = .55;
  return root;
}

export function animateZombie(zombie, time, speed = 1) {
  const { rig } = zombie.userData;
  const cycle = time * (4.7 + speed) + zombie.userData.phase;
  rig.pivot.rotation.z = Math.sin(cycle * .5) * .035;
  rig.headJoint.rotation.y = Math.sin(cycle * .37) * .16;
  rig.arms.forEach((arm, i) => {
    arm.shoulder.rotation.x = -1.15 + Math.sin(cycle + i * 1.9) * .18;
    arm.shoulder.rotation.z = arm.side * -.22;
    arm.elbow.rotation.x = -.5 + Math.sin(cycle * .7) * .13;
  });
  rig.legs.forEach((leg, i) => {
    leg.hip.rotation.x = Math.sin(cycle + i * Math.PI) * .48 * speed;
    leg.knee.rotation.x = Math.max(0, -Math.sin(cycle + i * Math.PI)) * .42;
  });
}

export function createDeer() {
  const root = new THREE.Group();
  const brown = MAT(0x8a5b35), light = MAT(0xc59b69), dark = MAT(0x37281d);
  const body = mesh(GEO.sphere, brown, [.72,.48,.34], [0,1.05,0], root);
  body.rotation.z = -.05;
  const neck = mesh(GEO.cylinder, brown, [.18,.7,.18], [0,.55,0], root); neck.position.set(0,1.48,.43); neck.rotation.x = -.45;
  const head = new THREE.Group(); head.position.set(0,1.83,.72); root.add(head);
  mesh(GEO.sphere, brown, [.25,.23,.4], [0,0,.1], head);
  mesh(GEO.sphere, dark, [.06,.05,.05], [0,.01,.48], head);
  for (const side of [-1, 1]) {
    const ear = mesh(GEO.sphere, light, [.075,.2,.055], [side*.18,.22,.03], head); ear.rotation.z = side * -.35;
    const antler = mesh(GEO.cylinder, dark, [.025,.36,.025], [side*.14,.39,0], head); antler.rotation.z = side * -.15;
    for (let j=0;j<2;j++) { const tine=mesh(GEO.cylinder,dark,[.018,.16,.018],[side*(.2+j*.04),.42+j*.13,0],head); tine.rotation.z=side*-.7; }
  }
  const legs=[];
  for (const side of [-1,1]) for (const front of [-1,1]) {
    const joint = new THREE.Group(); joint.position.set(side*.31,.83,front*.28); root.add(joint);
    mesh(GEO.cylinder, brown, [.065,.72,.065], [0,-.35,0], joint);
    mesh(GEO.cylinder, dark, [.045,.38,.045], [0,-.83,.04], joint);
    legs.push(joint);
  }
  root.userData.rig = { legs, head };
  root.userData.phase = Math.random()*10;
  root.userData.radius = .7;
  return root;
}

export function animateDeer(deer, time, speed) {
  deer.userData.rig.legs.forEach((leg,i) => leg.rotation.x = Math.sin(time*7*speed + (i%2)*Math.PI)*.55*speed);
  deer.userData.rig.head.rotation.y = Math.sin(time*.7 + deer.userData.phase)*.12;
}

export function createCampfire() {
  const root = new THREE.Group();
  for(let i=0;i<8;i++) { const rock=mesh(GEO.sphere,MAT(0x66655c),[.18,.13,.2],[Math.cos(i*Math.PI/4)*.58,.1,Math.sin(i*Math.PI/4)*.58],root); rock.rotation.y=i; }
  for(let i=0;i<3;i++) { const log=mesh(GEO.cylinder,MAT(0x543620),[.1,.7,.1],[0,.2,0],root); log.rotation.z=Math.PI/2; log.rotation.y=i*Math.PI/3; }
  const flame = mesh(new THREE.ConeGeometry(.32,.85,7), new THREE.MeshBasicMaterial({color:0xff9c2f,transparent:true,opacity:.9}), [1,1,1], [0,.65,0], root);
  const inner = mesh(new THREE.ConeGeometry(.17,.55,7), new THREE.MeshBasicMaterial({color:0xffe07a,transparent:true,opacity:.95}), [1,1,1], [0,.55,.02], root);
  const light = new THREE.PointLight(0xff8f37, 3.2, 17, 1.8); light.position.y=1.4; light.castShadow=true; light.shadow.mapSize.set(256,256); root.add(light);
  root.userData.update = (time) => { flame.scale.y=.88+Math.sin(time*9)*.13; flame.rotation.y=time*2; inner.scale.y=.9+Math.cos(time*11)*.11; light.intensity=3+Math.sin(time*13)*.4; };
  return root;
}

export function createBarricade() {
  const root = new THREE.Group();
  for(let i=-2;i<=2;i++) { const stake=mesh(GEO.cylinder,MAT(0x5b3b25),[.11,1.5,.11],[i*.36,.65,0],root); stake.rotation.z=(i%2)*.08; const point=mesh(new THREE.ConeGeometry(.12,.45,6),MAT(0x4c321f),[1,1,1],[i*.36,1.62,0],root); }
  for(const y of [.45,1.05]) { const rail=mesh(GEO.box,MAT(0x52351f),[2.1,.13,.16],[0,y,0],root); rail.rotation.z=.08*(y>.5?1:-1); }
  root.userData.radius=1.2;
  return root;
}

export function createBeacon() {
  const root=new THREE.Group();
  mesh(GEO.box,MAT(0x414a49,.45,.65),[.9,.35,.65],[0,.18,0],root);
  mesh(GEO.box,MAT(0x202927),[.55,.22,.47],[0,.49,0],root);
  const mast=mesh(GEO.cylinder,MAT(0x566468,.4,.8),[.035,2,.035],[0,1.55,0],root);
  const ring=mesh(new THREE.TorusGeometry(.18,.025,5,12),MAT(0xe34d37,.3,.5),[1,1,1],[0,2.45,0],root); ring.rotation.x=Math.PI/2;
  const light=new THREE.PointLight(0xff392b,3,12); light.position.y=2.45; root.add(light);
  root.userData.update=(time)=>{const pulse=(Math.sin(time*6)>0.75?1:.08);light.intensity=5*pulse;ring.material.emissive=new THREE.Color(0xff190d);ring.material.emissiveIntensity=pulse*4;};
  return root;
}
