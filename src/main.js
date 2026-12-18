import * as THREE from 'three';
import './style.css';

const WORLD_SIZE = 30;
const DB_NAME = 'ultrabloxcraft';
const DB_VERSION = 2;
const STORE_NAME = 'worlds';
const SCRIPT_STORE_NAME = 'clientScripts';
const APPEARANCE_KEY = 'ultrabloxcraft-client-appearance-v1';
const TYPES = [
  { name: 'Grass', color: '#62a94d', top: '#79c95d', bottom: '#705139' },
  { name: 'Dirt', color: '#705139' },
  { name: 'Stone', color: '#7e8791' },
  { name: 'Sand', color: '#d9c58a' },
  { name: 'Wood', color: '#76502f', side: '#93673d' },
  { name: 'Leaves', color: '#3f8a42' },
  { name: 'Brick', color: '#a85d4e' },
  { name: 'Glowstone', color: '#e6b94f', emissive: true }
];

const game = document.getElementById('game');
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2('#8dc4ed', 0.018);
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 180);
camera.rotation.order = 'YXZ';
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
game.appendChild(renderer.domElement);

const hemi = new THREE.HemisphereLight('#d9efff', '#4f5436', 1.8);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff4cf', 2);
scene.add(sun);

const world = new Map();
let worldMesh = null;
let selected = 0;
let paused = true;
let yaw = 0;
let pitch = 0;
let vy = 0;
let grounded = false;
let worldTime = 0.23;
let currentWorld = null;
let gameMode = 'survival';
let inventory = Array(TYPES.length).fill(0);
let health = 20;
let hunger = 20;
let berries = 0;
let currentScriptId = null;
let builderReturnPage = 'home';
let hungerClock = 0;
let starvationClock = 0;
let regenClock = 0;
const keys = {};
function key(x, y, z) { return `${x},${y},${z}`; }
function get(x, y, z) { return world.get(key(x, y, z)); }
function setBlock(x, y, z, type) {
  if (type === null) world.delete(key(x, y, z));
  else world.set(key(x, y, z), type);
}
function terrainHeight(x, z) {
  const broad = Math.sin(x * 0.18) * 1.5 + Math.cos(z * 0.14) * 1.3;
  const detail = Math.sin((x + z) * 0.38) * 0.55 + Math.cos((x - z) * 0.29) * 0.45;
  return Math.max(3, Math.floor(7 + broad + detail));
}
function generateWorld() {
  for (let x = -WORLD_SIZE; x <= WORLD_SIZE; x++) {
    for (let z = -WORLD_SIZE; z <= WORLD_SIZE; z++) {
      const h = terrainHeight(x, z);
      for (let y = 0; y <= h; y++) {
        let type = y === h ? 0 : y > h - 3 ? 1 : 2;
        if (h <= 5 && y >= h - 1) type = 3;
        setBlock(x, y, z, type);
      }
    }
  }
  for (let i = 0; i < 38; i++) {
    const x = Math.floor((Math.random() - 0.5) * 48);
    const z = Math.floor((Math.random() - 0.5) * 48);
    const h = terrainHeight(x, z);
    if (h < 5) continue;
    const trunk = 3 + Math.floor(Math.random() * 2);
    for (let y = 1; y <= trunk; y++) setBlock(x, h + y, z, 4);
    for (let lx = -2; lx <= 2; lx++) {
      for (let ly = -1; ly <= 2; ly++) {
        for (let lz = -2; lz <= 2; lz++) {
          if (Math.abs(lx) + Math.abs(lz) + Math.abs(ly) > 4) continue;
          if (!get(x + lx, h + trunk + ly, z + lz)) setBlock(x + lx, h + trunk + ly, z + lz, 5);
        }
      }
    }
  }
  setBlock(0, 9, 0, 7);
}
function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
      if (!request.result.objectStoreNames.contains(SCRIPT_STORE_NAME)) {
        request.result.createObjectStore(SCRIPT_STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
const database = openDatabase();
function databaseRequest(mode, action, storeName = STORE_NAME) {
  return database.then(db => new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const request = action(transaction.objectStore(storeName));
    let result;
    request.onsuccess = () => { result = request.result; };
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error || new Error('World storage transaction aborted'));
  }));
}
function listWorlds() { return databaseRequest('readonly', store => store.getAll()); }
function getWorld(id) { return databaseRequest('readonly', store => store.get(id)); }
function putWorld(record) { return databaseRequest('readwrite', store => store.put(record)); }
function removeWorld(id) { return databaseRequest('readwrite', store => store.delete(id)); }
function listScripts() { return databaseRequest('readonly', store => store.getAll(), SCRIPT_STORE_NAME); }
function putScript(script) { return databaseRequest('readwrite', store => store.put(script), SCRIPT_STORE_NAME); }
function removeScript(id) { return databaseRequest('readwrite', store => store.delete(id), SCRIPT_STORE_NAME); }
function makeWorldRecord() {
  return {
    ...currentWorld,
    world: [...world],
    player: { x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw, pitch },
    inventory: [...inventory],
    health,
    hunger,
    berries,
    updatedAt: Date.now()
  };
}
async function saveWorld(showToast = true) {
  if (!currentWorld) return;
  try {
    await putWorld(makeWorldRecord());
    if (showToast) toast('World saved');
  } catch (error) {
    console.error('Unable to save world to IndexedDB', error);
    toast('Could not save world');
  }
}
function scheduleSave() {
  if (!currentWorld) return;
  clearTimeout(scheduleSave.timer);
  scheduleSave.timer = setTimeout(() => saveWorld(false), 500);
}
function rebuildMesh() {
  if (worldMesh) {
    scene.remove(worldMesh);
    worldMesh.geometry.dispose();
    worldMesh.material.dispose();
  }
  const positions = [], normals = [], colors = [], indices = [];
  const faces = [
    [[0,1,1],[0,0,1],[0,0,0],[0,1,0]],
    [[1,1,0],[1,0,0],[1,0,1],[1,1,1]],
    [[0,1,0],[0,1,1],[1,1,1],[1,1,0]],
    [[0,0,1],[0,0,0],[1,0,0],[1,0,1]],
    [[1,1,0],[1,0,0],[0,0,0],[0,1,0]],
    [[0,1,1],[0,0,1],[1,0,1],[1,1,1]]
  ];
  const faceNormals = [[-1,0,0],[1,0,0],[0,1,0],[0,-1,0],[0,0,-1],[0,0,1]];
  for (const [k, type] of world) {
    const [x, y, z] = k.split(',').map(Number);
    const neighbors = [get(x-1,y,z),get(x+1,y,z),get(x,y+1,z),get(x,y-1,z),get(x,y,z-1),get(x,y,z+1)];
    for (let f = 0; f < faces.length; f++) {
      if (neighbors[f] !== undefined) continue;
      let base = TYPES[type].color;
      if (f === 2 && TYPES[type].top) base = TYPES[type].top;
      if (f === 3 && TYPES[type].bottom) base = TYPES[type].bottom;
      if ((f === 4 || f === 5) && TYPES[type].side) base = TYPES[type].side;
      const c = new THREE.Color(base);
      if (f === 0) c.multiplyScalar(.78);
      if (f === 1) c.multiplyScalar(.92);
      if (f === 3) c.multiplyScalar(.58);
      if (f === 4) c.multiplyScalar(.84);
      const start = positions.length / 3;
      for (const v of faces[f]) {
        positions.push(x + v[0] - 0.5, y + v[1] - 0.5, z + v[2] - 0.5);
        normals.push(...faceNormals[f]);
        colors.push(c.r, c.g, c.b);
      }
      indices.push(start, start+1, start+2, start, start+2, start+3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  worldMesh = new THREE.Mesh(geometry, material);
  scene.add(worldMesh);
}
rebuildMesh();

const sunBall = new THREE.Mesh(new THREE.SphereGeometry(3,12,8), new THREE.MeshBasicMaterial({ color:'#fff1a6', fog:false }));
scene.add(sunBall);
camera.position.set(0, terrainHeight(0,0)+2.2, 10);
document.getElementById('crosshair').style.display = 'none';
document.getElementById('hud').style.display = 'none';

function collides(pos) {
  const radius = 0.28, feet = pos.y - 1.62, head = pos.y + 0.15;
  for (let x = Math.floor(pos.x-radius); x <= Math.floor(pos.x+radius); x++)
    for (let z = Math.floor(pos.z-radius); z <= Math.floor(pos.z+radius); z++)
      for (let y = Math.floor(feet); y <= Math.floor(head); y++)
        if (get(x,y,z) !== undefined) return true;
  return false;
}
function updatePlayer(dt) {
  if (paused) return;
  const forward = (keys.KeyW ? 1 : 0)-(keys.KeyS ? 1 : 0);
  const right = (keys.KeyD ? 1 : 0)-(keys.KeyA ? 1 : 0);
  const speed = keys.ShiftLeft || keys.ShiftRight ? 8.2 : 5.2;
  const len = Math.hypot(forward,right) || 1;
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const dx = (right*cos-forward*sin)/len*speed*dt;
  const dz = (-forward*cos-right*sin)/len*speed*dt;
  const old = camera.position.clone();
  camera.position.x += dx;
  if (collides(camera.position)) camera.position.x = old.x;
  camera.position.z += dz;
  if (collides(camera.position)) camera.position.z = old.z;
  vy -= 19*dt;
  camera.position.y += vy*dt;
  if (collides(camera.position)) {
    if (vy < 0) {
      grounded = true;
      if (gameMode === 'survival' && vy < -11) damage(Math.floor((-vy - 8) / 3));
    }
    camera.position.y = old.y;
    vy = 0;
  } else grounded = false;
  if (camera.position.y < -8) {
    if (gameMode === 'survival') damage(health);
    respawn();
  }
}
function damage(amount) {
  if (gameMode !== 'survival' || amount <= 0) return;
  health = Math.max(0, health - amount);
  updateSurvivalStatus();
  if (health === 0) {
    health = 10;
    hunger = Math.max(hunger, 10);
    inventory = Array(TYPES.length).fill(0);
    toast('You fainted. Respawned with half health.');
    respawn();
  }
  scheduleSave();
}
function respawn() {
  camera.position.set(0, terrainHeight(0,0)+2.2, 10);
  vy = 0;
}
function updateSurvival(dt) {
  if (paused || gameMode !== 'survival') return;
  hungerClock += dt;
  starvationClock += dt;
  regenClock += dt;
  if (hungerClock >= 45) {
    hungerClock -= 45;
    hunger = Math.max(0, hunger - 1);
    scheduleSave();
  }
  if (hunger === 0 && starvationClock >= 4) {
    starvationClock = 0;
    damage(1);
  } else if (hunger > 0) {
    starvationClock = 0;
  }
  if (hunger >= 18 && health < 20 && regenClock >= 3) {
    regenClock = 0;
    hunger = Math.max(0, hunger - 1);
    health = Math.min(20, health + 1);
    scheduleSave();
  } else if (hunger < 18 || health >= 20) {
    regenClock = 0;
  }
  updateSurvivalStatus();
}

const raycaster = new THREE.Raycaster();
raycaster.far = 7;
function targetBlock() {
  raycaster.setFromCamera(new THREE.Vector2(0,0),camera);
  const hit = raycaster.intersectObject(worldMesh,false)[0];
  if (!hit) return null;
  const n = hit.face.normal;
  const p = hit.point.clone();
  p.addScaledVector(n,-0.01);
  const block = new THREE.Vector3(Math.floor(p.x+.5),Math.floor(p.y+.5),Math.floor(p.z+.5));
  const place = new THREE.Vector3(Math.floor(p.x+n.x*.52+.5),Math.floor(p.y+n.y*.52+.5),Math.floor(p.z+n.z*.52+.5));
  return { block, place };
}
function mine() {
  if (paused) return;
  const t = targetBlock();
  if (!t) return;
  const b=t.block;
  const type = get(b.x,b.y,b.z);
  if (type !== undefined) {
    if (gameMode === 'survival' && inventory[type] >= 64) {
      toast(`${TYPES[type].name} stack is full`);
      return;
    }
    if (gameMode === 'survival') inventory[type]++;
    if (gameMode === 'survival' && type === 5 && berries < 64) berries++;
    setBlock(b.x,b.y,b.z,null);
    rebuildMesh();
    buildHotbar();
    scheduleSave();
  }
}
function place() {
  if (paused) return;
  const t=targetBlock();
  if (!t) return;
  const p=t.place;
  if (p.y<0 || p.y>29) return;
  const px=camera.position.x,py=camera.position.y,pz=camera.position.z;
  const inside=px>p.x-.78&&px<p.x+.78&&py-1.62<p.y+.5&&py+.15>p.y-.5&&pz>p.z-.78&&pz<p.z+.78;
  if (gameMode === 'survival' && inventory[selected] < 1) {
    toast(`No ${TYPES[selected].name.toLowerCase()} blocks`);
    return;
  }
  if (!inside&&get(p.x,p.y,p.z)===undefined) {
    setBlock(p.x,p.y,p.z,selected);
    if (gameMode === 'survival') inventory[selected]--;
    rebuildMesh();
    buildHotbar();
    scheduleSave();
  }
}
function toast(text) {
  const el=document.getElementById('toast');
  el.textContent=text;
  el.style.opacity=1;
  clearTimeout(toast.timer);
  toast.timer=setTimeout(()=>el.style.opacity=0,1400);
}
function buildHotbar() {
  const hotbar=document.getElementById('hotbar');
  hotbar.innerHTML='';
  TYPES.forEach((type,i)=>{
    const slot=document.createElement('div');
    slot.className='slot'+(i===selected?' active':'');
    const quantity = gameMode === 'survival' ? `<small class="quantity">${inventory[i]}</small>` : '';
    slot.innerHTML=`<b>${i+1}</b><div class="swatch" style="background:${type.color}"></div>${quantity}`;
    slot.title=type.name;
    slot.addEventListener('click',()=>selectBlock(i));
    hotbar.appendChild(slot);
  });
}
function selectBlock(i){selected=i;buildHotbar();toast(TYPES[i].name);}
buildHotbar();
function showPage(name) {
  for (const page of document.querySelectorAll('.menu-page')) page.hidden = page.id !== `${name}-page`;
  document.getElementById('menu').style.display = 'block';
}
function updateSurvivalStatus() {
  const status = document.getElementById('survival-status');
  status.textContent = gameMode === 'survival' ? `♥ ${health}/20   ◆ ${hunger}/20   Berries ${berries} (F)` : '';
  status.style.display = gameMode === 'survival' && currentWorld ? 'block' : 'none';
}
function readAppearance() {
  const defaults = { accent: '#70a84b', scale: 100, coordinates: true, hotbar: true };
  try {
    const saved = JSON.parse(localStorage.getItem(APPEARANCE_KEY) || '{}');
    return {
      accent: /^#[0-9a-f]{6}$/i.test(saved.accent) ? saved.accent : defaults.accent,
      scale: Math.max(80, Math.min(125, Number(saved.scale) || defaults.scale)),
      coordinates: saved.coordinates !== false,
      hotbar: saved.hotbar !== false
    };
  } catch {
    return defaults;
  }
}
function applyAppearance(settings) {
  document.documentElement.style.setProperty('--ui-accent', settings.accent);
  document.documentElement.style.setProperty('--ui-scale', String(settings.scale / 100));
  document.getElementById('accent-color').value = settings.accent;
  document.getElementById('ui-scale').value = settings.scale;
  document.getElementById('scale-value').value = `${settings.scale}%`;
  document.getElementById('show-coordinates').checked = settings.coordinates;
  document.getElementById('show-hotbar').checked = settings.hotbar;
  document.getElementById('coords').style.display = settings.coordinates ? '' : 'none';
  document.getElementById('daytime').style.display = settings.coordinates ? '' : 'none';
  document.getElementById('hotbar').style.display = settings.hotbar ? 'flex' : 'none';
}
function saveAppearance() {
  const settings = {
    accent: document.getElementById('accent-color').value,
    scale: Number(document.getElementById('ui-scale').value),
    coordinates: document.getElementById('show-coordinates').checked,
    hotbar: document.getElementById('show-hotbar').checked
  };
  applyAppearance(settings);
  try {
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(settings));
    toast('Appearance saved');
  } catch (error) {
    console.error('Unable to save client appearance', error);
    toast('Could not save appearance');
  }
}
function clearScriptEditor() {
  currentScriptId = null;
  document.getElementById('script-name').value = 'My Script';
  document.getElementById('script-source').value = '';
}
async function refreshScriptList() {
  const list = document.getElementById('script-list');
  list.replaceChildren();
  try {
    const scripts = (await listScripts()).sort((a,b) => b.updatedAt - a.updatedAt);
    if (!scripts.length) {
      list.innerHTML = '<p class="empty-worlds">No scripts saved on this device.</p>';
      return;
    }
    for (const script of scripts) {
      const card = document.createElement('div');
      card.className = 'script-card';
      const title = document.createElement('strong');
      title.textContent = script.name;
      const actions = document.createElement('div');
      actions.className = 'script-card-actions';
      const edit = document.createElement('button');
      edit.className = 'secondary';
      edit.textContent = 'Edit';
      edit.addEventListener('click', () => {
        currentScriptId = script.id;
        document.getElementById('script-name').value = script.name;
        document.getElementById('script-source').value = script.code;
      });
      const run = document.createElement('button');
      run.textContent = 'Run';
      run.addEventListener('click', () => {
        currentScriptId = script.id;
        document.getElementById('script-name').value = script.name;
        document.getElementById('script-source').value = script.code;
        runCurrentScript();
      });
      const remove = document.createElement('button');
      remove.className = 'danger';
      remove.textContent = 'Delete';
      remove.addEventListener('click', () => deleteScript(script.id, script.name));
      actions.append(edit, run, remove);
      card.append(title, actions);
      list.append(card);
    }
  } catch (error) {
    console.error('Unable to read client scripts from IndexedDB', error);
    list.innerHTML = '<p class="empty-worlds">Could not load saved scripts.</p>';
  }
}
async function saveCurrentScript() {
  const name = document.getElementById('script-name').value.trim();
  const code = document.getElementById('script-source').value;
  if (!name || !code.trim()) {
    toast('Add a name and script source');
    return;
  }
  const script = { id: currentScriptId || crypto.randomUUID(), name, code, updatedAt: Date.now() };
  try {
    await putScript(script);
    currentScriptId = script.id;
    await refreshScriptList();
    toast('Script saved on this device');
  } catch (error) {
    console.error('Unable to save client script to IndexedDB', error);
    toast('Could not save script');
  }
}
async function deleteScript(id, name) {
  if (!confirm(`Delete the script "${name}"?`)) return;
  try {
    await removeScript(id);
    if (currentScriptId === id) clearScriptEditor();
    await refreshScriptList();
  } catch (error) {
    console.error('Unable to delete client script from IndexedDB', error);
    toast('Could not delete script');
  }
}
const gameApi = Object.freeze({
  toast: message => toast(String(message)),
  getPlayerPosition: () => ({
    x: Number(camera.position.x.toFixed(2)),
    y: Number(camera.position.y.toFixed(2)),
    z: Number(camera.position.z.toFixed(2))
  }),
  getGameMode: () => gameMode,
  getBlock: (x,y,z) => {
    const type = get(x,y,z);
    return type === undefined ? null : type;
  },
  setBlock: (x,y,z,type) => {
    if (![x,y,z].every(Number.isInteger) || Math.abs(x) > 256 || y < 0 || y > 64 || Math.abs(z) > 256) {
      throw new RangeError('Block coordinates must be integers within the supported world bounds.');
    }
    if (type !== null && (!Number.isInteger(type) || type < 0 || type >= TYPES.length)) {
      throw new RangeError(`Block type must be null or an index from 0 to ${TYPES.length - 1}.`);
    }
    setBlock(x,y,z,type);
    rebuildMesh();
    scheduleSave();
  },
  getInventory: () => TYPES.map((type,index) => ({ name: type.name, count: inventory[index] })),
  selectBlock: index => {
    if (!Number.isInteger(index) || index < 0 || index >= TYPES.length) throw new RangeError('Invalid block selection.');
    selectBlock(index);
  },
  saveWorld: () => saveWorld()
});
window.ultraBloxCraft = gameApi;
function runCurrentScript() {
  const code = document.getElementById('script-source').value;
  if (!code.trim()) {
    toast('Script is empty');
    return;
  }
  if (!confirm('This script has unrestricted access to the game page and browser storage. Run it only if you trust its source. Continue?')) return;
  try {
    const result = new Function('game', `"use strict";\n${code}`)(gameApi);
    if (result && typeof result.then === 'function') {
      Promise.resolve(result).catch(error => {
        console.error('Custom script failed', error);
        toast(`Script error: ${error.message}`);
      });
    }
    toast('Script ran');
  } catch (error) {
    console.error('Custom script failed', error);
    toast(`Script error: ${error.message}`);
  }
}
function openBuilder(returnPage) {
  builderReturnPage = returnPage;
  applyAppearance(readAppearance());
  showPage('builder');
  refreshScriptList();
}
async function refreshWorldList() {
  const list = document.getElementById('world-list');
  list.replaceChildren();
  try {
    const records = (await listWorlds()).sort((a,b) => b.updatedAt - a.updatedAt);
    if (!records.length) {
      list.innerHTML = '<p class="empty-worlds">No saved worlds yet. Create one to begin.</p>';
      return;
    }
    for (const record of records) {
      const card = document.createElement('div');
      card.className = 'world-card';
      const info = document.createElement('div');
      const date = new Date(record.updatedAt || record.createdAt).toLocaleDateString();
      info.innerHTML = `<strong></strong><small>${record.mode === 'survival' ? 'Survival' : 'Creative'} · Saved ${date}</small>`;
      info.querySelector('strong').textContent = record.name;
      const actions = document.createElement('div');
      actions.className = 'world-card-actions';
      const loadButton = document.createElement('button');
      loadButton.textContent = 'Open';
      loadButton.addEventListener('click', () => openWorld(record.id));
      const deleteButton = document.createElement('button');
      deleteButton.textContent = 'Delete';
      deleteButton.className = 'danger';
      deleteButton.addEventListener('click', () => deleteWorld(record.id, record.name));
      actions.append(loadButton, deleteButton);
      card.append(info, actions);
      list.append(card);
    }
  } catch (error) {
    console.error('Unable to read worlds from IndexedDB', error);
    list.innerHTML = '<p class="empty-worlds">World storage is unavailable in this browser.</p>';
  }
}
function prepareWorldScreen() {
  document.getElementById('active-world-title').textContent = currentWorld.name;
  document.getElementById('active-world-mode').textContent =
    `${gameMode === 'survival' ? 'Survival' : 'Creative'} mode · Progress saves automatically`;
  updateSurvivalStatus();
  buildHotbar();
  document.getElementById('hud').style.display = 'none';
  document.getElementById('crosshair').style.display = 'none';
  showPage('pause');
}
function enterWorld() {
  if (currentWorld) renderer.domElement.requestPointerLock();
}
function spawnNewWorld(name, mode) {
  world.clear();
  generateWorld();
  currentWorld = {
    id: crypto.randomUUID(),
    name,
    mode,
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
  gameMode = mode;
  inventory = Array(TYPES.length).fill(0);
  if (mode === 'survival') inventory[1] = 16;
  health = 20;
  hunger = 20;
  berries = mode === 'survival' ? 4 : 0;
  hungerClock = starvationClock = regenClock = 0;
  yaw = 0;
  pitch = 0;
  camera.rotation.set(0,0,0);
  respawn();
  rebuildMesh();
}
async function createWorld() {
  const name = document.getElementById('world-name').value.trim();
  if (!name) {
    toast('Enter a world name');
    return;
  }
  spawnNewWorld(name, document.getElementById('world-mode').value);
  try {
    await putWorld(makeWorldRecord());
    prepareWorldScreen();
  } catch (error) {
    console.error('Unable to create world in IndexedDB', error);
    currentWorld = null;
    toast('Could not create world. Check browser storage settings.');
  }
}
async function openWorld(id) {
  try {
    const record = await getWorld(id);
    if (!record) {
      toast('That world could not be found');
      await refreshWorldList();
      return;
    }
    world.clear();
    for (const [position, type] of record.world) world.set(position, type);
    currentWorld = record;
    gameMode = record.mode === 'creative' ? 'creative' : 'survival';
    inventory = TYPES.map((_,i) => Math.max(0, Math.min(64, Number(record.inventory?.[i]) || 0)));
    health = Math.max(0, Math.min(20, Number(record.health ?? 20)));
    hunger = Math.max(0, Math.min(20, Number(record.hunger ?? 20)));
    berries = Math.max(0, Math.min(64, Number(record.berries ?? 0)));
    hungerClock = starvationClock = regenClock = 0;
    yaw = Number(record.player?.yaw) || 0;
    pitch = Number(record.player?.pitch) || 0;
    camera.position.set(
      Number(record.player?.x) || 0,
      Number(record.player?.y) || terrainHeight(0,0)+2.2,
      Number(record.player?.z ?? 10)
    );
    camera.rotation.set(pitch,yaw,0);
    rebuildMesh();
    prepareWorldScreen();
  } catch (error) {
    console.error('Unable to load world from IndexedDB', error);
    toast('Could not load world');
  }
}
async function deleteWorld(id, name) {
  if (!confirm(`Delete "${name}" permanently?`)) return false;
  try {
    await removeWorld(id);
    if (currentWorld?.id === id) currentWorld = null;
    await refreshWorldList();
    return true;
  } catch (error) {
    console.error('Unable to delete world from IndexedDB', error);
    toast('Could not delete world');
    return false;
  }
}
async function saveAndHome() {
  await saveWorld(false);
  if (document.pointerLockElement) document.exitPointerLock();
  currentWorld = null;
  document.getElementById('hud').style.display = 'none';
  document.getElementById('crosshair').style.display = 'none';
  applyAppearance(readAppearance());
  showPage('home');
  refreshWorldList();
}
document.getElementById('new-world').addEventListener('click', () => showPage('create'));
document.getElementById('open-builder').addEventListener('click', () => openBuilder('home'));
document.getElementById('pause-builder').addEventListener('click', () => openBuilder('pause'));
document.getElementById('builder-back').addEventListener('click', () => showPage(builderReturnPage));
document.getElementById('save-appearance').addEventListener('click', saveAppearance);
document.getElementById('ui-scale').addEventListener('input', event => {
  document.getElementById('scale-value').value = `${event.target.value}%`;
  document.documentElement.style.setProperty('--ui-scale', String(Number(event.target.value) / 100));
});
document.getElementById('accent-color').addEventListener('input', event => {
  document.documentElement.style.setProperty('--ui-accent', event.target.value);
});
document.getElementById('new-script').addEventListener('click', clearScriptEditor);
document.getElementById('save-script').addEventListener('click', saveCurrentScript);
document.getElementById('run-script').addEventListener('click', runCurrentScript);
document.getElementById('create-world').addEventListener('click', createWorld);
document.getElementById('enter-world').addEventListener('click', enterWorld);
document.getElementById('save-home').addEventListener('click', saveAndHome);
document.getElementById('delete-world').addEventListener('click', () => {
  if (currentWorld) deleteWorld(currentWorld.id, currentWorld.name).then(deleted => deleted && saveAndHome());
});
for (const button of document.querySelectorAll('[data-page]')) {
  button.addEventListener('click', () => showPage(button.dataset.page));
}
document.addEventListener('pointerlockchange',()=>{
  paused=document.pointerLockElement!==renderer.domElement;
  document.getElementById('menu').style.display = paused ? 'block' : 'none';
  document.getElementById('hud').style.display = paused ? 'none' : 'block';
  document.getElementById('crosshair').style.display = paused ? 'none' : 'block';
  if (paused && currentWorld) showPage('pause');
});
document.addEventListener('mousemove',e=>{
  if(paused)return;
  yaw-=e.movementX*.0022;
  pitch-=e.movementY*.0022;
  pitch=Math.max(-Math.PI/2+.01,Math.min(Math.PI/2-.01,pitch));
  camera.rotation.set(pitch,yaw,0);
});
document.addEventListener('keydown',e=>{
  keys[e.code]=true;
  if(/^Digit[1-8]$/.test(e.code))selectBlock(Number(e.code.slice(-1))-1);
  if(e.code==='KeyE')saveWorld(true);
  if(e.code==='KeyF'&&!paused&&gameMode==='survival'&&berries>0&&hunger<20){
    berries--;
    hunger=Math.min(20,hunger+6);
    hungerClock=0;
    updateSurvivalStatus();
    scheduleSave();
    toast('Ate a berry');
  }
  if(e.code==='Space'&&grounded&&!paused){vy=7.7;grounded=false;}
});
document.addEventListener('keyup',e=>keys[e.code]=false);
window.addEventListener('pagehide', () => { if (currentWorld) saveWorld(false); });
document.addEventListener('mousedown',e=>{
  if(paused)return;
  if(e.button===0)mine();
  if(e.button===2)place();
});
document.addEventListener('contextmenu',e=>e.preventDefault());

let last=performance.now();
let autosaveClock=0;
function animate(now){
  requestAnimationFrame(animate);
  const dt=Math.min(.05,(now-last)/1000);
  last=now;
  updatePlayer(dt);
  updateSurvival(dt);
  autosaveClock+=dt;
  if(autosaveClock>=15){
    autosaveClock=0;
    if(currentWorld&&!paused)saveWorld(false);
  }
  worldTime=(worldTime+dt/900)%1;
  const angle=worldTime*Math.PI*2;
  const sunHeight=Math.sin(angle);
  const daylight=THREE.MathUtils.smoothstep(sunHeight,-.25,.35);
  const skyDay=new THREE.Color('#78b5df'),skyNight=new THREE.Color('#071124');
  scene.background=skyNight.clone().lerp(skyDay,daylight);
  scene.fog.color.copy(scene.background);
  hemi.intensity=.25+daylight*1.55;
  sun.intensity=.15+daylight*1.85;
  sun.position.set(Math.cos(angle)*60,sunHeight*60,Math.sin(angle)*25);
  sunBall.position.copy(sun.position);
  sunBall.visible=sunHeight>-.15;
  document.getElementById('coords').textContent=`X ${Math.floor(camera.position.x)}  Y ${Math.floor(camera.position.y)}  Z ${Math.floor(camera.position.z)}`;
  document.getElementById('daytime').textContent=sunHeight>0?'Day':'Night';
  renderer.render(scene,camera);
}
showPage('home');
refreshWorldList();
requestAnimationFrame(animate);
