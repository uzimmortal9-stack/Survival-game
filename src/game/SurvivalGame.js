import * as THREE from 'three';
import { World } from './World.js';
import { loadSurvivors, createZombie, animateZombie, createCampfire, createBarricade, createBeacon } from './models.js';
import { RECIPES, QUESTS, INITIAL_INVENTORY, canCraft, craftRecipe } from './data.js';
import { clamp, damp, dampAngle, distanceXZ, formatTime, forwardFromYaw } from '../engine/math.js';

const V3 = new THREE.Vector3();
const V3B = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class SurvivalGame {
  constructor(engine) {
    this.engine = engine;
    this.scene = engine.scene;
    this.input = engine.input;
    this.world = new World(engine);
    this.audio = new Soundscape();
    this.state = {
      health: 100, hunger: 100, thirst: 100, stamina: 100,
      mayaHealth: 100, mayaDown: false,
      minutes: 17 * 60 + 10, day: 1,
      inventory: { ...INITIAL_INVENTORY },
      selected: 'axe', attackCooldown: 0, axeUpgrade: false,
      kills: 0, foodGathered: 0, quest: 0, score: 0,
      crafted: new Set(), gameTime: 0,
    };
    this.active = false;
    this.ended = false;
    this.craftOpen = false;
    this.paused = false;
    this.cameraYaw = Math.PI;
    this.cameraPitch = .27;
    this.cameraDistance = 6.4;
    this.cameraShake = 0;
    this.zombies = [];
    this.effects = [];
    this.spawnTimer = 3;
    this.companionAttack = 0;
    this.companionLine = '';
    this.lastQuest = -1;
    this.nearby = null;
    this.setupUI();
  }

  async init(progress = () => {}) {
    progress(.08, 'GENERATING ASHWOOD COUNTY');
    const models = await loadSurvivors((value) => progress(.16 + value * .76, value < .55 ? 'RIGGING SURVIVOR' : 'RETARGETING MAYA ANIMATIONS'));
    this.player = models.player;
    this.companion = models.companion;
    this.companion.setWeapon('rifle');
    this.player.root.position.set(0, this.world.heightAt(0, 5), 5);
    this.player.root.rotation.y = Math.PI;
    this.companion.root.position.set(2.2, this.world.heightAt(2.2, 4), 4);
    this.companion.root.rotation.y = Math.PI;
    this.scene.add(this.player.root, this.companion.root);
    this.player.root.traverse((o) => { if (o.isMesh) o.layers.enable(0); });
    for (let i = 0; i < 4; i++) this.spawnZombie(19 + i * 6, i * 1.45);
    this.engine.camera.position.set(0, 4, -2);
    this.engine.camera.lookAt(this.player.root.position);
    this.engine.addSystem('survival-game', (dt, renderOnly) => renderOnly ? this.visualUpdate(dt) : this.fixedUpdate(dt), 0);
    progress(1, 'SURVIVAL PROTOCOL READY');
    this.updateCraftUI();
    this.updateHUD();
  }

  start() {
    this.active = true;
    this.audio.start();
    this.engine.start();
    this.caption('Maya: “The radio tower is dead. We make camp here — before the sun goes.”', 6200);
    setTimeout(() => this.toast('FIELD OBJECTIVE', 'Gather wood and stone'), 900);
  }

  setupUI() {
    const $ = (id) => document.getElementById(id);
    this.ui = {
      hud: $('hud'), healthBar: $('health-bar'), healthNumber: $('health-number'), hungerBar: $('hunger-bar'), hungerNumber: $('hunger-number'),
      thirstBar: $('thirst-bar'), thirstNumber: $('thirst-number'), staminaBar: $('stamina-bar'), staminaNumber: $('stamina-number'), condition: $('condition'),
      mayaHealth: $('maya-health'), mayaDistance: $('maya-distance'), clock: $('clock'), day: $('day'), phase: $('phase'), heading: $('heading'),
      objectiveTitle: $('objective-title'), objectiveDetail: $('objective-detail'), objectiveProgress: $('objective-progress'),
      threat: $('threat-indicator'), threatCount: $('threat-count'), interaction: $('interaction-prompt'), crosshair: $('crosshair'), hitmarker: $('hitmarker'),
      wood: $('wood-count'), stone: $('stone-count'), scrap: $('scrap-count'), ammo: $('ammo-count'), food: $('food-count'), medkit: $('medkit-count'),
      minimap: $('minimap'), craft: $('craft-panel'), recipeList: $('recipe-list'), pause: $('pause-screen'), end: $('end-screen'),
      caption: $('story-caption'), toasts: $('toast-stack'), damage: document.querySelector('.damage-flash'),
    };
    $('craft-close').addEventListener('click', () => this.toggleCraft(false));
    $('resume-btn').addEventListener('click', () => this.togglePause(false));
    $('restart-pause-btn').addEventListener('click', () => location.reload());
    $('restart-btn').addEventListener('click', () => location.reload());
    document.querySelectorAll('.slot').forEach((button) => button.addEventListener('click', () => {
      const item = button.dataset.slot;
      if (item === 'food') this.consumeFood(); else if (item === 'medkit') this.useMedkit(); else this.select(item);
    }));
    addEventListener('keydown', (event) => {
      if (!this.active || this.ended || event.repeat) return;
      if (event.code === 'Escape') { if (this.craftOpen) this.toggleCraft(false); else this.togglePause(!this.paused); }
      if (event.code === 'KeyC' && !this.paused) this.toggleCraft(!this.craftOpen);
    });
  }

  fixedUpdate(dt) {
    if (!this.active || this.ended || this.craftOpen) return;
    const state = this.state;
    state.gameTime += dt;
    state.minutes += dt * 3;
    if (state.minutes >= 1440) { state.minutes -= 1440; state.day += 1; this.toast('DAWN BREAKS', `Day ${String(state.day).padStart(2,'0')}`); }
    state.attackCooldown = Math.max(0, state.attackCooldown - dt);
    this.companionAttack = Math.max(0, this.companionAttack - dt);
    this.handleSelection();
    this.updatePlayer(dt);
    this.world.update(dt, this.player.root.position);
    const atmosphere = this.world.updateAtmosphere(state.minutes);
    this.updateSurvival(dt);
    this.updateCompanion(dt);
    this.updateZombies(dt, atmosphere);
    this.updateCombat(dt);
    this.updateEffects(dt);
    this.updateContext();
    this.updateQuest();
    this.checkEndConditions();
  }

  visualUpdate(dt) {
    if (!this.player) return;
    this.player.update(dt);
    this.companion.update(dt);
    if (this.active && !this.paused) this.updateCamera(dt);
    this.updateHUD();
    this.drawMinimap();
  }

  handleSelection() {
    if (this.input.justPressed('Digit1')) this.select('axe');
    if (this.input.justPressed('Digit2')) this.select('rifle');
    if (this.input.justPressed('Digit3')) this.consumeFood();
    if (this.input.justPressed('Digit4')) this.useMedkit();
    if (this.input.justPressed('KeyE')) this.interact();
  }

  select(item) {
    if (!['axe','rifle'].includes(item) || this.state.selected === item) return;
    this.state.selected = item;
    this.player?.setWeapon(item);
    document.querySelectorAll('.slot').forEach((button) => button.classList.toggle('selected', button.dataset.slot === item));
    this.audio.click();
  }

  updatePlayer(dt) {
    const touch = this.input.touchAxis;
    let x = (this.input.down('KeyD') ? 1 : 0) - (this.input.down('KeyA') ? 1 : 0) + touch.x;
    let z = (this.input.down('KeyW') ? 1 : 0) - (this.input.down('KeyS') ? 1 : 0) - touch.y;
    const length = Math.hypot(x,z);
    const sprint = this.input.down('ShiftLeft') && this.state.stamina > 4 && length > .1;
    let moving = length > .08;
    if (moving) {
      x /= Math.max(1,length); z /= Math.max(1,length);
      const forward = V3.set(-Math.sin(this.cameraYaw),0,-Math.cos(this.cameraYaw));
      const right = V3B.crossVectors(forward, UP).normalize();
      const direction = forward.multiplyScalar(z).add(right.multiplyScalar(x)).normalize();
      const speed = sprint ? 6.3 : 3.65;
      this.player.root.position.addScaledVector(direction, speed * dt);
      const radius = Math.hypot(this.player.root.position.x, this.player.root.position.z);
      if (radius > 103) this.player.root.position.multiplyScalar(103 / radius);
      this.player.root.rotation.y = dampAngle(this.player.root.rotation.y, Math.atan2(direction.x,direction.z), 14, dt);
      this.player.setAnimation(sprint ? 'Run' : 'Walk');
      if (sprint) this.state.stamina = Math.max(0, this.state.stamina - dt * 17);
      this.audio.footstep(dt, sprint);
    } else {
      this.player.setAnimation('Idle');
      this.state.stamina = Math.min(100, this.state.stamina + dt * 13);
    }
    const p=this.player.root.position;p.y=damp(p.y,this.world.heightAt(p.x,p.z),18,dt);
  }

  updateSurvival(dt) {
    const s=this.state;
    s.hunger=Math.max(0,s.hunger-dt*.085);s.thirst=Math.max(0,s.thirst-dt*.12);
    if(s.hunger<=0||s.thirst<=0)this.damagePlayer(dt*2.5,false);
    if(s.hunger>72&&s.thirst>72&&s.health<100)s.health=Math.min(100,s.health+dt*.16);
    if (this.world.placed.some((o)=>o.userData.kind==='campfire'&&distanceXZ(o.position,this.player.root.position)<6)) {
      s.health=Math.min(100,s.health+dt*.45);s.stamina=Math.min(100,s.stamina+dt*3);
    }
  }

  updateCompanion(dt) {
    const maya=this.companion.root, player=this.player.root;
    if(this.state.mayaDown){this.companion.setAnimation('Idle');maya.rotation.z=damp(maya.rotation.z,Math.PI/2,4,dt);return;}
    const dist=distanceXZ(maya.position,player.position);
    let targetPos=player.position;let stop=3.2;
    const closest=this.closestAlive(this.zombies,maya.position,14);
    if(closest&&distanceXZ(closest.root.position,player.position)<17){targetPos=closest.root.position;stop=7.5;}
    const dx=targetPos.x-maya.position.x,dz=targetPos.z-maya.position.z,d=Math.hypot(dx,dz);
    if((dist>4.2&&targetPos===player.position)||(targetPos!==player.position&&d>stop)){
      const speed=dist>12?5.5:3.15;const heading=Math.atan2(dx,dz);maya.rotation.y=dampAngle(maya.rotation.y,heading,9,dt);maya.position.x+=Math.sin(heading)*speed*dt;maya.position.z+=Math.cos(heading)*speed*dt;this.companion.setAnimation(speed>4?'Run':'Walk');
    }else{this.companion.setAnimation('Idle');if(closest)maya.rotation.y=dampAngle(maya.rotation.y,Math.atan2(closest.root.position.x-maya.position.x,closest.root.position.z-maya.position.z),9,dt);}
    maya.position.y=damp(maya.position.y,this.world.heightAt(maya.position.x,maya.position.z),18,dt);
    if(dist>32){maya.position.copy(player.position).add(new THREE.Vector3(2,0,-2));}
    if(closest&&distanceXZ(closest.root.position,maya.position)<15&&this.companionAttack<=0){this.companionAttack=1.65;this.companion.playSwing();this.audio.shoot(.55);this.createTracer(maya.position.clone().add(new THREE.Vector3(0,1.25,0)),closest.root.position.clone().add(new THREE.Vector3(0,1.15,0)),0x8de3c6);this.damageTarget(closest,24,'zombie',true);}
  }

  spawnZombie(radius=50, angle=Math.random()*Math.PI*2) {
    const root=createZombie(Math.floor(Math.random()*3));
    const center=this.player?.root.position||{x:0,z:0};const x=center.x+Math.cos(angle)*radius,z=center.z+Math.sin(angle)*radius;
    root.position.set(x,this.world.heightAt(x,z),z);root.rotation.y=angle+Math.PI;this.scene.add(root);
    this.zombies.push({root,health:70,maxHealth:70,speed:1.45+Math.random()*.55,attack:Math.random(),dead:false,deathTime:0,variant:Math.floor(Math.random()*3)});
  }

  updateZombies(dt, atmosphere) {
    const night=atmosphere.night;this.spawnTimer-=dt;
    const targetCount=Math.min(20,4+this.state.day*2+Math.floor(night*9));
    if(this.spawnTimer<=0&&this.zombies.filter((z)=>!z.dead).length<targetCount){this.spawnZombie(42+Math.random()*28);this.spawnTimer=(night>.6?4.2:11)+Math.random()*4;if(night>.7&&Math.random()<.4)this.audio.growl(.15);}
    for(const zombie of this.zombies){
      if(zombie.dead){zombie.deathTime+=dt;zombie.root.rotation.z=damp(zombie.root.rotation.z,Math.PI/2,4,dt);if(zombie.deathTime>3)zombie.root.position.y-=dt*.45;if(zombie.deathTime>5&&!zombie.removed){zombie.removed=true;zombie.root.removeFromParent();}continue;}
      const p=this.player.root.position,m=this.companion.root.position;let target=(this.state.mayaDown||distanceXZ(zombie.root.position,p)<distanceXZ(zombie.root.position,m))?p:m;
      const dx=target.x-zombie.root.position.x,dz=target.z-zombie.root.position.z,dist=Math.hypot(dx,dz);const aggro=dist<27||night>.68;
      if(aggro&&dist>1.35){const heading=Math.atan2(dx,dz);zombie.root.rotation.y=dampAngle(zombie.root.rotation.y,heading,6,dt);let speed=zombie.speed*(1+night*.36);let blocked=false;
        for(const placed of this.world.placed){if(placed.userData.kind==='barricade'&&distanceXZ(placed.position,zombie.root.position)<1.45){blocked=true;if(zombie.attack<=0){zombie.health-=12;zombie.attack=.7;this.spawnParticles(zombie.root.position,0x7b2722,4);}}}
        if(!blocked){zombie.root.position.x+=Math.sin(heading)*speed*dt;zombie.root.position.z+=Math.cos(heading)*speed*dt;}
        animateZombie(zombie.root,this.state.gameTime,speed/2);
      } else animateZombie(zombie.root,this.state.gameTime,.2);
      zombie.root.position.y=this.world.heightAt(zombie.root.position.x,zombie.root.position.z);zombie.attack-=dt;
      if(dist<1.55&&zombie.attack<=0){zombie.attack=1.15;if(target===p)this.damagePlayer(7+night*3);else this.damageMaya(8+night*3);this.audio.growl(.35);}
      if(zombie.health<=0)this.killZombie(zombie);
    }
  }

  updateCombat() {
    if(!this.input.mousePressed(0)||this.state.attackCooldown>0)return;
    if(this.state.selected==='rifle')this.fireRifle();else this.swingAxe();
  }

  swingAxe() {
    this.state.attackCooldown=.58;this.player.playSwing();this.audio.swing();
    const source=this.player.root.position;const candidates=[];
    for(const z of this.zombies)if(!z.dead)candidates.push({entity:z,type:'zombie',distance:distanceXZ(z.root.position,source)});
    for(const a of this.world.animals)if(!a.dead)candidates.push({entity:a,type:'animal',distance:distanceXZ(a.root.position,source)});
    for(const r of this.world.resources)if(!r.dead&&!r.interactable)candidates.push({entity:r,type:r.type,distance:distanceXZ(r.root.position,source)-r.radius});
    candidates.sort((a,b)=>a.distance-b.distance);const hit=candidates[0];
    if(hit&&hit.distance<2.45){const damage=(this.state.axeUpgrade?43:30)*(hit.type==='zombie'?1:1.25);this.damageTarget(hit.entity,damage,hit.type);this.state.score+=3;}
  }

  fireRifle() {
    if(this.state.inventory.ammo<=0){this.state.attackCooldown=.32;this.audio.empty();this.toast('RIFLE', 'No ammunition');return;}
    this.state.inventory.ammo--;this.state.attackCooldown=.55;this.audio.shoot();this.cameraShake=.16;
    const origin=this.engine.camera.position.clone(),direction=new THREE.Vector3();this.engine.camera.getWorldDirection(direction);
    let best=null,bestScore=.965;
    const targets=[...this.zombies.filter(z=>!z.dead).map(entity=>({entity,type:'zombie'})),...this.world.animals.filter(a=>!a.dead).map(entity=>({entity,type:'animal'}))];
    for(const target of targets){const to=target.entity.root.position.clone().add(new THREE.Vector3(0,1.05,0)).sub(origin),distance=to.length();const score=to.normalize().dot(direction);if(distance<65&&score>bestScore){bestScore=score;best={...target,distance};}}
    const end=best?best.entity.root.position.clone().add(new THREE.Vector3(0,1.1,0)):origin.clone().addScaledVector(direction,65);this.createTracer(origin.clone().addScaledVector(direction,1.5),end,0xffd27a);
    if(best){this.damageTarget(best.entity,72,best.type);this.hitmarker();}else this.spawnParticles(end,0xa99a77,3);
  }

  damageTarget(entity, amount, type, silent=false) {
    entity.health-=amount;this.spawnParticles(entity.root.position.clone().add(new THREE.Vector3(0,1,0)),type==='zombie'?0x7f2c27:(type==='animal'?0x8f3026:0xc7b278),7);if(!silent)this.audio.hit(type==='stone');this.hitmarker();
    if(entity.health>0)return;
    if(type==='zombie')this.killZombie(entity);
    else if(type==='animal'){entity.dead=true;entity.root.rotation.z=Math.PI/2;this.state.inventory.food+=entity.amount;this.state.foodGathered+=entity.amount;this.state.score+=60;this.toast('HUNT SUCCESSFUL',`+${entity.amount} food`);this.audio.pickup();}
    else {entity.dead=true;this.state.inventory[type]=(this.state.inventory[type]||0)+entity.amount;this.state.score+=15*entity.amount;this.toast('RESOURCE GATHERED',`+${entity.amount} ${type}`);this.audio.pickup();entity.root.scale.setScalar(.01);setTimeout(()=>entity.root.removeFromParent(),100);}
  }

  killZombie(zombie) {if(zombie.dead)return;zombie.dead=true;zombie.deathTime=0;this.state.kills++;this.state.score+=100;this.audio.zombieDown();if(this.state.kills===1)this.caption('Maya: “That was too close. More will come when it gets dark.”',4200);}

  interact() {
    if(!this.nearby)return;
    if(this.nearby.kind==='crate'){const node=this.nearby.node;if(node.dead)return;node.dead=true;node.root.removeFromParent();this.state.inventory.scrap+=node.amount;this.state.thirst=Math.min(100,this.state.thirst+10);this.toast('SUPPLIES RECOVERED',`+${node.amount} scrap · drank water`);this.audio.pickup();}
    if(this.nearby.kind==='water'){this.state.thirst=100;this.toast('RAINWATER','Thirst replenished');this.audio.pickup();}
    if(this.nearby.kind==='maya'&&this.state.inventory.medkit>0){this.state.inventory.medkit--;this.state.mayaHealth=55;this.state.mayaDown=false;this.companion.root.rotation.z=0;this.toast('COMPANION REVIVED','Maya is back on her feet');this.caption('Maya: “I knew you’d come back for me.”',3500);}
  }

  updateContext() {
    this.nearby=null;let closest=2.5;
    for(const node of this.world.resources){if(node.dead||!node.interactable)continue;const d=distanceXZ(node.root.position,this.player.root.position);if(d<closest){closest=d;this.nearby={kind:'crate',node,label:'SEARCH',detail:node.label};}}
    const waterPos={x:-2.25,z:1.8};const waterD=distanceXZ(waterPos,this.player.root.position);if(waterD<2.2&&waterD<closest)this.nearby={kind:'water',label:'DRINK',detail:'Collected rainwater'};
    if(this.state.mayaDown&&distanceXZ(this.companion.root.position,this.player.root.position)<2.4)this.nearby={kind:'maya',label:'REVIVE MAYA',detail:this.state.inventory.medkit?'Use 1 bandage':'Bandage required'};
    this.ui.interaction.classList.toggle('visible',!!this.nearby);if(this.nearby){this.ui.interaction.querySelector('strong').textContent=this.nearby.label;this.ui.interaction.querySelector('span').textContent=this.nearby.detail;}
  }

  damagePlayer(amount, flash=true) {if(this.ended)return;this.state.health=Math.max(0,this.state.health-amount);this.cameraShake=Math.max(this.cameraShake,.22);if(flash){this.ui.damage.classList.add('active');setTimeout(()=>this.ui.damage.classList.remove('active'),120);}this.audio.hurt();}
  damageMaya(amount){if(this.state.mayaDown)return;this.state.mayaHealth=Math.max(0,this.state.mayaHealth-amount);if(this.state.mayaHealth<=0){this.state.mayaDown=true;this.caption('Maya is down! Get to her with a bandage.',5000);this.toast('COMPANION DOWN','Revive Maya before it is too late');}}
  consumeFood(){if(this.state.inventory.food<=0){this.toast('PACK EMPTY','Hunt wildlife for food');return;}this.state.inventory.food--;this.state.hunger=Math.min(100,this.state.hunger+35);this.state.health=Math.min(100,this.state.health+4);this.audio.pickup();this.toast('ATE RATIONS','Hunger restored');}
  useMedkit(){if(this.state.inventory.medkit<=0||this.state.health>=98){this.toast('BANDAGE',this.state.health>=98?'Health already stable':'Craft one from scrap');return;}this.state.inventory.medkit--;this.state.health=Math.min(100,this.state.health+38);this.audio.pickup();this.toast('WOUNDS TREATED','+38 health');}

  updateQuest() {
    const q=this.state.quest;let progress=0;
    if(q===0)progress=Math.min(4,this.state.inventory.wood)+Math.min(3,this.state.inventory.stone);
    else if(q===1)progress=this.state.crafted.has('campfire')?1:0;
    else if(q===2)progress=Math.min(2,this.state.foodGathered);
    else if(q===3)progress=Math.min(5,this.state.kills);
    else if(q===4)progress=this.state.crafted.has('beacon')?1:0;
    else if(q===5){const hour=this.state.minutes/60;progress=(this.state.crafted.has('beacon')&&!this.state.mayaDown&&hour>=5.7&&hour<7)?1:0;}
    this.questProgress=progress;
    const target=QUESTS[q]?.target||1;
    if(progress>=target&&q<QUESTS.length){this.state.quest++;this.state.score+=250;const next=QUESTS[this.state.quest];if(next){this.toast('OBJECTIVE COMPLETE',QUESTS[q].title);setTimeout(()=>this.caption(`New objective: ${next.detail}`,3000),500);}else this.win();this.updateCraftUI();}
  }

  checkEndConditions(){if(this.state.health<=0)this.end(false,'THE LIGHT WENT OUT.');if(this.state.mayaDown&&this.state.quest===5&&this.state.gameTime%1<.02)this.state.health=Math.max(0,this.state.health-.1);}
  win(){this.end(true,'YOU MADE IT TO DAWN.');}
  end(win,title){if(this.ended)return;this.ended=true;this.active=false;document.exitPointerLock?.();this.ui.end.classList.add('visible');document.getElementById('end-kicker').textContent=win?'EXTRACTION SUCCESSFUL':'RUN ENDED';document.getElementById('end-title').textContent=title;document.getElementById('end-stats').innerHTML=`Day ${this.state.day} survived<br>${this.state.kills} infected eliminated · ${this.state.score.toLocaleString()} score<br>${this.state.mayaHealth>0?'Maya survived':'Maya was lost'}`;this.audio.end(win);}

  craft(recipe) {
    if(!canCraft(recipe,this.state.inventory,this.state.crafted))return;
    this.state.inventory=craftRecipe(recipe,this.state.inventory);this.state.crafted.add(recipe.id);this.state.score+=80;
    const forward=forwardFromYaw(this.player.root.rotation.y),x=this.player.root.position.x+forward.x*3,z=this.player.root.position.z+forward.z*3;
    if(recipe.id==='campfire'){const fire=createCampfire();fire.userData.kind='campfire';this.world.addPlaced(fire,x,z);this.caption('Maya: “Good. Fire keeps us warm… and tells everything out there where we are.”',5000);}
    if(recipe.id==='barricade'){const wall=createBarricade();wall.userData.kind='barricade';this.world.addPlaced(wall,x,z,this.player.root.rotation.y);}
    if(recipe.id==='beacon'){const beacon=createBeacon();beacon.userData.kind='beacon';this.world.addPlaced(beacon,x,z);this.caption('Beacon online. Signal acquired. Hold the camp until 06:00.',5500);this.spawnTimer=.1;}
    if(recipe.id==='axeUpgrade')this.state.axeUpgrade=true;
    this.audio.craft();this.toast('ITEM CRAFTED',recipe.name);this.updateCraftUI();
  }

  updateCraftUI() {
    if(!this.ui.recipeList)return;
    this.ui.recipeList.innerHTML=RECIPES.map((recipe)=>{const available=canCraft(recipe,this.state.inventory,this.state.crafted);const costs=Object.entries(recipe.cost).map(([key,value])=>`<span class="${(this.state.inventory[key]||0)<value?'missing':''}">${value} ${key}</span>`).join('');const done=recipe.unique&&this.state.crafted.has(recipe.id);return `<button class="recipe" data-recipe="${recipe.id}" ${available?'':'disabled'}><span class="recipe-icon">${recipe.icon}</span><div><h3>${recipe.name}</h3><p>${recipe.description}</p><div class="cost">${costs}</div></div><strong>${done?'OWNED':'CRAFT'}</strong></button>`;}).join('');
    this.ui.recipeList.querySelectorAll('.recipe').forEach((button)=>button.addEventListener('click',()=>this.craft(RECIPES.find((r)=>r.id===button.dataset.recipe))));
  }

  toggleCraft(open) {if(this.ended)return;this.craftOpen=open;this.ui.craft.classList.toggle('open',open);if(open){document.exitPointerLock?.();this.updateCraftUI();}this.audio.click();}
  togglePause(open){if(this.ended)return;this.paused=open;this.engine.setPaused(open);this.ui.pause.classList.toggle('visible',open);if(open)document.exitPointerLock?.();}

  updateCamera(dt) {
    this.cameraYaw-=this.input.mouseDelta.x*.0025;this.cameraPitch=clamp(this.cameraPitch-this.input.mouseDelta.y*.0022,-.05,.68);this.cameraDistance=clamp(this.cameraDistance+this.input.wheel*.5,4.2,9);
    const target=this.player.root.position.clone().add(new THREE.Vector3(0,1.35,0));const horizontal=Math.cos(this.cameraPitch)*this.cameraDistance;
    const desired=new THREE.Vector3(target.x+Math.sin(this.cameraYaw)*horizontal,target.y+Math.sin(this.cameraPitch)*this.cameraDistance+1,target.z+Math.cos(this.cameraYaw)*horizontal);
    if(this.cameraShake>0){this.cameraShake=Math.max(0,this.cameraShake-dt);desired.x+=(Math.random()-.5)*this.cameraShake;desired.y+=(Math.random()-.5)*this.cameraShake;}
    this.engine.camera.position.lerp(desired,1-Math.exp(-dt*11));this.engine.camera.lookAt(target);
    this.world.sun.target.position.copy(this.player.root.position);this.world.sun.target.updateMatrixWorld();
  }

  updateEffects(dt){for(const effect of this.effects){effect.life-=dt;if(effect.velocity){effect.velocity.y-=dt*4;effect.object.position.addScaledVector(effect.velocity,dt);effect.object.scale.multiplyScalar(Math.exp(-dt*2.2));}if(effect.life<=0)effect.object.removeFromParent();}this.effects=this.effects.filter(e=>e.life>0);}
  spawnParticles(position,color,count=6){for(let i=0;i<count;i++){const object=new THREE.Mesh(new THREE.BoxGeometry(.05,.05,.05),new THREE.MeshBasicMaterial({color}));object.position.copy(position).add(new THREE.Vector3((Math.random()-.5)*.45,Math.random()*.45,(Math.random()-.5)*.45));this.scene.add(object);this.effects.push({object,velocity:new THREE.Vector3((Math.random()-.5)*2,1+Math.random()*2,(Math.random()-.5)*2),life:.5+Math.random()*.45});}}
  createTracer(start,end,color){const geo=new THREE.BufferGeometry().setFromPoints([start,end]);const line=new THREE.Line(geo,new THREE.LineBasicMaterial({color,transparent:true,opacity:.8}));this.scene.add(line);this.effects.push({object:line,life:.065});}
  hitmarker(){this.ui.hitmarker.classList.remove('active');void this.ui.hitmarker.offsetWidth;this.ui.hitmarker.classList.add('active');}
  closestAlive(list,position,max=Infinity){let closest=null,best=max;for(const item of list){if(item.dead)continue;const d=distanceXZ(item.root.position,position);if(d<best){best=d;closest=item;}}return closest;}

  updateHUD() {
    if(!this.player)return;const s=this.state, setBar=(bar,num,value)=>{bar.style.width=`${clamp(value,0,100)}%`;num.textContent=Math.round(value);};
    setBar(this.ui.healthBar,this.ui.healthNumber,s.health);setBar(this.ui.hungerBar,this.ui.hungerNumber,s.hunger);setBar(this.ui.thirstBar,this.ui.thirstNumber,s.thirst);setBar(this.ui.staminaBar,this.ui.staminaNumber,s.stamina);
    this.ui.condition.textContent=s.health<30?'CRITICAL':(s.hunger<25||s.thirst<25?'WEAKENED':'STABLE');this.ui.condition.style.color=s.health<30?'#e26152':'';
    this.ui.mayaHealth.style.width=`${s.mayaHealth}%`;this.ui.mayaDistance.textContent=s.mayaDown?'DOWN':`${Math.round(distanceXZ(this.player.root.position,this.companion.root.position))}m`;
    this.ui.clock.textContent=formatTime(s.minutes);this.ui.day.textContent=`DAY ${String(s.day).padStart(2,'0')}`;
    const hour=s.minutes/60;const night=hour>=19||hour<6;const minsTo=night?((6*60-s.minutes+1440)%1440):19*60-s.minutes;this.ui.phase.textContent=`${night?'NIGHTFALL · INFECTED FERAL':'GOLDEN HOUR'}${!night?` · ${Math.floor(minsTo/60).toString().padStart(2,'0')}:${Math.floor(minsTo%60).toString().padStart(2,'0')} UNTIL DARK`:''}`;
    const compass=['N','NE','E','SE','S','SW','W','NW'];const normalized=((this.player.root.rotation.y%(Math.PI*2))+Math.PI*2)%(Math.PI*2);this.ui.heading.textContent=compass[Math.round(normalized/(Math.PI*2)*8)%8];
    const quest=QUESTS[Math.min(s.quest,QUESTS.length-1)];if(quest){this.ui.objectiveTitle.textContent=quest.title;this.ui.objectiveDetail.textContent=quest.detail;this.ui.objectiveProgress.style.width=`${clamp((this.questProgress||0)/quest.target*100,0,100)}%`;}
    this.ui.wood.textContent=s.inventory.wood;this.ui.stone.textContent=s.inventory.stone;this.ui.scrap.textContent=s.inventory.scrap;this.ui.ammo.textContent=`${String(s.inventory.ammo).padStart(2,'0')} / 00`;this.ui.food.textContent=`× ${s.inventory.food}`;this.ui.medkit.textContent=`× ${s.inventory.medkit}`;
    const threats=this.zombies.filter(z=>!z.dead&&distanceXZ(z.root.position,this.player.root.position)<20).length;this.ui.threat.classList.toggle('visible',threats>0);this.ui.threatCount.textContent=`${threats} HOSTILE${threats===1?'':'S'}`;
    this.ui.crosshair.style.opacity=s.selected==='rifle'?'.9':'.35';
  }

  drawMinimap() {
    const canvas=this.ui.minimap,ctx=canvas.getContext('2d'),size=canvas.width,scale=1.15,p=this.player.root.position;ctx.clearRect(0,0,size,size);ctx.fillStyle='#18231c';ctx.fillRect(0,0,size,size);ctx.strokeStyle='rgba(181,193,164,.09)';ctx.lineWidth=1;for(let i=10;i<size;i+=24){ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i,size);ctx.stroke();ctx.beginPath();ctx.moveTo(0,i);ctx.lineTo(size,i);ctx.stroke();}ctx.strokeStyle='rgba(196,185,143,.24)';ctx.lineWidth=9;ctx.beginPath();ctx.moveTo(size/2+(-9-p.x)*scale,0);ctx.lineTo(size/2+(-9-p.x)*scale,size);ctx.stroke();
    const dot=(pos,color,r)=>{const x=size/2+(pos.x-p.x)*scale,y=size/2+(pos.z-p.z)*scale;if(x<0||y<0||x>size||y>size)return;ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();};
    for(const z of this.zombies)if(!z.dead&&distanceXZ(z.root.position,p)<30)dot(z.root.position,'#d45a45',2);for(const r of this.world.resources)if(!r.dead&&r.interactable)dot(r.root.position,'#d8c560',1.7);dot(this.companion.root.position,'#61d4bd',3);ctx.save();ctx.translate(size/2,size/2);ctx.rotate(-this.player.root.rotation.y);ctx.fillStyle='#e3ed77';ctx.beginPath();ctx.moveTo(0, -7);ctx.lineTo(5,6);ctx.lineTo(0,3);ctx.lineTo(-5,6);ctx.closePath();ctx.fill();ctx.restore();ctx.strokeStyle='rgba(211,227,181,.15)';ctx.strokeRect(.5,.5,size-1,size-1);
  }

  caption(text,duration=3600){clearTimeout(this.captionTimer);this.ui.caption.textContent=text;this.ui.caption.classList.add('visible');this.captionTimer=setTimeout(()=>this.ui.caption.classList.remove('visible'),duration);}
  toast(kicker,text){const item=document.createElement('div');item.className='toast';item.innerHTML=`<strong>${kicker}</strong><span>${text}</span>`;this.ui.toasts.appendChild(item);setTimeout(()=>item.remove(),3100);}
}

