import * as THREE from 'three';

/**
 * Tiny purpose-built runtime used by Afterlight. Three.js handles GPU primitives;
 * this class owns simulation timing, system ordering, input and game state.
 */
export class AfterlightEngine {
  constructor(container) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.08, 420);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.input = new InputManager(this.renderer.domElement);
    this.events = new EventBus();
    this.systems = [];
    this.running = false;
    this.paused = false;
    this.lastTime = 0;
    this.accumulator = 0;
    this.fixedStep = 1 / 60;
    this.maxFrame = 0.1;
    this.onResize = this.onResize.bind(this);
    this.frame = this.frame.bind(this);
    addEventListener('resize', this.onResize);
  }

  addSystem(name, update, priority = 0) {
    this.systems.push({ name, update, priority });
    this.systems.sort((a, b) => a.priority - b.priority);
    return this;
  }

  removeSystem(name) { this.systems = this.systems.filter((s) => s.name !== name); }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    requestAnimationFrame(this.frame);
  }

  setPaused(value) {
    this.paused = value;
    this.input.enabled = !value;
    this.events.emit(value ? 'pause' : 'resume');
  }

  frame(now) {
    if (!this.running) return;
    const frameTime = Math.min((now - this.lastTime) / 1000, this.maxFrame);
    this.lastTime = now;
    if (!this.paused) {
      this.accumulator += frameTime;
      while (this.accumulator >= this.fixedStep) {
        for (const system of this.systems) system.update(this.fixedStep, false);
        this.accumulator -= this.fixedStep;
      }
      const alpha = this.accumulator / this.fixedStep;
      for (const system of this.systems) system.update(frameTime, true, alpha);
    }
    this.renderer.render(this.scene, this.camera);
    this.input.endFrame();
    requestAnimationFrame(this.frame);
  }

  onResize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  }

  dispose() {
    this.running = false;
    removeEventListener('resize', this.onResize);
    this.input.dispose();
    this.renderer.dispose();
  }
}

export class EventBus {
  constructor() { this.listeners = new Map(); }
  on(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(fn);
    return () => this.listeners.get(type)?.delete(fn);
  }
  emit(type, payload) { this.listeners.get(type)?.forEach((fn) => fn(payload)); }
}

export class InputManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.buttons = new Set();
    this.buttonPressed = new Set();
    this.mouseDelta = { x: 0, y: 0 };
    this.wheel = 0;
    this.enabled = true;
    this.touchAxis = { x: 0, y: 0 };
    this._handlers = [];
    this.listen(window, 'keydown', (e) => {
      if (['KeyW','KeyA','KeyS','KeyD','ShiftLeft','Space','KeyE','KeyC','Digit1','Digit2','Digit3','Digit4','Escape'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    this.listen(window, 'keyup', (e) => this.keys.delete(e.code));
    this.listen(canvas, 'mousedown', (e) => {
      if (!this.buttons.has(e.button)) this.buttonPressed.add(e.button);
      this.buttons.add(e.button);
      if (this.enabled && matchMedia('(pointer: fine)').matches && document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
    });
    this.listen(window, 'mouseup', (e) => this.buttons.delete(e.button));
    this.listen(window, 'mousemove', (e) => {
      if (document.pointerLockElement === canvas && this.enabled) {
        this.mouseDelta.x += e.movementX;
        this.mouseDelta.y += e.movementY;
      }
    });
    this.listen(canvas, 'wheel', (e) => { this.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    this.listen(canvas, 'contextmenu', (e) => e.preventDefault());
    this.setupTouch();
  }
  listen(target, type, fn, options) { target.addEventListener(type, fn, options); this._handlers.push([target, type, fn, options]); }
  down(code) { return this.enabled && this.keys.has(code); }
  justPressed(code) { return this.enabled && this.pressed.has(code); }
  mouseDown(button = 0) { return this.enabled && this.buttons.has(button); }
  mousePressed(button = 0) { return this.enabled && this.buttonPressed.has(button); }
  setupTouch() {
    const stick = document.querySelector('#move-stick');
    const knob = stick?.querySelector('i');
    if (!stick || !knob) return;
    let id = null;
    const update = (touch) => {
      const r = stick.getBoundingClientRect();
      const dx = touch.clientX - (r.left + r.width / 2);
      const dy = touch.clientY - (r.top + r.height / 2);
      const len = Math.max(1, Math.hypot(dx, dy));
      const radius = Math.min(32, len);
      this.touchAxis.x = (dx / len) * (radius / 32);
      this.touchAxis.y = (dy / len) * (radius / 32);
      knob.style.transform = `translate(${this.touchAxis.x * 27}px, ${this.touchAxis.y * 27}px)`;
    };
    this.listen(stick, 'touchstart', (e) => { id = e.changedTouches[0].identifier; update(e.changedTouches[0]); e.preventDefault(); }, { passive: false });
    this.listen(stick, 'touchmove', (e) => { const t = [...e.changedTouches].find((x) => x.identifier === id); if (t) update(t); e.preventDefault(); }, { passive: false });
    const end = () => { id = null; this.touchAxis.x = this.touchAxis.y = 0; knob.style.transform = ''; };
    this.listen(stick, 'touchend', end);
    this.listen(document.querySelector('#mobile-action'), 'touchstart', (e) => { this.buttonPressed.add(0); e.preventDefault(); }, { passive: false });
    this.listen(document.querySelector('#mobile-use'), 'touchstart', (e) => { this.pressed.add('KeyE'); e.preventDefault(); }, { passive: false });
  }
  endFrame() {
    this.pressed.clear(); this.buttonPressed.clear();
    this.mouseDelta.x = this.mouseDelta.y = 0; this.wheel = 0;
  }
  dispose() { this._handlers.forEach(([t, e, f, o]) => t.removeEventListener(e, f, o)); }
}
