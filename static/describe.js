// «Descrivi la scena» (blocco B): una frase libera da un modello generativo.
//
// Serve a vedere dal vivo la differenza con d1: d1 decide in ~120 ms senza
// generare token; LFM3-VL scrive una frase token per token e ci mette di più.
// Usa $ e captureFrame() di app.js.

async function describeScene() {
  const button = $("describe");
  const text = $("describe-text");
  button.disabled = true;
  text.textContent = "LFM3-VL sta scrivendo… (al primo uso carica il modello, qualche secondo)";
  try {
    const frame = await captureFrame();
    const res = await fetch("/describe", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: frame });
    const out = await res.json();
    text.textContent = res.ok
      ? `«${out.text}» · ${out.ms} ms · ${out.output_tokens ?? "?"} token generati`
      : `errore: ${out.detail}`;
  } catch (e) {
    text.textContent = `errore: ${e.message}`;
  }
  button.disabled = !running;
}

// Il pulsante è attivo solo a camera accesa (lo gestisce toggleButtons() in app.js).
$("describe").addEventListener("click", describeScene);
