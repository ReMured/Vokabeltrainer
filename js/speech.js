export function isSpeechSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function speakEnglish(text, accent = 'en-US') {
  if (!isSpeechSupported() || !text || !text.trim()) return false;

  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.trim());
    utter.lang = accent;
    utter.rate = 0.94;

    const voices = window.speechSynthesis.getVoices();
    const exact = voices.find((v) => v.lang && v.lang.toLowerCase() === accent.toLowerCase());
    const fallback = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('en'));
    if (exact) utter.voice = exact;
    else if (fallback) utter.voice = fallback;

    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}
