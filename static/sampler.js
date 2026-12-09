// Raccolta del test set (blocco A).
//
// Salva il frame corrente (stesso JPEG 640 px che vede il modello) in samples/,
// con il gesto e l'espressione scelti nei menu: sono le risposte GIUSTE, non
// quelle del modello. scripts/evaluate.py poi confronta le due cose.
// Usa captureFrame(), $ e LABELS di app.js.

// Riempie un menu a tendina con le opzioni di LABELS.
function fillSelect(id, options) {
  $(id).innerHTML = Object.entries(options)
    .map(([key, label]) => `<option value="${key}">${label}</option>`).join("");
}

async function saveSample() {
  const hand = $("sample-hand").value;
  const face = $("sample-face").value;
  const frame = await captureFrame();
  const res = await fetch(`/samples?hand=${hand}&face=${face}`, {
    method: "POST", headers: { "Content-Type": "image/jpeg" }, body: frame,
  });
  const out = await res.json();
  if (!res.ok) return setSampleStatus(t("status.error", { msg: out.detail }));
  $("sample-count").textContent = out.count;
  setSampleStatus(t("sample.saved", { file: out.file }));
}

// Conto alla rovescia: lascia il tempo di fare il gesto con entrambe le mani.
async function saveSampleDelayed() {
  for (let s = 3; s > 0; s--) {
    setSampleStatus(t("sample.countdown", { s }));
    await new Promise((r) => setTimeout(r, 1000));
  }
  await saveSample();
}

const setSampleStatus = (text) => ($("sample-status").textContent = text);

$("save-now").addEventListener("click", () => saveSample().catch((e) => setSampleStatus(t("status.error", { msg: e.message }))));
$("save-delay").addEventListener("click", () => saveSampleDelayed().catch((e) => setSampleStatus(t("status.error", { msg: e.message }))));

// Il test set usa sempre le domande di default (hand/face), anche se l'editor le cambia.
fillSelect("sample-hand", LABELS.hand);
fillSelect("sample-face", LABELS.face);
fetch("/samples").then((r) => r.json()).then((s) => ($("sample-count").textContent = s.count));
