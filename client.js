import { Engine } from "noa-engine";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { io } from "socket.io-client";

// ==========================================
// 0. PLAYER NAME MODAL & SIDE HUD SETUP
// ==========================================
let myPlayerName = "Guest";

// Side HUD (Screen ke left mein Player Name dikhane ke liye)
const nameHud = document.createElement("div");
nameHud.style.cssText = `
  position: fixed;
  top: 45px;
  left: 12px;
  background: rgba(0, 0, 0, 0.65);
  color: #ffffff;
  padding: 8px 14px;
  border-radius: 6px;
  font-family: sans-serif;
  font-size: 15px;
  font-weight: bold;
  z-index: 1500;
  display: none;
  border-left: 4px solid #ef4444;
`;
document.body.appendChild(nameHud);

// Join Modal (Game shuru hote hi naam puchne ke liye)
const nameModal = document.createElement("div");
nameModal.style.cssText = `
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.85);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  z-index: 5000;
  font-family: sans-serif;
`;

nameModal.innerHTML = `
  <div style="background: #1e293b; padding: 28px; border-radius: 12px; text-align: center; box-shadow: 0 10px 25px rgba(0,0,0,0.5); width: 300px;">
    <h2 style="color: white; margin-top: 0; margin-bottom: 16px;">Enter Your Name</h2>
    <input id="player-name-input" type="text" placeholder="Apna naam likhein..." maxlength="16"
      style="width: 100%; box-sizing: border-box; padding: 10px; border-radius: 6px; border: 1px solid #475569; background: #0f172a; color: white; font-size: 16px; margin-bottom: 14px; outline: none;" />
    <button id="player-name-ok"
      style="width: 100%; padding: 10px; border: none; border-radius: 6px; background: #22c55e; color: white; font-size: 16px; font-weight: bold; cursor: pointer;">
      OK
    </button>
  </div>
`;
document.body.appendChild(nameModal);

// ==========================================
// 1. LIVE RENDER SERVER SE CONNECT KAREIN
// ==========================================
const socket = io("https://server-java-r64h.onrender.com");

// ==========================================
// 2. NOA-ENGINE SETUP
// ==========================================
const noa = new Engine({
  debug: false,
  showFPS: true,
  chunkSize: 24,
  chunkAddDistance: 2.5,
  chunkRemoveDistance: 3.5,
  playerAutoStep: true,
  worldName: "waiting"
});

// Modal khule hone par player movement aur controls rokein
noa.inputs.disabled = true;

// Blocks register karein
noa.registry.registerMaterial("grass", { color: [0.2, 0.8, 0.2] });
noa.registry.registerMaterial("dirt", { color: [0.55, 0.35, 0.2] });
noa.registry.registerMaterial("stone", { color: [0.5, 0.5, 0.5] });
noa.registry.registerMaterial("sand", { color: [0.9, 0.85, 0.55] });
noa.registry.registerMaterial("water", { color: [0.1, 0.45, 0.9, 0.7] });

noa.registry.registerBlock(1, { material: "grass" });
noa.registry.registerBlock(2, { material: "dirt" });
noa.registry.registerBlock(3, { material: "stone" });
noa.registry.registerBlock(4, { material: "sand" });
noa.registry.registerBlock(5, { material: "water", fluid: true });

// OK Button click logic
const nameInputEl = document.getElementById("player-name-input");
const nameOkBtn = document.getElementById("player-name-ok");
nameInputEl.focus();

function confirmPlayerName() {
  const entered = nameInputEl.value.trim();
  myPlayerName = entered || `Player-${Math.floor(100 + Math.random() * 900)}`;

  // Modal hatayein aur side mein naam dikhayein
  nameModal.remove();
  nameHud.textContent = `Player Name : ${myPlayerName}`;
  nameHud.style.display = "block";
  noa.inputs.disabled = false;

  // Server ko apna naam bhejein
  socket.emit("setName", myPlayerName);
}

nameOkBtn.addEventListener("click", confirmPlayerName);
nameInputEl.addEventListener("keydown", (e) => {
  e.stopPropagation();
  if (e.key === "Enter") confirmPlayerName();
});

// ==========================================
// 3. INFINITE ISLANDS + OCEAN TERRAIN GENERATOR
// ==========================================
let worldSeed = 12345;
const SEA_LEVEL = 0;

function getTerrainHeight(wx, wz, seed) {
  const spawnDist = Math.sqrt(wx * wx + wz * wz);
  const spawnBoost = Math.max(0, 8 - spawnDist * 0.3);
  const wave1 = Math.sin((wx + seed) * 0.04) * Math.cos((wz + seed) * 0.04) * 10;
  const wave2 = Math.sin((wx - seed) * 0.12) * 2 + Math.cos((wz + seed) * 0.12) * 2;
  return Math.floor(wave1 + wave2 + spawnBoost - 1);
}

