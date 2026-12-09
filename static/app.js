// Frontend della PoC: webcam -> /run -> barre, riquadri e KPI.
//
// Il ciclo è volutamente semplice: si cattura un frame, lo si invia, si
// aspetta la risposta e solo allora si cattura il successivo. Così c'è un solo
// request in volo, nessuna coda e si analizza sempre il frame più recente.
//
// Il disegno è GENERICO: la pagina si costruisce a partire dalle domande attive
// (GET /questions), così funziona anche quando le domande si cambiano dalla pagina.
// Le stringhe per l'utente passano da t() (i18n.js, caricato prima di questo file).
// Altri file: sampler.js (test set), questions-editor.js (editor), metrics.js (grafici).

// ---------- Configurazione ----------

// Etichette ed emoji per le opzioni conosciute. Le opzioni senza etichetta
// mostrano la chiave così com'è (es. "thumbs_up" -> "thumbs up").
const LABELS = {
  hand: {
    thumbs_up: "👍 Thumbs up", thumbs_down: "👎 Thumbs down", ok: "👌 OK",
    peace: "✌️ Peace / Victory", open_palm: "🖐️ Open palm", heart: "🫶 Heart hands",
    middle_finger: "🖕 Middle finger", fist: "👊 Fist", none: "· No gesture",
  },
  face: {
    smile: "😊 Smile", sad: "😢 Sad", surprised: "😮 Surprised",
    thinking: "🤔 Thinking", neutral: "😐 Neutral", none: "· No face",
  },
};

// Un colore per domanda, nell'ordine in cui compaiono (variabili CSS in style.css).
const PALETTE = ["--hand", "--face", "--c3", "--c4", "--c5", "--c6"];

const FRAME_WIDTH = 640;     // larghezza del frame inviato al modello
const JPEG_QUALITY = 0.85;
const MIN_BOX_FOUND = 0.7;   // mostra un riquadro solo se d1 è abbastanza sicuro che ci sia

// Smussatura (media mobile esponenziale) tra un frame e l'altro, per evitare che
// barre, etichette e riquadri "sfarfallino". 1 = nessuna smussatura (solo l'ultimo
// frame); valori più bassi = più stabile ma più lento a reagire.
const SMOOTHING = 0.5;

// ---------- Stato ----------

const $ = (id) => document.getElementById(id);
const video = $("video");
const overlay = $("overlay");
const canvas = document.createElement("canvas"); // canvas fuori pagina per catturare i frame

let running = false;
let questions = {}; // domande attive, da GET /questions
let colors = {};    // nome domanda -> variabile CSS del colore
let doneTimes = []; // istanti delle ultime risposte, per calcolare le decisioni/s
let smoothed = {};  // ultime risposte smussate, per nome di domanda

// ---------- Domande e layout ----------

// Scarica le domande attive e ricostruisce card e barre. Chiamata all'avvio
// e ogni volta che l'editor cambia le domande.
async function loadQuestions() {
  questions = await (await fetch("/questions")).json();
  smoothed = {}; // risposte vecchie non confrontabili con le nuove domande
  colors = {};
  Object.keys(questions)
    .filter((name) => questions[name].type !== "box")
    .forEach((name, i) => (colors[name] = PALETTE[i % PALETTE.length]));
  buildLayout();
  return questions;
}

// Una card di riepilogo e un gruppo di barre per ogni domanda choice/noul.
function buildLayout() {
  const names = Object.keys(colors);
  $("summary").innerHTML = names.map((name) =>
    `<div class="card" style="--c: var(${colors[name]})">
       <span class="label">${name}</span><span id="top-${name}" class="top">–</span>
     </div>`).join("");
  $("bars").innerHTML = names.map((name) =>
    `<div id="bars-${name}" class="bars" style="--c: var(${colors[name]})"></div>`).join("");
}

// Le opzioni di una domanda, nell'ordine in cui sono definite.
function optionsOf(name) {
  const q = questions[name];
  if (q.type === "noul") return ["yes"];
  if (q.type === "score") return q.criteria.map((_, i) => String(i));
  return Object.keys(q.criteria);
}

const labelOf = (name, key) => {
  if (LABELS[name]?.[key]) return LABELS[name][key];
  if (questions[name]?.type === "score") return questions[name].criteria[Number(key)];
  return key.replaceAll("_", " ");
};

// ---------- Webcam ----------

