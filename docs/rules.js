'use strict';
// Word = Python's \w (letters, digits, _; not vowel signs), so results match exactly.
// Browser port of callqa/transcript.py from_text and callqa/rules.py (the three rule checks). tests/test_rules_js.py keeps them in step.
const CQRules = (() => {
  const HINGLISH = new Set(`hai hain ho hoon hun tha thi the aap aapka aapki aapke apna apni mera meri mere main mai hum hamara hamare kya kaise kab kahan
kitna kitni kitne kaun kaunsa kyun nahi nahin na haan ji theek thik accha acha bahut sab kuch koi ke ki ka ko se mein me par pe aur ya bhi
toh to liye wala wali karna karte karta karti kar kariye kijiye dijiye batayein bataiye boliye chahiye raha rahi rahe gaya gayi hoga hogi
abhi kal aaj din samay baje shaam subah dobara batane lagbhag mahine maheene salary naukri ghar shukriya dhanyavaad`.split(/\s+/));
  const sents = s => s.match(/[^.?!।]+[.?!।]?/g) || [];
  const isAlpha = c => /\p{L}/u.test(c);

  function parse(text) {
    const turns = [];
    for (let line of text.split(/\r?\n/)) {
      line = line.trim();
      if (!line) continue;
      const m = line.match(/^(agent|customer|a|c|bot|user)\s*[:\-]\s*(.*)$/i);
      if (m) turns.push({ speaker: ['agent', 'a', 'bot'].includes(m[1].toLowerCase()) ? 'Agent' : 'Customer', text: m[2].trim() });
      else if (turns.length) turns[turns.length - 1].text += ' ' + line;
    }
    if (!turns.length) throw new Error("No 'Agent:' or 'Customer:' lines found.");
    return turns;
  }

  function sentenceLang(s) {
    const letters = [...s].filter(isAlpha);
    if (!letters.length) return null;
    if (letters.filter(c => c >= 'ऀ' && c <= 'ॿ').length / letters.length > 0.3) return 'hi';
    const words = s.toLowerCase().match(/[a-z]+/g) || [];
    if (words.length < 4) return null;
    return words.filter(w => HINGLISH.has(w)).length / words.length >= 0.2 ? 'hinglish' : 'en';
  }

  const agentTurns = turns => turns.map((t, i) => [i, t]).filter(([, t]) => t.speaker === 'Agent');

  function customerLang(turns) {
    const votes = turns.filter(t => t.speaker === 'Customer').flatMap(t => sents(t.text).map(sentenceLang)).filter(Boolean);
    if (!votes.length) return null;
    const n = v => votes.filter(x => x === v).length;
    return [...new Set(votes)].reduce((a, b) => (n(b) > n(a) ? b : a));
  }

  function language(turns) {
    const want = customerLang(turns);
    if (!want) return [false, null, ''];
    for (const [i, t] of agentTurns(turns)) for (const s of sents(t.text)) {
      const got = sentenceLang(s);
      if (got && got !== want && !(new Set([got, want]).size === 2 && [got, want].every(x => x === 'en' || x === 'hinglish'))) return [true, i, s.trim()];
    }
    return [false, null, ''];
  }

  const words = s => new Set(s.toLowerCase().match(/[\p{L}\p{N}_]+/gu) || []);

  function repeatQuestion(turns) {
    const asked = [];
    for (const [i, t] of agentTurns(turns)) for (const q of sents(t.text).map(s => s.trim()).filter(s => s.endsWith('?'))) {
      for (const [j, prev] of asked) {
        const a = words(q), b = words(prev), common = [...a].filter(w => b.has(w)).length;
        if (j !== i && Math.min(a.size, b.size) >= 3 && common / Math.min(a.size, b.size) >= 0.8) return [true, i, q];
      }
      asked.push([i, q]);
    }
    return [false, null, ''];
  }

  function nextStep(turns) {
    const agent = agentTurns(turns);
    if (!agent.length) return [true, null, ''];
    const [i, last] = agent[agent.length - 1], text = last.text.trim();
    if (text.endsWith('?') || (text.match(/[\p{L}\p{N}_]+/gu) || []).length < 5) return [true, i, text];
    return [false, null, ''];
  }

  const RULES = { language, repeat_question: repeatQuestion, next_step: nextStep };
  const run = text => { const turns = parse(text); return { turns, verdicts: Object.fromEntries(Object.entries(RULES).map(([k, f]) => [k, f(turns)])) }; };
  return { parse, run, RULES };
})();
if (typeof module !== 'undefined') module.exports = CQRules;
