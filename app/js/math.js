// math.js: the common part of LaTeX math, as MathML, which every current browser draws by itself. No font, no library.
//
// math(source, display) gives a <math> element, or null when something in it is not known here. Then the caller shows the
// source: a formula is drawn right or not at all. Only the tags written below are made, and text enters as text.

const NS = 'http://www.w3.org/1998/Math/MathML';
const MAX_SOURCE = 5000;
const MAX_DEPTH = 40;

const pairs = (text) => Object.fromEntries(text.trim().split(/\s+/).map((p) => p.split('=')));
const LETTERS = pairs(`alpha=α beta=β gamma=γ delta=δ epsilon=ϵ varepsilon=ε zeta=ζ eta=η theta=θ vartheta=ϑ iota=ι kappa=κ lambda=λ mu=μ nu=ν
  xi=ξ omicron=ο pi=π varpi=ϖ rho=ρ varrho=ϱ sigma=σ varsigma=ς tau=τ upsilon=υ phi=ϕ varphi=φ chi=χ psi=ψ omega=ω`);
const UPRIGHT = pairs(`Gamma=Γ Delta=Δ Theta=Θ Lambda=Λ Xi=Ξ Pi=Π Sigma=Σ Upsilon=Υ Phi=Φ Psi=Ψ Omega=Ω infty=∞ partial=∂ nabla=∇ hbar=ℏ ell=ℓ
  Re=ℜ Im=ℑ aleph=ℵ emptyset=∅ varnothing=∅ imath=ı jmath=ȷ degree=° angle=∠ triangle=△ square=□ checkmark=✓ dagger=†`);
const SIGNS = pairs(`times=× div=÷ cdot=⋅ pm=± mp=∓ ast=∗ star=⋆ circ=∘ bullet=∙ oplus=⊕ ominus=⊖ otimes=⊗ odot=⊙ wedge=∧ land=∧ vee=∨ lor=∨ cap=∩
  cup=∪ setminus=∖ neg=¬ lnot=¬ leq=≤ le=≤ geq=≥ ge=≥ neq=≠ ne=≠ ll=≪ gg=≫ approx=≈ sim=∼ simeq=≃ cong=≅ equiv=≡ propto=∝ doteq=≐ prec=≺ succ=≻
  preceq=⪯ succeq=⪰ in=∈ notin=∉ ni=∋ subset=⊂ supset=⊃ subseteq=⊆ supseteq=⊇ subsetneq=⊊ mid=∣ nmid=∤ parallel=∥ perp=⊥ bot=⊥ top=⊤ models=⊨ vdash=⊢ forall=∀ exists=∃ nexists=∄
  therefore=∴ because=∵ to=→ rightarrow=→ leftarrow=← gets=← leftrightarrow=↔ Rightarrow=⇒ Leftarrow=⇐ Leftrightarrow=⇔ iff=⟺ implies=⟹ impliedby=⟸
  longrightarrow=⟶ longleftarrow=⟵ Longrightarrow=⟹ Longleftrightarrow=⟺ mapsto=↦ longmapsto=⟼ uparrow=↑ downarrow=↓ hookrightarrow=↪ rightharpoonup=⇀ rightleftharpoons=⇌ leadsto=⇝
  ldots=… dots=… dotsc=… cdots=⋯ dotsb=⋯ vdots=⋮ ddots=⋱ colon=: prime=′ lt=< gt=> leqslant=⩽ geqslant=⩾ lesssim=≲ gtrsim=≳ triangleq=≜ coloneqq=≔`);
