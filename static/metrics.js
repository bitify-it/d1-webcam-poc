// Grafici delle metriche della macchina (blocco B).
//
// Ogni secondo chiede /metrics (ultimi 60 s di campioni mactop) e disegna due
// grafici su <canvas>, senza librerie: a sinistra GPU % e Neural Engine %,
// a destra i watt di tutto il Mac.

const METRICS_POLL_MS = 1000;
const WINDOW_S = 60;

// I colori arrivano dalle variabili CSS, così restano in un solo posto.
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

async function pollMetrics() {
  try {
    const res = await fetch("/metrics");
    const data = await res.json();
    const note = document.getElementById("metrics-note");
    if (!data.available) {
      note.textContent = " · mactop non installato (brew install mactop)";
      return; // niente più richieste: senza mactop non ci sono dati
    }
    note.textContent = "";
    const now = Date.now() / 1000;
    const s = data.samples;
    drawChart("chart-busy", now, 100, "%", [
      { color: css("--gpu"), points: s.map((p) => [p.t, p.gpu]) },
      { color: css("--ane"), points: s.map((p) => [p.t, p.ane]) },
    ]);
    // Scala dei watt: almeno 50 W, poi si adatta al massimo visto.
    const maxW = Math.max(50, ...s.map((p) => p.watts)) * 1.1;
    drawChart("chart-watts", now, maxW, "W", [
      { color: css("--watt"), points: s.map((p) => [p.t, p.watts]) },
    ]);
  } catch {
    // server non raggiungibile: si riprova al prossimo giro
  }
  setTimeout(pollMetrics, METRICS_POLL_MS);
}

// Disegna le linee (series) sull'asse del tempo, da -60 s a "ora".
function drawChart(id, now, maxY, unit, series) {
  const canvas = document.getElementById(id);
  const ratio = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = w * ratio; canvas.height = h * ratio; // nitido sugli schermi Retina
  const ctx = canvas.getContext("2d");
  ctx.scale(ratio, ratio);

  const pad = { left: 36, right: 56, top: 8, bottom: 18 };
  const x = (t) => pad.left + ((t - (now - WINDOW_S)) / WINDOW_S) * (w - pad.left - pad.right);
  const y = (v) => pad.top + (1 - v / maxY) * (h - pad.top - pad.bottom);

  // Griglia: 0, metà e massimo, più le etichette del tempo.
  ctx.font = "10px ui-monospace, Menlo, monospace";
  ctx.fillStyle = css("--muted");
  ctx.strokeStyle = css("--border");
  for (const v of [0, maxY / 2, maxY]) {
    ctx.beginPath(); ctx.moveTo(pad.left, y(v)); ctx.lineTo(w - pad.right, y(v)); ctx.stroke();
    ctx.fillText(`${Math.round(v)}${unit}`, 0, y(v) + 3);
  }
  ctx.fillText("-60 s", pad.left, h - 4);
  ctx.fillText("ora", w - pad.right - 18, h - 4);

  // Linee e, a destra, l'ultimo valore di ogni serie.
  for (const { color, points } of series) {
    const visible = points.filter(([t]) => t >= now - WINDOW_S);
    if (!visible.length) continue;
    ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath();
    visible.forEach(([t, v], i) => (i ? ctx.lineTo(x(t), y(v)) : ctx.moveTo(x(t), y(v))));
    ctx.stroke();
    const [, last] = visible[visible.length - 1];
    ctx.fillStyle = color;
    ctx.fillText(`${Math.round(last)}${unit}`, w - pad.right + 6, y(last) + 3);
  }
}

pollMetrics();