noa.world.on("worldDataNeeded", (id, data, x, y, z, worldName) => {
  if (worldName !== "island") {
    noa.world.setChunkData(id, data, null, 0);
    return;
  }
  for (let i = 0; i < data.shape[0]; i++) {
    for (let j = 0; j < data.shape[1]; j++) {
      for (let k = 0; k < data.shape[2]; k++) {
        const wx = x + i;
        const wy = y + j;
        const wz = z + k;
        const height = getTerrainHeight(wx, wz, worldSeed);

        if (wy <= height) {
          if (wy === height) {
            data.set(i, j, k, height <= SEA_LEVEL + 1 ? 4 : 1);
          } else if (wy > height - 3) {
            data.set(i, j, k, 2);
          } else {
            data.set(i, j, k, 3);
          }
        } else if (wy <= SEA_LEVEL) {
          data.set(i, j, k, 5);
        } else {
          data.set(i, j, k, 0);
        }
      }
    }
  }
  noa.world.setChunkData(id, data);
});

setTimeout(() => {
  noa.worldName = "island";
  noa.entities.setPosition(noa.playerEntity, [0, 15, 0]);
}, 200);

// ==========================================
// 4. MULTIPLAYER PLAYERS + RED FLOATING NAMETAG
// ==========================================
const otherPlayers = {};

function createRedNameTag(id, playerName, parentMesh, scene) {
  const plane = CreatePlane("nametag-" + id, { width: 2.2, height: 0.55 }, scene);
  plane.parent = parentMesh;
  plane.position.y = 1.45;
  plane.billboardMode = Mesh.BILLBOARDMODE_ALL;

  const texture = new DynamicTexture("tex-" + id, { width: 512, height: 128 }, scene, true);
  texture.hasAlpha = true;

  const ctx = texture.getContext();
  ctx.clearRect(0, 0, 512, 128);
  ctx.font = "bold 54px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 6;
  ctx.strokeStyle = "black";
  ctx.strokeText(playerName, 256, 64);
  ctx.fillStyle = "#ff2a2a"; // Red Color
  ctx.fillText(playerName, 256, 64);
  texture.update();

  const mat = new StandardMaterial("tagmat-" + id, scene);
  mat.diffuseTexture = texture;
  mat.emissiveColor = new Color3(1, 1, 1);
  mat.backFaceCulling = false;
  plane.material = mat;

  return plane;
}

function addOtherPlayer(id, pData) {
  if (id === socket.id) return;

  if (otherPlayers[id]) {
    otherPlayers[id].dispose();
    delete otherPlayers[id];
  }

  const scene = noa.rendering.getScene();
  const mesh = CreateBox("player-" + id, { width: 0.8, height: 2, depth: 0.8 }, scene);
  const mat = new StandardMaterial("mat-" + id, scene);
  mat.diffuseColor = new Color3(0.9, 0.2, 0.2);
  mesh.material = mat;
  mesh.position.set(pData.x, pData.y + 1, pData.z);
  noa.rendering.addMeshToScene(mesh, false);

  const displayName = pData.name || `Player-${id.slice(0, 4)}`;
  const tagPlane = createRedNameTag(id, displayName, mesh, scene);
  noa.rendering.addMeshToScene(tagPlane, false);

  otherPlayers[id] = mesh;
}

socket.on("initGame", (data) => {
  worldSeed = data.seed;
  for (const [id, pData] of Object.entries(data.players)) {
    addOtherPlayer(id, pData);
  }
  for (const [key, blockId] of Object.entries(data.blocks)) {
    const [bx, by, bz] = key.split(",").map(Number);
    noa.setBlock(blockId, bx, by, bz);
  }
});

socket.on("playerJoined", (data) => addOtherPlayer(data.id, data));

socket.on("playerNameUpdated", (data) => {
  if (otherPlayers[data.id]) {
    const pos = otherPlayers[data.id].position;
    addOtherPlayer(data.id, {
      x: pos.x,
      y: pos.y - 1,
      z: pos.z,
      name: data.name
    });
  }
});

socket.on("otherPlayerMoved", (data) => {
  const mesh = otherPlayers[data.id];
  if (mesh) {
    mesh.position.set(data.x, data.y + 1, data.z);
    mesh.rotation.y = data.rotationY;
  }
});

socket.on("playerLeft", (id) => {
  if (otherPlayers[id]) {
    otherPlayers[id].dispose();
    delete otherPlayers[id];
  }
});

