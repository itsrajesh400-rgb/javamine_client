import { Engine } from "noa-engine";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { io } from "socket.io-client";

// 1. Live Render Server se connect karein
const socket = io("https://server-java-r64h.onrender.com");

// 2. noa-engine setup
const noa = new Engine({
  debug: false,
  showFPS: true,
  chunkSize: 24,
  chunkAddDistance: 2.5,
  chunkRemoveDistance: 3.5,
  playerAutoStep: true,
  worldName: "waiting"
});

// Blocks register karein (1 = Grass, 2 = Dirt, 3 = Stone, 4 = Sand, 5 = Water)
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

// 3. Infinite Islands + Ocean Terrain Generator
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

// Thoda ruk kar worldName switch karein taaki engine listener ko pakka pakad le
setTimeout(() => {
  noa.worldName = "island";
  noa.entities.setPosition(noa.playerEntity, [0, 15, 0]);
}, 200);

// 4. Multiplayer Players (2-Voxel Pillar) aur Blocks Sync
const otherPlayers = {};

function addOtherPlayer(id, pData) {
  if (otherPlayers[id] || id === socket.id) return;
  const scene = noa.rendering.getScene();
  const mesh = CreateBox("player-" + id, { width: 0.8, height: 2, depth: 0.8 }, scene);
  const mat = new StandardMaterial("mat-" + id, scene);
  mat.diffuseColor = new Color3(0.9, 0.2, 0.2);
  mesh.material = mat;
  mesh.position.set(pData.x, pData.y + 1, pData.z);
  noa.rendering.addMeshToScene(mesh, false);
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

// 5. Voice Chat (Clear Audio Chunks)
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
chatBox.style.cssText = `
  position: fixed;
  bottom: 70px;
  left: 20px;
  width: 320px;
  z-index: 2000;
  font-family: sans-serif;
  pointer-events: none;
`;

const chatMessages = document.createElement("div");
chatMessages.style.cssText = `
  max-height: 180px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 8px;
  padding: 6px;
  background: rgba(0, 0, 0, 0.35);
  border-radius: 6px;
  color: white;
  font-size: 14px;
  text-shadow: 1px 1px 2px black;
`;

const chatInput = document.createElement("input");
chatInput.type = "text";
chatInput.placeholder = "Type message and press Enter...";
chatInput.style.cssText = `
  width: 100%;
  padding: 8px 10px;
  border: none;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.75);
  color: white;
  font-size: 14px;
  outline: none;
  display: none;
  pointer-events: auto;
`;

chatBox.appendChild(chatMessages);
chatBox.appendChild(chatInput);
document.body.appendChild(chatBox);

let isChatOpen = false;

function appendChatMessage(senderId, text) {
  const msgEl = document.createElement("div");
  const shortName = senderId === socket.id ? "You" : `Player-${senderId.slice(0, 4)}`;
  msgEl.innerHTML = `<strong style="color: #4ade80;">${shortName}:</strong> ${text}`;
  chatMessages.appendChild(msgEl);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function openChat() {
  isChatOpen = true;
  chatInput.style.display = "block";
  chatInput.focus();
  noa.inputs.disabled = true; // Typing ke waqt W,A,S,D movement rokein
  if (document.pointerLockElement) {
    document.exitPointerLock(); // Mouse unlock karein
  }
}

function closeChat() {
  isChatOpen = false;
  chatInput.value = "";
  chatInput.style.display = "none";
  noa.inputs.disabled = false; // Movement wapas chalu karein
}

window.addEventListener("keydown", (e) => {
  if (!isChatOpen && (e.key === "t" || e.key === "T")) {
    e.preventDefault();
    openChat();
  } else if (isChatOpen && e.key === "Escape") {
    closeChat();
  }
});

chatInput.addEventListener("keydown", (e) => {
  e.stopPropagation(); // Game keys ko trigger hone se rokein
  if (e.key === "Enter") {
    const text = chatInput.value.trim();
    if (text) {
      socket.emit("chatMessage", text);
      appendChatMessage(socket.id, text); // Apni screen par turant dikhayein
    }
    closeChat();
  }
});

socket.on("receiveChat", (data) => {
  if (data.id !== socket.id) {
    appendChatMessage(data.id, data.text);
  }
});