const BIG = pairs('sum=∑ prod=∏ coprod=∐ bigcup=⋃ bigcap=⋂ bigoplus=⨁ bigotimes=⨂ bigvee=⋁ bigwedge=⋀');
const INTEGRAL = pairs('int=∫ iint=∬ iiint=∭ oint=∮');
const NAMES = new Set('sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh coth log ln lg exp det dim ker deg gcd arg hom Pr'.split(' '));
const LIMITS = { lim: 'lim', max: 'max', min: 'min', sup: 'sup', inf: 'inf', limsup: 'lim sup', liminf: 'lim inf', argmax: 'arg max', argmin: 'arg min' };
const FENCES = { ...pairs('langle=⟨ rangle=⟩ lceil=⌈ rceil=⌉ lfloor=⌊ rfloor=⌋ vert=| lvert=| rvert=| Vert=‖ lVert=‖ rVert=‖ lbrace={ rbrace=} lbrack=[ rbrack=] backslash=\\'), '{': '{', '}': '}', '|': '‖' };
const ACCENTS = pairs('hat=^ widehat=^ bar=¯ vec=→ overrightarrow=→ dot=˙ ddot=¨ tilde=~ widetilde=~ check=ˇ breve=˘ mathring=˚');
const SPACES = { ',': 0.17, ':': 0.22, '>': 0.22, ';': 0.28, ' ': 0.25, '!': -0.17, quad: 1, qquad: 2, enspace: 0.5, thinspace: 0.17 };
const TABLES = { matrix: ['', ''], smallmatrix: ['', ''], pmatrix: ['(', ')'], bmatrix: ['[', ']'], Bmatrix: ['{', '}'], vmatrix: ['|', '|'], Vmatrix: ['‖', '‖'], array: ['', ''], cases: ['{', ''], aligned: ['', ''], align: ['', ''], 'align*': ['', ''], split: ['', ''], gathered: ['', ''], gather: ['', ''], 'gather*': ['', ''], equation: ['', ''], 'equation*': ['', ''] };
const TEXT = new Set(['text', 'textrm', 'textit', 'textbf', 'textsf', 'texttt', 'mbox', 'hbox']);
const FONTS = { mathrm: 'rm', mathsf: 'rm', mathtt: 'rm', mathit: '', mathnormal: '', mathbf: 'bf', boldsymbol: 'bf', bm: 'bf', mathbb: 'bb', mathcal: 'cal', mathscr: 'cal', mathfrak: 'frak', operatorname: 'rm' };
const SIZES = /^(big|Big|bigg|Bigg)[lrm]?$/;
const IGNORED = new Set(['displaystyle', 'textstyle', 'scriptstyle', 'limits', 'nolimits', 'nonumber', 'notag', 'mathstrut', 'strut']);

class Unknown extends Error {}
const node = (tag, ...kids) => { const n = document.createElementNS(NS, tag); n.append(...kids); return n; };
const leaf = (tag, text, more) => { const n = node(tag, text); for (const [k, v] of Object.entries(more ?? {})) n.setAttribute(k, v); return n; };
const row = (list) => (list.length === 1 ? list[0] : node('mrow', ...list));
const fence = (c, more) => leaf('mo', c, { stretchy: 'true', fence: 'true', ...more });