class Soundscape {
  constructor(){this.ctx=null;this.stepTimer=0;}
  start(){try{this.ctx??=new AudioContext();this.ctx.resume();this.wind();}catch{}}
  tone(freq,duration,type='sine',volume=.035,slide=0){if(!this.ctx)return;const now=this.ctx.currentTime,osc=this.ctx.createOscillator(),gain=this.ctx.createGain();osc.type=type;osc.frequency.setValueAtTime(freq,now);if(slide)osc.frequency.exponentialRampToValueAtTime(Math.max(20,freq+slide),now+duration);gain.gain.setValueAtTime(volume,now);gain.gain.exponentialRampToValueAtTime(.0001,now+duration);osc.connect(gain).connect(this.ctx.destination);osc.start(now);osc.stop(now+duration);}
  wind(){if(!this.ctx)return;const seconds=3,buffer=this.ctx.createBuffer(1,this.ctx.sampleRate*seconds,this.ctx.sampleRate),data=buffer.getChannelData(0);let last=0;for(let i=0;i<data.length;i++){last=last*.985+(Math.random()*2-1)*.015;data[i]=last;}const source=this.ctx.createBufferSource(),filter=this.ctx.createBiquadFilter(),gain=this.ctx.createGain();source.buffer=buffer;source.loop=true;filter.type='lowpass';filter.frequency.value=480;gain.gain.value=.055;source.connect(filter).connect(gain).connect(this.ctx.destination);source.start();}
  click(){this.tone(420,.045,'square',.018,-100);}swing(){this.tone(160,.16,'sawtooth',.025,-100);}hit(stone=false){this.tone(stone?110:75,.11,'square',.04,-45);}pickup(){this.tone(480,.1,'sine',.03,310);setTimeout(()=>this.tone(680,.12,'sine',.02,180),70);}craft(){this.tone(240,.13,'square',.035,170);setTimeout(()=>this.tone(510,.18,'sine',.03,220),100);}empty(){this.tone(90,.06,'square',.025,10);}shoot(volume=1){this.tone(76,.15,'sawtooth',.12*volume,-50);this.tone(900,.045,'square',.035*volume,-600);}hurt(){this.tone(62,.14,'sawtooth',.04,-25);}growl(volume=1){this.tone(52,.65,'sawtooth',.028*volume,-17);}zombieDown(){this.tone(88,.3,'sawtooth',.03,-50);}end(win){this.tone(win?330:65,1.2,win?'sine':'sawtooth',.05,win?440:-30);}
  footstep(dt,sprint){this.stepTimer-=dt;if(this.stepTimer<=0){this.stepTimer=sprint?.28:.42;this.tone(62,.055,'square',.012,-20);}}
}
