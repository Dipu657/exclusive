(() => {
  "use strict";
  const panel = document.getElementById("access-choice");
  if (!panel) return;
  const voiceButton = document.getElementById("blind-mode");
  const normalButton = document.getElementById("sighted-mode");
  const englishQuestion = "Welcome to Exclusive. Press Enter for blind-friendly voice shopping, or press 2 for the normal visual website.";
  const banglaQuestion = "ভয়েস শপিংয়ের জন্য Enter চাপুন, সাধারণ ওয়েবসাইটের জন্য 2 চাপুন।";
  function speakQuestion() {
    const live = document.getElementById("access-question");
    live.textContent = englishQuestion + " " + banglaQuestion;
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const en = new SpeechSynthesisUtterance(englishQuestion);
    en.lang = "en-US"; en.rate = 0.96;
    const bn = new SpeechSynthesisUtterance(banglaQuestion);
    bn.lang = "bn-BD"; bn.rate = 0.94;
    window.speechSynthesis.speak(en);
    window.speechSynthesis.speak(bn);
  }
  function choose(mode) {
    try { localStorage.setItem("exclusive_access_mode", mode); } catch (_) {}
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    if (mode === "voice") {
      window.location.href = "/voice-order?start=1";
      return;
    }
    panel.hidden = true;
    document.getElementById("main")?.focus();
  }
  voiceButton.addEventListener("click", () => choose("voice"));
  normalButton.addEventListener("click", () => choose("visual"));
  document.getElementById("repeat-choice").addEventListener("click", speakQuestion);
  document.addEventListener("keydown", e => {
    if (panel.hidden || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Enter" || e.key.toLowerCase() === "v" || e.key === "1") {
      e.preventDefault(); choose("voice");
    } else if (e.key === "2" || e.key.toLowerCase() === "n") {
      e.preventDefault(); choose("visual");
    } else if (e.key.toLowerCase() === "r") {
      e.preventDefault(); speakQuestion();
    }
  });
  window.addEventListener("load", () => {
    setTimeout(speakQuestion, 250);
    voiceButton.focus();
  });
})();