noa.on("tick", () => {
  const pos = noa.entities.getPosition(noa.playerEntity);
  const heading = noa.camera.heading || 0;
  if (pos) {
    socket.emit("playerMove", {
      x: pos[0],
      y: pos[1],
      z: pos[2],
      rotationY: heading
    });
  }
});

noa.inputs.down.on("fire", () => {
  if (noa.targetedBlock) {
    const [x, y, z] = noa.targetedBlock.position;
    noa.setBlock(0, x, y, z);
    socket.emit("blockUpdate", { x, y, z, blockId: 0 });
  }
});

noa.inputs.down.on("alt-fire", () => {
  if (noa.targetedBlock) {
    const [x, y, z] = noa.targetedBlock.adjacent;
    noa.setBlock(3, x, y, z);
    socket.emit("blockUpdate", { x, y, z, blockId: 3 });
  }
});

socket.on("worldBlockUpdated", (data) => {
  noa.setBlock(data.blockId, data.x, data.y, data.z);
});

// ==========================================
// 5. VOICE CHAT
// ==========================================
const micBtn = document.getElementById("mic-btn");
let isMicOn = false;

if (micBtn) {
  micBtn.addEventListener("click", async () => {
    if (isMicOn) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      isMicOn = true;
      micBtn.textContent = "🟢 Mic On";
      micBtn.style.background = "#ef4444";

      setInterval(() => {
        const recorder = new MediaRecorder(stream);
const chunks = [];
recorder.ondataavailable = (e) => {
if (e.data.size > 0) chunks.push(e.data);
};
recorder.onstop = () => {
const fullBlob = new Blob(chunks, { type: "audio/webm" });
socket.emit("voiceData", fullBlob);
};
recorder.start();
setTimeout(() => recorder.stop(), 550);
}, 600);
} catch (err) {
alert("Mic permission denied!");
}
});
}
socket.on("receiveVoice", (audioBlob) => {
const blob = new Blob([audioBlob], { type: "audio/webm" });
const audio = new Audio(URL.createObjectURL(blob));
audio.play().catch(() => {});
});
// ==========================================
// 6. MULTIPLAYER LOBBY CHAT SYSTEM (Press 'T')
// ==========================================
const chatBox = document.createElement("div");
chatBox.style.cssText = position: fixed; bottom: 70px; left: 20px; width: 320px; z-index: 2000; font-family: sans-serif; pointer-events: none;;
const chatMessages = document.createElement("div");
chatMessages.style.cssText = max-height: 180px; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; margin-bottom: 8px; padding: 6px; background: rgba(0, 0, 0, 0.35); border-radius: 6px; color: white; font-size: 14px; text-shadow: 1px 1px 2px black;;
const chatInput = document.createElement("input");
chatInput.type = "text";
chatInput.placeholder = "Type message and press Enter...";
chatInput.style.cssText = width: 100%; padding: 8px 10px; border: none; border-radius: 6px; background: rgba(0, 0, 0, 0.75); color: white; font-size: 14px; outline: none; display: none; pointer-events: auto;;
chatBox.appendChild(chatMessages);
chatBox.appendChild(chatInput);
document.body.appendChild(chatBox);
let isChatOpen = false;
function appendChatMessage(senderName, text) {
const msgEl = document.createElement("div");
msgEl.innerHTML = <strong style="color: #4ade80;">${senderName}:</strong> ${text};
chatMessages.appendChild(msgEl);
chatMessages.scrollTop = chatMessages.scrollHeight;
}
function openChat() {
if (document.body.contains(nameModal)) return;
isChatOpen = true;
chatInput.style.display = "block";
chatInput.focus();
noa.inputs.disabled = true;
if (document.pointerLockElement) {
document.exitPointerLock();
}
}
function closeChat() {
isChatOpen = false;
chatInput.value = "";
chatInput.style.display = "none";
noa.inputs.disabled = false;
}
window.addEventListener("keydown", (e) => {
if (document.body.contains(nameModal)) return;
if (!isChatOpen && (e.key === "t" || e.key === "T")) {
e.preventDefault();
openChat();
} else if (isChatOpen && e.key === "Escape") {
closeChat();
}
});
chatInput.addEventListener("keydown", (e) => {
e.stopPropagation();
if (e.key === "Enter") {
const text = chatInput.value.trim();
if (text) {
socket.emit("chatMessage", { name: myPlayerName, text });
appendChatMessage(myPlayerName, text);
}
closeChat();
}
});
socket.on("receiveChat", (data) => {
if (data.id !== socket.id) {
appendChatMessage(data.name || Player-${data.id.slice(0, 4)}, data.text);
}
});
