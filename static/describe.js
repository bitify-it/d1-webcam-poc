// «Descrivi la scena» (blocco B): una frase libera da un modello generativo.
//
// Serve a vedere dal vivo la differenza con d1: d1 decide in ~120 ms senza
// generare token; LFM3-VL scrive una frase token per token e ci mette di più.
// Usa $ e captureFrame() di app.js.

async function describeScene() {
  const button = $("describe");
  const text = $("describe-text");
  button.disabled = true;
  text.textContent = t("describe.writing");
  try {
    const frame = await captureFrame();
    const res = await fetch("/describe", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: frame });
    const out = await res.json();
    text.textContent = res.ok
      ? t("describe.result", { text: out.text, ms: out.ms, tok: out.output_tokens ?? "?" })
      : t("status.error", { msg: out.detail });
  } catch (e) {
    text.textContent = t("status.error", { msg: e.message });
  }
  button.disabled = !running;
}

// Il pulsante è attivo solo a camera accesa (lo gestisce toggleButtons() in app.js).
$("describe").addEventListener("click", describeScene);
