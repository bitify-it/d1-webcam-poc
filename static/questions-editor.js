// Editor delle domande (blocco B): cambiare cosa chiede d1 senza toccare il codice.
//
// Le domande sono un JSON  nome -> domanda, nello schema di d1 (vedi app/questions.py).
// "Applica" le manda al server, che le valida con d1 e le usa dal frame successivo.
// "Ripristina" torna a quelle di default. Valgono fino al riavvio del server.
// Usa $ e loadQuestions() di app.js.

const editor = $("questions-json");
const setEditorStatus = (text) => ($("questions-status").textContent = text);

// Mostra nell'editor le domande attive, formattate.
const showQuestions = (q) => (editor.value = JSON.stringify(q, null, 2));

async function applyQuestions() {
  let parsed;
  try {
    parsed = JSON.parse(editor.value);
  } catch (e) {
    return setEditorStatus(t("q.badjson", { msg: e.message }));
  }
  const res = await fetch("/questions", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ questions: parsed }),
  });
  const out = await res.json();
  if (!res.ok) return setEditorStatus(t("q.rejected", { msg: out.detail }));
  showQuestions(await loadQuestions());
  setEditorStatus(t("q.applied", { n: Object.keys(out).length }));
}

async function resetQuestions() {
  await fetch("/questions/reset", { method: "POST" });
  showQuestions(await loadQuestions());
  setEditorStatus(t("q.restored"));
}

$("questions-apply").addEventListener("click", () => applyQuestions().catch((e) => setEditorStatus(t("status.error", { msg: e.message }))));
$("questions-reset").addEventListener("click", () => resetQuestions().catch((e) => setEditorStatus(t("status.error", { msg: e.message }))));

fetch("/questions").then((r) => r.json()).then(showQuestions);