// Senza deviceId il browser prende il default del sistema: su macOS, con
// Continuity Camera, potrebbe essere l'iPhone vicino (si accende da solo e
// aggiunge latenza al flussovideo). Il selettore in pagina fissa la periferica
// scelta, che viene ricordata tra le visite (localStorage).
const CAMERA_KEY = "camera-device";

// deviceId preferito: la scelta in pagina, altrimenti quella ricordata.
// Vuoto = lascia decidere al sistema (comportamento storico).
const cameraId = () => $("camera").value || localStorage.getItem(CAMERA_KEY);

// Riempe il selettore con le fotocamere disponibili. Nota: i browser nascondono
// etichette e deviceId finché non c'è stato il permesso, quindi prima di «Avvia
// camera» si vede solo un avviso; dopo, refreshCameras() viene richiamata e i
// nomi veri compaiono.
async function refreshCameras() {
  const all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
  const devices = all.filter((d) => d.deviceId);
  const chosen = cameraId();
  $("camera").innerHTML = `<option value="">${t("cam.system")}</option>`
    + (devices.length || !all.length ? "" : `<option disabled>${t("cam.hint")}</option>`)
    + devices.map((d, i) => `<option value="${d.deviceId}">${d.label || t("cam.n", { n: i + 1 })}</option>`).join("");
  $("camera").value = devices.some((d) => d.deviceId === chosen) ? chosen : "";
}

async function startCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({
    // deviceId "exact": se la periferica scelta non c'è più, getUserMedia dà
    // errore invece di sostituirla in silenzio con un'altra (es. l'iPhone).
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, ...(cameraId() && { deviceId: { exact: cameraId() } }) },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
  refreshCameras(); // permesso appena ottenuto: ora le etichette sono vere
  $("placeholder").hidden = true;
  running = true;
  toggleButtons();
  loop();
}

function stopCamera() {
  running = false;
  video.srcObject?.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
  overlay.innerHTML = "";
  smoothed = {}; // alla ripartenza non mescolare con i frame vecchi
  $("placeholder").hidden = false;
  toggleButtons();
  setStatus(t("status.idle"));
}

function toggleButtons() {
  $("start").disabled = running;
  $("stop").disabled = !running;
  $("save-now").disabled = !running;
  $("save-delay").disabled = !running;
  $("describe").disabled = !running;
}

// Ridimensiona il frame corrente a 640 px di larghezza e lo codifica in JPEG.
function captureFrame() {
  canvas.width = FRAME_WIDTH;
  canvas.height = Math.round((FRAME_WIDTH * video.videoHeight) / video.videoWidth);
  canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
}

// ---------- Ciclo principale ----------

async function loop() {
  while (running) {
    const frame = await captureFrame();
    const sent = performance.now();
    try {
      const res = await fetch("/run", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: frame });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const out = await res.json();
      if (!running) break; // l'utente ha premuto Ferma mentre aspettavamo
      render(out, performance.now() - sent);
    } catch (err) {
      setStatus(t("status.error", { msg: err.message }));
      await new Promise((r) => setTimeout(r, 1000)); // riprova tra 1 s
    }
  }
}

// ---------- Disegno dei risultati ----------

function render(out, roundTripMs) {
  const answers = smooth(out.answers);
  overlay.innerHTML = "";
  for (const [name, answer] of Object.entries(answers)) {
    if (!questions[name]) continue; // risposta a domande vecchie, appena cambiate
    if (answer.type === "box") drawBox(name, answer, answers[name.replace(/_box$/, "")]);
    else if (colors[name]) renderBars(name, answer);
  }

  // Decisioni/s sulle risposte dell'ultimo secondo e mezzo circa.
  const now = performance.now();
  doneTimes = doneTimes.filter((t) => now - t < 1500).concat(now);
  const rate = doneTimes.length > 1 ? ((doneTimes.length - 1) * 1000) / (now - doneTimes[0]) : 0;

  $("kpi-ms").textContent = Math.round(out.ms);
  $("kpi-tokens").textContent = out.usage.input_tokens;
  $("kpi-out").textContent = out.usage.output_tokens;
  $("kpi-rate").textContent = rate.toFixed(1);
  setStatus(t("status.live", { ms: Math.round(roundTripMs) }));
}

