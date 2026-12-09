"""Le domande tipizzate che d1 riceve a ogni frame.

d1 non genera testo: legge in un solo forward pass la risposta a ogni domanda.
Ogni voce è  nome -> domanda, e il "type" decide il formato della risposta:

- "choice": una sola opzione tra i `criteria`. Restituisce `choice`, `confidence`
  e `probabilities` (somma 1).
- "box": un riquadro. Restituisce `box` {left, top, right, bottom} in frazioni
  0-1 dell'immagine, `found` (probabilità che l'oggetto ci sia) e `confidence`.

Convenzione: la domanda box "X_box" è il riquadro della domanda "X" (il frontend
la usa per l'etichetta). Le descrizioni dei criteri restano brevi, perché ogni
parola in più costa token di input e quindi latenza.
"""

QUESTIONS: dict[str, dict] = {
    "hand": {
        "type": "choice",
        "instructions": "What gesture is the person making with their hand?",
        "criteria": {
            "thumbs_up": "A fist with the thumb pointing up",
            "thumbs_down": "A fist with the thumb pointing down",
            "ok": "Thumb and index finger touching in a circle",
            "peace": "Index and middle fingers raised in a V",
            "open_palm": "An open hand with all fingers spread",
            "heart": "Hands or fingers forming a heart shape",
            "middle_finger": "Only the middle finger raised, the other fingers folded",
            "fist": "A closed fist with no finger extended",
            "none": "No hand gesture, or no hand visible",
        },
    },
    "face": {
        "type": "choice",
        "instructions": "What is the person's facial expression?",
        "criteria": {
            "smile": "Smiling or laughing",
            "sad": "Sad or frowning",
            "surprised": "Surprised, mouth or eyes wide open",
            "thinking": "Thinking or pondering",
            "neutral": "A neutral, relaxed face",
            "none": "No face visible",
        },
    },
    "hand_box": {"type": "box", "instructions": "Where is the hand making the gesture?"},
    "face_box": {"type": "box", "instructions": "Where is the person's face?"},
}
