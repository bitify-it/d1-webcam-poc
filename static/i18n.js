// Bilinguismo EN/IT della pagina, senza framework né build step.
//
// Lingua: la scelta dell'utente (localStorage "ui-lang"), altrimenti il browser
// (navigator.language che inizia per "it" → italiano), altrimenti inglese.
// Le stringhe STATICHE di index.html sono marcate con data-i18n / data-i18n-html /
// data-i18n-label / data-i18n-title e applicate all'avvio. Le stringhe DINAMICHE
// (degli altri script) passano da t("chiave", {variabili}).
//
// Va caricato PRIMA di app.js: gli altri script usano t().

const LANG = localStorage.getItem("ui-lang")
  || ((navigator.language || "en").toLowerCase().startsWith("it") ? "it" : "en");

const I18N = {
  it: {
    "eyebrow": "webcam → decisions · zero token generati · locale",
    "h1": "d1: un modello che decide, senza scrivere una parola.",
    "lead": `<b>d1-2B</b> di Liquid AI guarda ogni frame della webcam e risponde a domande tipizzate
      (che gesto? che espressione? dove sono mano e viso?) con le loro probabilità,
      <b>in un solo forward pass</b> con <b>mlx-vlm</b>. Non genera token e nulla lascia il Mac.`,
    "stage.placeholder": "Premi «Avvia camera»",
    "metrics.power": "potenza Mac (W) · ultimi 60 s",
    "kpi.ms": "ms per decisione", "kpi.tokens": "token in input",
    "kpi.out": "token generati", "kpi.rate": "decisioni/s",
    "btn.start": "Avvia camera", "btn.stop": "Ferma",
    "cam.label": "Fotocamera", "cam.title": "Fotocamera da usare (la scelta viene ricordata)",
    "cam.system": "Fotocamera di sistema", "cam.n": "Fotocamera {n}",
    "cam.hint": "«Avvia camera» per vedere i nomi",
    "status.connecting": "connessione al server…", "status.idle": "fermo",
    "status.error": "errore: {msg}", "status.camera": "camera: {msg}",
    "status.live": "live · round trip {ms} ms", "status.ready": "pronto · {model}",
    "status.loading": "modello in caricamento…", "status.offline": "server non raggiungibile",
    "btn.describe": "Descrivi la scena (LFM3-VL)",
    "describe.writing": "LFM3-VL sta scrivendo… (al primo uso carica il modello, qualche secondo)",
    "describe.result": "«{text}» · {ms} ms · {tok} token generati",
    "sampler.photos": "foto", "sampler.hand": "Gesto atteso", "sampler.face": "Espressione attesa",
    "btn.save": "Salva frame", "btn.save3": "Salva tra 3 s",
    "sampler.help": "avvia la camera, scegli le etichette giuste e salva",
    "sample.saved": "salvata {file}", "sample.countdown": "scatto tra {s}…",
    "q.summary": "Domande al modello (modificabili)",
    "btn.apply": "Applica", "btn.reset": "Ripristina default",
    "q.help": "tipi supportati nella pagina: choice, noul, score, box (X_box = riquadro della domanda X)",
    "q.badjson": "JSON non valido: {msg}", "q.rejected": "rifiutate: {msg}",
    "q.applied": "applicate: {n} domande", "q.restored": "ripristinate le domande di default",
    "metrics.mactop": " · mactop non installato (brew install mactop)",
    "metrics.now": "ora",
    "lang.title": "Lingua dell'interfaccia",
  },
  en: {
    "eyebrow": "webcam → decisions · zero tokens generated · local",
    "h1": "d1: a model that decides, without writing a word.",
    "lead": `<b>d1-2B</b> by Liquid AI watches every webcam frame and answers typed questions
      (which gesture? which expression? where are the hand and face?) with their probabilities,
      <b>in a single forward pass</b> with <b>mlx-vlm</b>. It generates no tokens, and nothing leaves the Mac.`,
    "stage.placeholder": "Press «Start camera»",
    "metrics.power": "Mac power (W) · last 60 s",
    "kpi.ms": "ms per decision", "kpi.tokens": "input tokens",
    "kpi.out": "tokens generated", "kpi.rate": "decisions/s",
    "btn.start": "Start camera", "btn.stop": "Stop",
    "cam.label": "Camera", "cam.title": "Camera to use (your choice is remembered)",
    "cam.system": "System camera", "cam.n": "Camera {n}",
    "cam.hint": "Press «Start camera» to see the names",
    "status.connecting": "connecting to the server…", "status.idle": "idle",
    "status.error": "error: {msg}", "status.camera": "camera: {msg}",
    "status.live": "live · round trip {ms} ms", "status.ready": "ready · {model}",
    "status.loading": "loading the model…", "status.offline": "server unreachable",
    "btn.describe": "Describe the scene (LFM3-VL)",
    "describe.writing": "LFM3-VL is writing… (first use loads the model, a few seconds)",
    "describe.result": "“{text}” · {ms} ms · {tok} tokens generated",
    "sampler.photos": "photos", "sampler.hand": "Expected gesture", "sampler.face": "Expected expression",
    "btn.save": "Save frame", "btn.save3": "Save in 3 s",
    "sampler.help": "start the camera, pick the right labels and save",
    "sample.saved": "saved {file}", "sample.countdown": "shooting in {s}…",
    "q.summary": "Model questions (editable)",
    "btn.apply": "Apply", "btn.reset": "Restore defaults",
    "q.help": "supported types here: choice, noul, score, box (X_box = box of question X)",
    "q.badjson": "invalid JSON: {msg}", "q.rejected": "rejected: {msg}",
    "q.applied": "applied: {n} questions", "q.restored": "default questions restored",
    "metrics.mactop": " · mactop not installed (brew install mactop)",
    "metrics.now": "now",
    "lang.title": "Interface language",
  },
};

// t("chiave", {n: 3}) → stringa nella lingua attiva, con {n} sostituito.
function t(key, vars = {}) {
  let s = I18N[LANG][key] ?? I18N.en[key] ?? key;
  for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
  return s;
}

// Applica le stringhe statiche marcate in index.html.
function applyI18n() {
  document.documentElement.lang = LANG;
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll("[data-i18n-html]")) el.innerHTML = t(el.dataset.i18nHtml);
  for (const el of document.querySelectorAll("[data-i18n-label]")) el.setAttribute("aria-label", t(el.dataset.i18nLabel));
  for (const el of document.querySelectorAll("[data-i18n-title]")) el.setAttribute("title", t(el.dataset.i18nTitle));
}
applyI18n();

// Selettore EN/IT: salva la scelta e ricarica. Il reload ferma la camera se era
// attiva: scelta rara, il costo è accettabile e il codice resta semplice.
document.querySelectorAll("#lang-switch button").forEach((b) => {
  b.classList.toggle("active", b.dataset.lang === LANG);
  b.addEventListener("click", () => {
    localStorage.setItem("ui-lang", b.dataset.lang);
    location.reload();
  });
});
