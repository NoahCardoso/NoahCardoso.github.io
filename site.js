{
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };

  // ---- SpecGen demo ----
  const spec = extra => `entities:
  - name: Inspection
    table: inspections
    package: com.example.homes
    fields:
      id:
        type: long
        primary: true
      address:
        type: String
        nullable: false
${extra}`;

  const PRESETS = {
    ok: spec(`      inspector:
        type: String
      rooms:
        type: int
      passed:
        type: boolean
`),
    keys: spec(`      inspector:
        type: String
        primary: true
      passed:
        type: boolean
`),
    type: spec(`      inspector:
        type: String
      inspectedOn:
        type: calendar
`),
    'made-up': spec(`      inspector:
        type: String
        maxLength: 50
      passed:
        type: boolean
`),
  };

  const box = $('spec'), code = $('code'), error = $('error'), files = $('files'), tally = $('tally');
  let open = 0;

  // Annotations in bold, keywords in grey. No other colour.
  const TOKENS = /(@\w+)|\b(package|import|public|private|final|class|interface|extends|return|new|this|void|static|null)\b/g;
  function paint(text) {
    code.replaceChildren();
    let at = 0;
    for (const m of text.matchAll(TOKENS)) {
      code.append(text.slice(at, m.index), el(m[1] ? 'b' : 'i', '', m[0]));
      at = m.index + m[0].length;
    }
    code.append(text.slice(at));
  }

  function run() {
    let out = null, message = '';
    try { out = SpecGen.generate(box.value); }
    catch (e) { if (!(e instanceof SpecGen.SpecError)) throw e; message = e.message; }

    code.hidden = files.hidden = !out;
    error.hidden = !!out;
    $('reason').textContent = message;
    if (!out) { tally.textContent = 'Nothing generated.'; return; }

    if (open >= out.length) open = 0;
    files.replaceChildren(...out.map((f, i) => {
      const b = el('button', '', f.name);
      b.type = 'button';
      b.setAttribute('aria-pressed', i === open);
      b.onclick = () => {
        open = i;
        [...files.children].forEach((c, j) => c.setAttribute('aria-pressed', j === i));
        paint(f.text);
        code.scrollTo(0, 0);
      };
      return b;
    }));
    paint(out[open].text);
    const lines = t => t.trim().split('\n').length;
    tally.textContent = `${lines(box.value)} lines in, ${out.length} files and ${out.reduce((n, f) => n + lines(f.text), 0)} lines of Java out.`;
  }

  const presets = document.querySelectorAll('[data-preset]');
  presets.forEach(b => b.onclick = () => {
    box.value = PRESETS[b.dataset.preset];
    presets.forEach(p => p.setAttribute('aria-pressed', p === b));
    run();
  });
  let typing;
  box.addEventListener('input', () => {
    presets.forEach(p => p.setAttribute('aria-pressed', 'false'));
    clearTimeout(typing);
    typing = setTimeout(run, 350);
  });
  box.value = PRESETS.ok;
  run();

  // ---- Sixty emails: 6 replies, 1 job ----
  const replies = [4, 17, 23, 38, 41, 52], job = 38;
  for (let i = 0; i < 60; i++)
    $('ats').append(el('span', i === job ? 'job' : replies.includes(i) ? 'reply' : '', '@'));
}