// Letters of another kind are other characters: MathML takes no font name.
const HOLES = { bb: { C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' }, cal: { B: 'ℬ', E: 'ℰ', F: 'ℱ', H: 'ℋ', I: 'ℐ', L: 'ℒ', M: 'ℳ', R: 'ℛ', e: 'ℯ', g: 'ℊ', o: 'ℴ' }, frak: { C: 'ℭ', H: 'ℌ', I: 'ℑ', R: 'ℜ', Z: 'ℨ' }, bf: {} };
const FROM = { bb: [0x1D538, 0x1D552, 0x1D7D8], cal: [0x1D49C, 0x1D4B6, 0], frak: [0x1D504, 0x1D51E, 0], bf: [0x1D400, 0x1D41A, 0x1D7CE] };
function styled(c, font) {
  const [upper, lower, digit] = FROM[font];
  if (HOLES[font][c]) return HOLES[font][c];
  if (/[A-Z]/.test(c)) return String.fromCodePoint(upper + c.charCodeAt(0) - 65);
  if (/[a-z]/.test(c)) return String.fromCodePoint(lower + c.charCodeAt(0) - 97);
  if (/[0-9]/.test(c) && digit) return String.fromCodePoint(digit + c.charCodeAt(0) - 48);
  return c;
}

export function math(source, display = false) {
  if (typeof source !== 'string' || source.length > MAX_SOURCE || !source.trim()) return null;
  const list = source.match(/\\operatorname\*|\\[A-Za-z]+|\\[\s\S]|\s+|\d+(?:[.,]\d+)*|[\s\S]/gu) ?? [];
  let i = 0;
  let depth = 0;

  const skip = () => { while (/^\s/.test(list[i] ?? '')) i++; };
  const peek = () => { skip(); return list[i]; };
  const take = (what) => { if (peek() !== what) throw new Unknown(what); i++; };
  // The characters up to the closing brace, as they are.
  const raw = () => {
    take('{');
    let open = 1, out = '';
    for (; i < list.length; i++) {
      if (list[i] === '{') open++;
      if (list[i] === '}' && --open === 0) { i++; return out; }
      out += /^\\[{}$%&_# ]$/.test(list[i]) ? list[i][1] : list[i];
    }
    throw new Unknown('}');
  };
  const group = (font) => { // {...} or one thing
    const t = peek();
    if (/^\d./.test(t ?? '')) list.splice(i, 1, t[0], t.slice(1)); // \frac12 is one half
    if (t !== '{') { // \sqrt\sqrt\sqrt x goes as deep as braces do
      if (++depth > MAX_DEPTH) throw new Unknown('depth');
      const one = atom(font) ?? node('mrow');
      depth--;
      return one;
    }
    i++;
    const inside = until((t) => t === '}', font);
    take('}');
    return row(inside);
  };

  function until(ends, font = '') {
    if (++depth > MAX_DEPTH) throw new Unknown('depth');
    const out = [];
    for (let t = peek(); t !== undefined && !ends(t); t = peek()) {
      const one = scripts(font), last = out.at(-1);
      if (one?.localName === 'mo' && '−+'.includes(one.textContent) && (!last || (last.localName === 'mo' && !')]|!…⋯⋮'.includes(last.textContent)))) one.setAttribute('form', 'prefix'); // a sign, not a sum
      if (one) out.push(one);
    }
    depth--;
    return out;
  }

  // One thing with what stands above and below it.
  function scripts(font) {
    const t = peek();
    let base = t === '^' || t === '_' || t === "'" ? node('mrow') : atom(font);
    if (!base) return null;
    let low = null, high = null;
    for (;;) {
      const next = peek();
      if (next === "'") {
        let n = 0;
        while (peek() === "'") { n++; i++; }
        const marks = leaf('mo', '′'.repeat(n));
        high = high ? node('mrow', marks, high) : marks;
      } else if (next === '^' && (!high || high.textContent.startsWith('′'))) { i++; const more = group(font); high = high ? node('mrow', high, more) : more; }
      else if (next === '_' && !low) { i++; low = group(font); }
      else if (next === '^' || next === '_') throw new Unknown('twice');
      else break;
    }
    if (!low && !high) return base;
    const over = base.dataset.limits === 'always' || (display && base.dataset.limits !== undefined);
    if (low && high) return node(over ? 'munderover' : 'msubsup', base, low, high);
    return low ? node(over ? 'munder' : 'msub', base, low) : node(over ? 'mover' : 'msup', base, high);
  }

  const delimiter = () => {
    const t = peek();
    i++;
    if (t === '.') return '';
    if ('()[]|/'.includes(t)) return t;
    const c = t?.[0] === '\\' ? FENCES[t.slice(1)] : null;
    if (!c) throw new Unknown(t);
    return c;
  };

  function table(name) {
    const [left, right] = TABLES[name];
    if (name === 'array') { if (peek() === '[') while (list[i++] !== ']') if (i > list.length) throw new Unknown('['); raw(); }
    const ends = (t) => t === '&' || t === '\\\\' || t === '\\cr' || t === '\\end' || t === '\\hline';
    const rows = [node('mtr')];
    for (;;) {
      if (peek() === '\\hline') { i++; continue; }
      const cell = node('mtd', ...until(ends));
      rows.at(-1).append(cell);
      const t = peek();
      i++;
      if (t === '&') continue;
      if (t === '\\\\' || t === '\\cr') { if (peek() === '[') { while (list[i] !== ']' && i < list.length) i++; i++; } rows.push(node('mtr')); continue; }
      if (t === '\\hline') continue;
      if (t !== '\\end' || raw() !== name) throw new Unknown('end');
      break;
    }
    if (rows.length > 1 && rows.at(-1).textContent === '') rows.pop();
    const lines = /^(align|split|aligned)/.test(name);
    for (const r of rows) [...r.children].forEach((c, n) => {
      const side = lines ? (n % 2 ? 'left' : 'right') : name === 'cases' ? 'left' : 'center';
      c.style.textAlign = side;
      if (lines) c.style.paddingInline = '0';
      if (lines || /^(gather|equation)/.test(name)) c.setAttribute('displaystyle', 'true');
    });
    const box = node('mtable', ...rows);
    return left || right ? node('mrow', ...(left ? [fence(left)] : []), box, ...(right ? [fence(right)] : [])) : box;
  }

  function atom(font = '') {
    const t = peek();
    if (t === undefined) throw new Unknown('end');
    i++;
    if (t === '{') { i--; return group(font); }
    if (t === '}' || t === '&' || t === '$' || t === '#' || t === '\\\\') throw new Unknown(t);
    if (t === '~') return leaf('mspace', '', { width: '0.25em' });
    if (/^\d/.test(t)) return leaf('mn', font && font !== 'rm' ? [...t].map((c) => styled(c, font)).join('') : t);
    if (/^\p{L}$/u.test(t)) {
      if (font === 'rm') { let word = t; while (/^\p{L}$/u.test(list[i] ?? '')) word += list[i++]; return leaf('mi', word, { mathvariant: 'normal' }); }
      return font ? leaf('mi', styled(t, font), { mathvariant: 'normal' }) : leaf('mi', t);
    }
    if (t[0] !== '\\') {
      if (t === '-') return leaf('mo', '−');
      if (t === '*') return leaf('mo', '∗');
      if (t === '%') return leaf('mtext', t);
      if ('()[]|'.includes(t)) return leaf('mo', t, { stretchy: 'false' });
      return leaf(/[\p{Emoji_Presentation}]/u.test(t) ? 'mtext' : 'mo', t);
    }
    const name = t.slice(1);
    const has = (o) => Object.hasOwn(o, name);
    if (has(LETTERS)) return leaf('mi', LETTERS[name]);
    if (has(UPRIGHT)) return leaf('mi', UPRIGHT[name], { mathvariant: 'normal' });
    if (has(SIGNS)) return leaf('mo', SIGNS[name]);
    if (has(BIG)) { const n = leaf('mo', BIG[name], { largeop: 'true', movablelimits: 'false' }); n.dataset.limits = ''; return n; }
    if (has(INTEGRAL)) return leaf('mo', INTEGRAL[name], { largeop: 'true' });
    if (has(LIMITS)) { const n = leaf('mo', LIMITS[name], { movablelimits: 'false', form: 'prefix', rspace: '0.17em' }); n.dataset.limits = ''; return n; }
    if (NAMES.has(name)) return leaf('mo', name, { form: 'prefix', lspace: '0.17em', rspace: '0.17em' });
    if (has(SPACES)) return leaf('mspace', '', { width: `${SPACES[name]}em` });
    if (TEXT.has(name)) { const n = leaf('mtext', raw().replace(/^ | $/g, '\u00a0')); if (name === 'textbf') n.style.fontWeight = '600'; if (name === 'textit') n.style.fontStyle = 'italic'; return n; }
    if (has(FONTS) || name === 'operatorname*') {
      if (name.startsWith('operatorname')) { const n = leaf('mo', raw().replace(/\\,/g, ' '), { form: 'prefix', rspace: '0.17em' }); if (name.endsWith('*')) n.dataset.limits = ''; return n; }
      return group(FONTS[name]);
    }
    if (['frac', 'dfrac', 'tfrac', 'cfrac'].includes(name)) return node('mfrac', group(font), group(font));
    if (['binom', 'dbinom', 'tbinom'].includes(name)) {
      const f = leaf('mfrac', '', { linethickness: '0' });
      f.append(group(font), group(font));
      return node('mrow', fence('('), f, fence(')'));
    }
    if (name === 'sqrt') {
      if (peek() !== '[') return node('msqrt', group(font));
      i++;
      const root = row(until((x) => x === ']'));
      take(']');
      return node('mroot', group(font), root);
    }
    if (has(ACCENTS)) return leafOver(group(font), ACCENTS[name]);
    if (name === 'overline' || name === 'underline') {
      const n = node('mrow', group(font));
      n.style[name === 'overline' ? 'borderTop' : 'borderBottom'] = '1px solid';
      n.style[name === 'overline' ? 'paddingTop' : 'paddingBottom'] = '0.12em';
      return n;
    }
    if (name === 'overbrace') return withLimits(node('mover', group(font), leaf('mo', '⏞', { stretchy: 'true' })));
    if (name === 'underbrace') return withLimits(node('munder', group(font), leaf('mo', '⏟', { stretchy: 'true' })));
    if (name === 'overset' || name === 'stackrel') { const above = group(font); return node('mover', group(font), above); }
    if (name === 'underset') { const below = group(font); return node('munder', group(font), below); }
    if (name === 'xrightarrow' || name === 'xleftarrow') return node('mover', leaf('mo', name === 'xrightarrow' ? '→' : '←', { stretchy: 'true' }), node('mpadded', group(font)));
    if (name === 'boxed' || name === 'fbox') { const n = node('mrow', group(font)); n.style.border = '1px solid'; n.style.padding = '0.2em 0.4em'; return n; }
    if (name === 'not') { const n = atom(font); if (n.textContent.length !== 1) throw new Unknown('not'); n.textContent = (n.textContent + '\u0338').normalize('NFC'); return n; }
    if (name === 'bmod' || name === 'mod') return leaf('mo', 'mod', { lspace: '0.22em', rspace: '0.22em' });
    if (name === 'pmod') return node('mrow', leaf('mspace', '', { width: '0.5em' }), leaf('mo', '('), leaf('mo', 'mod', { rspace: '0.22em' }), group(font), leaf('mo', ')'));
    if (name === 'left') {
      const open = delimiter();
      const inside = until((x) => x === '\\right');
      take('\\right');
      const shut = delimiter();
      return node('mrow', ...(open ? [fence(open, { form: 'prefix' })] : []), ...inside, ...(shut ? [fence(shut, { form: 'postfix' })] : []));
    }
    if (name === 'middle') return fence(delimiter());
    if (SIZES.test(name)) { const c = delimiter(); return c ? leaf('mo', c, { stretchy: 'false' }) : node('mrow'); }
    if (name === 'begin') { const what = raw(); if (!Object.hasOwn(TABLES, what)) throw new Unknown(what); return table(what); }
    if (IGNORED.has(name)) return null;
    if (has(FENCES)) return leaf('mo', FENCES[name], { stretchy: 'false' });
    if ('%$&#_'.includes(name)) return leaf('mtext', name);
    throw new Unknown(name);
  }
  function leafOver(base, mark) {
    const above = leaf('mo', mark, { stretchy: String(mark === '→' && base.textContent.length > 1) });
    if (mark === '→') above.style.fontSize = '0.7em';
    const n = node('mover', base, above);
    n.setAttribute('accent', 'true');
    return n;
  }
  function withLimits(n) { n.dataset.limits = 'always'; return n; }

  try {
    const kids = until(() => false);
    const out = node('math', ...kids);
    if (display) out.setAttribute('display', 'block');
    return out;
  } catch (e) {
    if (e instanceof Unknown || e instanceof RangeError) return null;
    // An empty group, or a command where a value is missing: also not a formula we can draw.
    if (e instanceof TypeError) return null;
    throw e;
  }
}
