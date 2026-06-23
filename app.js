/* ─── DOM References ──────────────────────────────────────────────────────── */
const video       = document.getElementById('video');
const canvas      = document.getElementById('canvas');
const ctx         = canvas.getContext('2d');
const counterEl   = document.getElementById('counter');
const handsInfoEl = document.getElementById('hands-info');
const permScreen  = document.getElementById('permission-screen');
const loadScreen  = document.getElementById('loading-screen');
const startBtn    = document.getElementById('start-btn');

/* ─── Hand Skeleton Connections (MediaPipe 21-Landmark-Schema) ────────────── */
const HAND_CONNECTIONS = [
  [0, 1],  [1, 2],  [2, 3],  [3, 4],   // Daumen
  [0, 5],  [5, 6],  [6, 7],  [7, 8],   // Zeigefinger
  [0, 9],  [9, 10], [10, 11],[11, 12],  // Mittelfinger
  [0, 13], [13, 14],[14, 15],[15, 16],  // Ringfinger
  [0, 17], [17, 18],[18, 19],[19, 20],  // Kleiner Finger
  [5, 9],  [9, 13], [13, 17]            // Handfläche (quer)
];

// Fingerspitzen-Indices (Daumen=4, Zeige=8, Mittel=12, Ring=16, Klein=20)
const FINGER_TIPS    = [4, 8, 12, 16, 20];
// PIP-Gelenke (ein Gelenk unterhalb der Spitze, für Aufrecht-Vergleich)
const FINGER_KNUCKLE = [2, 6, 10, 14, 18];

/* ─── Finger zählen ───────────────────────────────────────────────────────── */
/**
 * Zählt wie viele Finger ausgestreckt (oben) sind.
 * @param {Array<{x:number, y:number, z:number}>} landmarks  – normalisierte Koordinaten
 * @returns {number} Anzahl ausgestreckter Finger (0–5)
 */
function countFingers(landmarks) {
  let count = 0;
  const dist  = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  // Daumen: Vergleich relativ zur Handfläche (Basis des kleinen Fingers, Lm 17)
  // statt zum Handgelenk – dadurch unabhängig von Rotation/Kippung der Hand.
  // Zusätzlich wird ein Mindestabstand (Toleranz) gefordert, damit kleine
  // Messfehler bei eingeklapptem Daumen nicht als "ausgestreckt" gewertet werden.
  const palmBase  = landmarks[17];
  const thumbTip  = landmarks[4];
  const thumbMcp  = landmarks[2];
  const handScale = dist(landmarks[0], landmarks[9]); // Handgelenk → Mittelfinger-MCP als Größenreferenz

  if (dist(thumbTip, palmBase) > dist(thumbMcp, palmBase) + 0.05 * handScale) count++;

  // Übrige 4 Finger: Spitze muss höher (kleineres y) als das PIP-Gelenk liegen
  for (let i = 1; i < 5; i++) {
    if (landmarks[FINGER_TIPS[i]].y < landmarks[FINGER_KNUCKLE[i]].y) count++;
  }

  return count;
}

/* ─── Landmarks zeichnen ──────────────────────────────────────────────────── */
/**
 * Zeichnet Skelett-Linien und Gelenk-Punkte auf den Canvas.
 * @param {Array<{x:number, y:number}>} landmarks
 * @param {number} w  Canvas-Breite in Pixel
 * @param {number} h  Canvas-Höhe in Pixel
 */
function drawLandmarks(landmarks, w, h) {
  // Verbindungslinien
  ctx.lineWidth   = 2.5;
  ctx.strokeStyle = 'rgba(0, 229, 255, 0.7)';
  ctx.lineJoin    = 'round';

  for (const [a, b] of HAND_CONNECTIONS) {
    ctx.beginPath();
    ctx.moveTo(landmarks[a].x * w, landmarks[a].y * h);
    ctx.lineTo(landmarks[b].x * w, landmarks[b].y * h);
    ctx.stroke();
  }

  // Gelenk-Punkte
  landmarks.forEach((lm, i) => {
    const x     = lm.x * w;
    const y     = lm.y * h;
    const isTip = FINGER_TIPS.includes(i);

    // Punkt
    ctx.beginPath();
    ctx.arc(x, y, isTip ? 7 : 4, 0, Math.PI * 2);
    ctx.fillStyle = isTip ? '#ff4081' : '#7c3aff';
    ctx.fill();

    // Glow-Halo nur für Fingerspitzen
    if (isTip) {
      const glow = ctx.createRadialGradient(x, y, 2, x, y, 14);
      glow.addColorStop(0, 'rgba(255, 64, 129, 0.45)');
      glow.addColorStop(1, 'rgba(255, 64, 129, 0)');
      ctx.beginPath();
      ctx.arc(x, y, 14, 0, Math.PI * 2);
      ctx.fillStyle = glow;
      ctx.fill();
    }
  });
}

/* ─── Counter-Anzeige aktualisieren ──────────────────────────────────────── */
function setCounter(val) {
  const s = String(val);
  if (counterEl.textContent === s) return;
  counterEl.textContent = s;
  // Bump-Animation neu triggern
  counterEl.classList.remove('bump');
  void counterEl.offsetWidth; // forced reflow
  counterEl.classList.add('bump');
}

/* ─── MediaPipe Ergebnis-Callback ─────────────────────────────────────────── */
function onResults(results) {
  const w = canvas.width;
  const h = canvas.height;

  // Kamerabild gespiegelt zeichnen (Selfie-Modus)
  ctx.save();
  ctx.scale(-1, 1);
  ctx.drawImage(results.image, -w, 0, w, h);
  ctx.restore();

  const hands = results.multiHandLandmarks;

  if (!hands || hands.length === 0) {
    handsInfoEl.textContent = '0 Hände erkannt';
    setCounter('–');
    return;
  }

  let totalFingers = 0;

  for (const landmarks of hands) {
    // Landmarks horizontal spiegeln (passend zum gespiegelten Bild)
    const mirrored = landmarks.map(lm => ({ x: 1 - lm.x, y: lm.y, z: lm.z }));
    drawLandmarks(mirrored, w, h);
    totalFingers += countFingers(mirrored);
  }

  handsInfoEl.textContent = `${hands.length} Hand${hands.length > 1 ? 'y' : ''} erkannt`;
  setCounter(totalFingers);
}

/* ─── Canvas-Größe an Fenster anpassen ────────────────────────────────────── */
function resizeCanvas() {
  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight;
}

/* ─── Start ───────────────────────────────────────────────────────────────── */
startBtn.addEventListener('click', async () => {
  permScreen.style.display = 'none';
  loadScreen.classList.remove('hidden');

  // Kamera öffnen – Frontkamera bevorzugen (iPhone: TrueDepth)
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false
  });

  video.srcObject = stream;
  await video.play();

  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);

  // MediaPipe Hands initialisieren
  const hands = new Hands({
    locateFile: file => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
  });

  hands.setOptions({
    maxNumHands:            2,
    modelComplexity:        1,
    minDetectionConfidence: 0.75,
    minTrackingConfidence:  0.6
  });

  hands.onResults(onResults);

  // MediaPipe Camera-Utility startet den Frame-Loop
  const camera = new Camera(video, {
    onFrame: async () => { await hands.send({ image: video }); },
    width:  1280,
    height: 720
  });

  await camera.start();
  loadScreen.classList.add('hidden');
});