// Card di riepilogo + una barra per opzione. Per "noul" c'è una sola barra (P del sì).
function renderBars(name, answer) {
  const probs = answer.type === "noul" ? { yes: answer.noul } : answer.probabilities;
  const best = answer.type === "noul" ? (answer.noul >= 0.5 ? "yes" : null) : bestKey(answer);
  const top = best ? `${labelOf(name, best)} ${pct(probs[best])}` : `no ${pct(1 - answer.noul)}`;
  $(`top-${name}`).textContent = top;

  $(`bars-${name}`).innerHTML = optionsOf(name).map((key) => {
    const p = probs[key] ?? 0;
    return `<div class="bar ${key === best ? "best" : ""}">
      <span class="name">${labelOf(name, key)}</span>
      <span class="track"><span class="fill" style="width:${p * 100}%"></span></span>
      <span class="pct">${pct(p)}</span>
    </div>`;
  }).join("");
}

// Riquadro in percentuale sopra il video. Se esiste la domanda "X" collegata a
// "X_box", l'etichetta è la sua risposta e il colore è il suo.
function drawBox(name, boxAnswer, linked) {
  if (!boxAnswer?.box || boxAnswer.found < MIN_BOX_FOUND) return;
  const linkedName = name.replace(/_box$/, "");
  const best = linked ? bestKey(linked) : null;
  if (best === "none") return; // niente riquadro se "nessun gesto/viso"

  const b = boxAnswer.box;
  const el = document.createElement("div");
  el.className = "box";
  el.style.cssText = `--c: var(${colors[linkedName] ?? "--muted"});
    left:${b.left * 100}%; top:${b.top * 100}%;
    width:${(b.right - b.left) * 100}%; height:${(b.bottom - b.top) * 100}%`;
  const label = best ? `${labelOf(linkedName, best)} ${pct(linked.probabilities[best])}` : name;
  el.innerHTML = `<span class="tag">${label}</span>`;
  overlay.appendChild(el);
}

// La chiave con probabilità più alta (per choice e score).
const bestKey = (answer) => answer.probabilities &&
  Object.keys(answer.probabilities).reduce((a, b) => (answer.probabilities[b] > answer.probabilities[a] ? b : a));

// ---------- Smussatura ----------

// Media mobile esponenziale: nuovo = SMOOTHING * frame + (1 - SMOOTHING) * precedente.
const mix = (now, prev) => SMOOTHING * now + (1 - SMOOTHING) * prev;

// Restituisce le risposte smussate: probabilità (choice/score), P del sì (noul),
// `found` e coordinate (box).
function smooth(answers) {
  for (const [name, now] of Object.entries(answers)) {
    const prev = smoothed[name];
    if (!prev) { smoothed[name] = structuredClone(now); continue; }

    if (now.probabilities) {
      for (const key of Object.keys(now.probabilities)) {
        prev.probabilities[key] = mix(now.probabilities[key], prev.probabilities[key] ?? 0);
      }
    } else if (now.type === "noul") {
      prev.noul = mix(now.noul, prev.noul);
    } else if (now.type === "box") {
      prev.found = mix(now.found, prev.found);
      // Se il riquadro appare/sparisce non c'è niente da mediare: prendo quello nuovo.
      if (now.box && prev.box) {
        for (const side of ["left", "top", "right", "bottom"]) prev.box[side] = mix(now.box[side], prev.box[side]);
      } else {
        prev.box = now.box ? { ...now.box } : prev.box;
      }
    }
  }
  return smoothed;
}

// ---------- Utilità ----------

const pct = (p) => `${Math.round(p * 100)}%`;
const setStatus = (text) => ($("status").textContent = text);

// ---------- Avvio ----------

$("start").addEventListener("click", () => startCamera().catch((e) => setStatus(t("status.camera", { msg: e.message }))));
$("stop").addEventListener("click", stopCamera);

// Scelta fotocamera: la ricordo e, se la camera è attiva, riavvio lo stream.
$("camera").addEventListener("change", () => {
  localStorage.setItem(CAMERA_KEY, $("camera").value);
  if (running) { stopCamera(); startCamera().catch((e) => setStatus(t("status.camera", { msg: e.message }))); }
});
// Periferiche che si collegano/staccano (es. Continuity Camera dell'iPhone).
navigator.mediaDevices.addEventListener("devicechange", refreshCameras);

refreshCameras();
loadQuestions();
fetch("/status").then((r) => r.json())
  .then((s) => setStatus(s.ready ? t("status.ready", { model: s.model }) : t("status.loading")))
  .catch(() => setStatus(t("status.offline")));
