// device-tools.js: four small tools that run in this page and nowhere else: a calculator, dates, units, and counting in text.
// They know no network, no storage and no eval: the calculator reads its own small language. Each input has a longest size,
// so that nothing a model writes can keep the page busy for long.
// Every run(args) returns {text, isError}. The text is for the model and is shown in the card of the call.

const ok = (text) => ({ text, isError: false });
const guarded = (work) => async (args) => {
  try { return ok(await work(args)); } catch (e) {
    if (e instanceof Wrong) return { text: e.message, isError: true };
    throw e;
  }
};
class Wrong extends Error {}
const wrong = (text) => { throw new Wrong(text); };
const show = (v, max = 60) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); return s.length > max ? `${s.slice(0, max)}...` : s; };

/* ---------- exact numbers ---------- */

// A value is {n, d}, a fraction of two whole numbers in lowest terms, or {f}, an ordinary rounded number.
const MAX_BITS = 10_000; // about 3,000 digits
const big = (v) => (v < 0n ? -v : v);
const bits = (v) => big(v).toString(16).length * 4;
function gcd(a, b) { a = big(a); b = big(b); while (b) [a, b] = [b, a % b]; return a; }
function frac(n, d = 1n) {
  if (d === 0n) wrong('Division by zero has no result.');
  if (d < 0n) { n = -n; d = -d; }
  if (d !== 1n) { const g = gcd(n, d); if (g > 1n) { n /= g; d /= g; } }
  if (bits(n) > MAX_BITS || bits(d) > MAX_BITS) wrong('The numbers get too large for this calculator (more than 3,000 digits).');
  return { n, d };
}
const isExact = (v) => v.n !== undefined;
const isWhole = (v) => isExact(v) && v.d === 1n;
function num(v) { // the nearest ordinary number, also when both parts are huge
  if (!isExact(v)) return v.f;
  const extra = Math.max(0, Math.max(bits(v.n), bits(v.d)) - 1000);
  if (!extra) return Number(v.n) / Number(v.d);
  const shift = BigInt(64 + Math.max(0, bits(v.d) - bits(v.n)));
  const q = Number((v.n << shift) / v.d);
  return Number.isFinite(q) ? q / 2 ** Number(shift) : wrong('This number is too large to be rounded.');
}
const rounded = (f) => (Number.isFinite(f) ? { f } : wrong('There is no result: the number is too large, or it is not defined.'));
const both = (a, b) => isExact(a) && isExact(b);
const add = (a, b) => (both(a, b) ? frac(a.n * b.d + b.n * a.d, a.d * b.d) : rounded(num(a) + num(b)));
const neg = (a) => (isExact(a) ? { n: -a.n, d: a.d } : { f: -a.f });
const mul = (a, b) => (both(a, b) ? frac(a.n * b.n, a.d * b.d) : rounded(num(a) * num(b)));
function div(a, b) {
  if (isExact(b) ? b.n === 0n : b.f === 0) wrong('Division by zero has no result.');
  return both(a, b) ? frac(a.n * b.d, a.d * b.n) : rounded(num(a) / num(b));
}
const less = (a, b) => (both(a, b) ? a.n * b.d < b.n * a.d : num(a) < num(b));
const floor = (a) => { if (!isExact(a)) return rounded(Math.floor(a.f)); const q = a.n / a.d; return frac(a.n < 0n && a.n % a.d ? q - 1n : q); };
const mod = (a, b) => { if (isExact(b) ? b.n === 0n : b.f === 0) wrong('Division by zero has no result.'); return add(a, neg(mul(b, floor(div(a, b))))); };
function root(n) { // the whole square root of a whole number
  if (n < 2n) return n;
  let x = 1n << BigInt(Math.ceil(bits(n) / 2) + 1);
  for (;;) { const y = (x + n / x) >> 1n; if (y >= x) return x; x = y; }
}
function sqrt(a) {
  if (less(a, frac(0n))) wrong('A negative number has no real square root.');
  if (isExact(a)) { const n = root(a.n), d = root(a.d); if (n * n === a.n && d * d === a.d) return frac(n, d); }
  return rounded(Math.sqrt(num(a)));
}
function pow(a, b) {
  if (isWhole(b) && isExact(a)) {
    const e = Number(big(b.n));
    if (a.n === 0n && b.n < 0n) wrong('Division by zero has no result.');
    if (e > 1 && Math.max(bits(a.n), bits(a.d)) > 4 && e * (Math.max(bits(a.n), bits(a.d)) - 4) > MAX_BITS) wrong('The numbers get too large for this calculator (more than 3,000 digits).');
    if (e > MAX_BITS && big(a.n) > 1n) wrong('The numbers get too large for this calculator (more than 3,000 digits).');
    if (big(a.n) <= 1n && a.d === 1n) return frac(e % 2 === 0 || Number(b.n % 2n) === 0 ? a.n * a.n || (b.n === 0n ? 1n : 0n) : a.n);
    if (a.d !== 1n && e > MAX_BITS) wrong('The numbers get too large for this calculator (more than 3,000 digits).');
    const p = frac(a.n ** BigInt(e), a.d ** BigInt(e));
    return b.n < 0n ? frac(p.d, p.n) : p;
  }
  if (isExact(b) && b.n === 1n && b.d === 2n) return sqrt(a);
  if (num(a) < 0) wrong('A negative number to a power that is not whole has no real result.');
  return rounded(num(a) ** num(b));
}
function factorial(a) {
  if (!isWhole(a) || a.n < 0n) wrong('A factorial needs a whole number, 0 or more.');
  if (a.n > 1000n) wrong('The largest factorial here is 1000!.');
  let out = 1n;
  for (let i = 2n; i <= a.n; i++) out *= i;
  return frac(out);
}
function roundTo(a, places = frac(0n)) {
  if (!isWhole(places) || big(places.n) > 100n) wrong('round(number, places) needs a whole number of places.');
  const x = isExact(a) ? a : exactly(a.f), scale = pow(frac(10n), places);
  const up = floor(add(mul({ n: big(x.n), d: x.d }, scale), frac(1n, 2n))); // halves go away from zero, as at school
  const out = div(up, scale);
  return x.n < 0n ? neg(out) : out;
}
const exactly = (f) => parseNumber(Math.abs(f) < 1e-300 ? '0' : f.toPrecision(15));

function parseNumber(text) {
  const m = /^([+-]?)(\d*)\.?(\d*)(?:e([+-]?\d+))?$/i.exec(text);
  if (!m || !(m[2] || m[3])) wrong(`"${show(text)}" is not a number.`);
  const e = Number(m[4] ?? 0) - m[3].length;
  if (Math.abs(e) > 3000) wrong('The numbers get too large for this calculator (more than 3,000 digits).');
  const n = BigInt(m[2] + m[3]) * (m[1] ? BigInt(`${m[1]}1`) : 1n);
  return e < 0 ? frac(n, 10n ** BigInt(-e)) : frac(n * 10n ** BigInt(e));
}

// A fraction as a decimal: {text, whole: is that all of it?}
function decimal({ n, d }, digits = 30) {
  const sign = n < 0n ? '-' : '';
  n = big(n);
  const int = n / d;
  let rest = n % d, two = d;
  if (!rest) return { text: sign + int, whole: true };
  while (two % 2n === 0n) two /= 2n;
  while (two % 5n === 0n) two /= 5n;
  let out = '';
  if (two === 1n) {
    while (rest && out.length <= digits) { rest *= 10n; out += rest / d; rest %= d; }
    if (!rest) return { text: `${sign}${int}.${out}`, whole: true };
  }
  return { text: tidy(num({ n: sign ? -n : n, d })), whole: false };
}
function tidy(f, digits = 12) { // 12 digits, without zeros at the end
  const s = f.toPrecision(digits);
  return s.includes('e') ? s.replace(/\.?0+e/, 'e') : s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}
function say(v) { // [text, is it exact?]
  if (!isExact(v)) return [`about ${tidy(v.f)}`, false];
  const { text, whole } = decimal(v);
  if (whole) return [text, true];
  const f = `${v.n}/${v.d}`;
  return [f.length <= 60 ? `${f}, about ${text}` : `about ${text}`, f.length <= 60];
}

/* ---------- the calculator ---------- */

const f1 = (f) => (a) => rounded(f(num(a)));
const near0 = (f) => (a) => { const y = f(num(a)); return rounded(Math.abs(y) < 1e-15 ? 0 : y); };
const total = (list) => list.reduce(add);
const mean = (list) => div(total(list), frac(BigInt(list.length)));
const wholes = (list) => list.map((v) => (isWhole(v) ? v.n : wrong('This function needs whole numbers.')));
const spread = (list, n) => { const m = mean(list); return n > 0 ? sqrt(div(total(list.map((v) => { const x = add(v, neg(m)); return mul(x, x); })), frac(BigInt(n)))) : wrong('This function needs more numbers.'); };
// name: [least arguments, most arguments, work]
const FUNCTIONS = {
  sqrt: [1, 1, sqrt], cbrt: [1, 1, (a) => { const r = Math.round(Math.cbrt(num(a))); const w = Number.isSafeInteger(r) ? frac(BigInt(r)) : null; return w && isExact(a) && pow(w, frac(3n)).n === a.n && a.d === 1n ? w : rounded(Math.cbrt(num(a))); }],
  abs: [1, 1, (a) => (less(a, frac(0n)) ? neg(a) : a)], floor: [1, 1, floor], ceil: [1, 1, (a) => neg(floor(neg(a)))], round: [1, 2, roundTo],
  min: [1, 99, (...l) => l.reduce((a, b) => (less(b, a) ? b : a))], max: [1, 99, (...l) => l.reduce((a, b) => (less(a, b) ? b : a))],
  sum: [1, 99, (...l) => total(l)], mean: [1, 99, (...l) => mean(l)],
  median: [1, 99, (...l) => { l.sort((a, b) => (less(a, b) ? -1 : less(b, a) ? 1 : 0)); const m = l.length >> 1; return l.length % 2 ? l[m] : mean([l[m - 1], l[m]]); }],
  stdev: [2, 99, (...l) => spread(l, l.length - 1)], pstdev: [1, 99, (...l) => spread(l, l.length)],
  mod: [2, 2, mod], gcd: [2, 99, (...l) => frac(wholes(l).reduce(gcd))],
  lcm: [2, 99, (...l) => wholes(l).map((n) => frac(n)).reduce((a, b) => (a.n && b.n ? frac(big(a.n * b.n) / gcd(a.n, b.n)) : frac(0n)))],
  choose: [2, 2, (n, k) => { const [a, b] = wholes([n, k]); if (a < 0n || b < 0n || a > 1000n) wrong('choose(n, k) needs whole numbers from 0 to 1000.'); return b > a ? frac(0n) : div(factorial(n), mul(factorial(k), factorial(frac(a - b)))); }],
  ln: [1, 1, f1(Math.log)], log: [1, 2, (a, b) => rounded(b ? Math.log(num(a)) / Math.log(num(b)) : Math.log10(num(a)))], log10: [1, 1, f1(Math.log10)], log2: [1, 1, f1(Math.log2)], exp: [1, 1, f1(Math.exp)],
  sin: [1, 1, near0(Math.sin)], cos: [1, 1, near0(Math.cos)], tan: [1, 1, near0(Math.tan)], asin: [1, 1, f1(Math.asin)], acos: [1, 1, f1(Math.acos)], atan: [1, 1, f1(Math.atan)],
};
const ALSO = { average: 'mean', avg: 'mean', ceiling: 'ceil', comb: 'choose', ncr: 'choose', std: 'stdev', lb: 'log2', arcsin: 'asin', arccos: 'acos', arctan: 'atan' };
const CONSTANTS = { pi: Math.PI, π: Math.PI, e: Math.E, tau: Math.PI * 2 };

/** Works out one line, such as "(1 + 2) * 3^2". Returns a value, see above. */
export function calculate(text) {
  const src = String(text ?? '').trim().replace(/=\s*\??$/, '').replace(/\*\*/g, '^').replace(/[×·⋅]/g, '*').replace(/[÷∕]/g, '/').replace(/[−–]/g, '-').replace(/√/g, 'sqrt ').replace(/[\u00a0\u202f\u2009]/g, ' ');
  if (!src) wrong('Give a calculation, such as (12.5 + 3) * 4.');
  if (src.length > 2000) wrong('The calculation is too long: 2,000 characters at most.');
  if (/[$€£¥]/.test(src)) wrong('Leave the currency signs out.');
  const tokens = [];
  const re = /\s*(?:((?:\d[\d_]*\.?\d*|\.\d+)(?:e[+-]?\d+)?)(?![\p{L}])|((?:\d[\d_]*\.?\d*|\.\d+))|([\p{L}][\p{L}\d]*)|([-+*/^%!(),°]))/yiu;
  while (re.lastIndex < src.length) {
    const at = re.lastIndex, m = re.exec(src);
    if (!m) { if (!src.slice(at).trim()) break; wrong(`This calculator cannot read "${show(src.slice(at), 20)}". It knows + - * / ^ % ! and functions such as ${Object.keys(FUNCTIONS).slice(0, 8).join(', ')}.`); }
    if (m[1] ?? m[2]) tokens.push({ v: parseNumber((m[1] ?? m[2]).replaceAll('_', '')) });
    else tokens.push({ t: (m[3] ?? m[4]).toLowerCase() });
  }
  let i = 0, deep = 0;
  const peek = () => tokens[i]?.t;
  const take = (t) => (peek() === t ? (i++, true) : false);
  const opens = () => i < tokens.length && (tokens[i].t === '(' || /^\p{L}/u.test(tokens[i].t ?? '')); // the next piece is a value, and not a bare number
  function sum() {
    if (++deep > 100) wrong('The calculation has too many brackets inside each other.');
    let a = product();
    for (;;) {
      if (take('+')) a = add(a, percentOf(a, product()));
      else if (take('-')) a = add(a, neg(percentOf(a, product())));
      else { deep--; return plain(a); }
    }
  }
  const percentOf = (a, b) => (b.percent ? mul(a, b) : b); // 80 + 10% is 88, as on a pocket calculator
  const plain = (v) => (v.percent ? { n: v.n, d: v.d, f: v.f } : v);
  function product() {
    let a = sign();
    for (;;) {
      if (take('*') || take('of')) a = mul(a, sign());
      else if (take('/')) a = div(a, sign());
      else if (take('mod')) a = mod(a, sign());
      else if (opens()) a = mul(a, power()); // 2(3 + 4), 2 pi
      else return a;
    }
  }
  function sign() {
    let minus = false;
    for (;;) { if (take('-')) minus = !minus; else if (!take('+')) break; }
    const v = power();
    return minus ? neg(v) : v;
  }
  function power() {
    const a = after();
    if (!take('^')) return a;
    if (++deep > 100) wrong('The calculation has too many powers of powers.');
    const b = sign();
    deep--;
    return pow(a, b);
  }
  function after() {
    let a = one();
    for (;;) {
      if (take('!')) a = factorial(a);
      else if (take('°') || take('deg') || take('degrees')) a = rounded(num(a) * Math.PI / 180);
      else if (peek() === '%') {
        i++;
        if ((tokens[i]?.v || opens()) && peek() !== 'of' && peek() !== 'mod') return mod(a, sign()); // 17 % 5
        a = { ...div(a, frac(100n)), percent: true };
      } else return a;
    }
  }
  function one() {
    const at = tokens[i++];
    if (!at) wrong('The calculation stops too early.');
    if (at.v) return at.v;
    if (at.t === '(') { const v = sum(); if (!take(')')) wrong(peek() === ',' ? 'Write numbers without a comma: 1234.5, not 1,234.5.' : 'A bracket is not closed.'); return v; }
    const name = ALSO[at.t] ?? at.t;
    if (Object.hasOwn(CONSTANTS, name) && peek() !== '(') return { f: CONSTANTS[name] };
    if (!Object.hasOwn(FUNCTIONS, name)) wrong(/^\p{L}/u.test(at.t) ? `This calculator does not know "${show(at.t, 20)}". It knows ${Object.keys(FUNCTIONS).join(', ')}, pi and e.` : `"${at.t}" cannot stand there.`);
    const [least, most, work] = FUNCTIONS[name], args = [];
    if (!take('(')) args.push(power()); // sqrt 16
    else if (!take(')')) { do args.push(sum()); while (take(',')); if (!take(')')) wrong('A bracket is not closed.'); }
    if (args.length < least || args.length > most) wrong(`${name} needs ${least === most ? least : `${least} to ${most}`} number${most === 1 ? '' : 's'}.`);
    return work(...args);
  }
  const v = sum();
  if (i < tokens.length) wrong(peek() === ',' ? 'Write numbers without a comma: 1234.5, not 1,234.5.' : tokens[i].t ? `"${tokens[i].t}" cannot stand there.` : 'Two numbers stand beside each other without a sign between them.');
  return v;
}

const calculator = guarded(({ expression }) => {
  const [text, exact] = say(calculate(expression));
  return `${show(expression, 300)} = ${text}${exact ? ' (exact)' : ' (rounded)'}`;
});

/* ---------- units ---------- */

// kind: {unit: [how many of the base unit, other names...]}. The numbers are exact by definition, except where a unit has none.
const k = (o) => o;
const UNITS = {
  length: k({ m: ['1', 'meter', 'metre'], km: ['1000', 'kilometer', 'kilometre'], cm: ['0.01', 'centimeter', 'centimetre'], mm: ['0.001', 'millimeter', 'millimetre'], µm: ['0.000001', 'um', 'micrometer', 'micron'], nm: ['0.000000001', 'nanometer'], in: ['0.0254', 'inch', 'inches', '"'], ft: ['0.3048', 'foot', 'feet', "'"], yd: ['0.9144', 'yard'], mi: ['1609.344', 'mile'], nmi: ['1852', 'nautical mile'], ly: ['9460730472580800', 'light year', 'light-year'], au: ['149597870700', 'astronomical unit'] }),
  weight: k({ kg: ['1', 'kilogram', 'kilo'], g: ['0.001', 'gram', 'gramme'], mg: ['0.000001', 'milligram'], µg: ['0.000000001', 'ug', 'mcg', 'microgram'], t: ['1000', 'tonne', 'metric ton', 'ton'], lb: ['0.45359237', 'lbs', 'pound'], oz: ['0.028349523125', 'ounce'], st: ['6.35029318', 'stone'], 'US ton': ['907.18474', 'short ton'], 'long ton': ['1016.0469088', 'imperial ton'], carat: ['0.0002', 'ct'] }),
  time: k({ s: ['1', 'sec', 'second'], ms: ['0.001', 'millisecond'], µs: ['0.000001', 'us', 'microsecond'], min: ['60', 'minute'], h: ['3600', 'hr', 'hour'], day: ['86400', 'd'], week: ['604800', 'wk'], year: ['31557600', 'yr'] }),
  area: k({ 'm²': ['1', 'm2', 'm^2', 'sqm', 'square meter', 'square metre'], 'km²': ['1000000', 'km2', 'km^2', 'square kilometer', 'square kilometre'], 'cm²': ['0.0001', 'cm2', 'cm^2', 'square centimeter', 'square centimetre'], ha: ['10000', 'hectare'], acre: ['4046.8564224', 'ac'], 'ft²': ['0.09290304', 'ft2', 'ft^2', 'sqft', 'sq ft', 'square foot', 'square feet'], 'in²': ['0.00064516', 'in2', 'in^2', 'sq in', 'square inch', 'square inches'], 'mi²': ['2589988.110336', 'mi2', 'mi^2', 'sq mi', 'square mile'] }),
  volume: k({ L: ['1', 'l', 'liter', 'litre'], mL: ['0.001', 'ml', 'milliliter', 'millilitre'], cL: ['0.01', 'cl', 'centiliter', 'centilitre'], dL: ['0.1', 'dl', 'deciliter', 'decilitre'], 'm³': ['1000', 'm3', 'm^3', 'cubic meter', 'cubic metre'], 'cm³': ['0.001', 'cm3', 'cm^3', 'cc', 'cubic centimeter'], 'US gallon': ['3.785411784', 'gal', 'gallon', 'us gal'], 'imperial gallon': ['4.54609', 'uk gallon', 'imp gal'], 'US quart': ['0.946352946', 'qt', 'quart'], 'US pint': ['0.473176473', 'pt', 'pint'], 'imperial pint': ['0.56826125', 'uk pint'], 'US cup': ['0.2365882365', 'cup'], 'US fl oz': ['0.0295735295625', 'fl oz', 'floz', 'fluid ounce'], tablespoon: ['0.01478676478125', 'tbsp', 'us tablespoon'], teaspoon: ['0.00492892159375', 'tsp', 'us teaspoon'], 'ft³': ['28.316846592', 'ft3', 'ft^3', 'cubic foot', 'cubic feet'] }),
  speed: k({ 'm/s': ['1', 'mps', 'meters per second', 'metres per second'], 'km/h': ['1/3.6', 'kmh', 'kph', 'kilometers per hour', 'kilometres per hour'], mph: ['0.44704', 'mi/h', 'miles per hour'], knot: ['1852/3600', 'kn', 'kt'], 'ft/s': ['0.3048', 'fps', 'feet per second'] }),
  data: k({ byte: ['1', 'B'], bit: ['0.125', 'b'], kB: ['1000', 'KB', 'kilobyte'], MB: ['1000000', 'megabyte'], GB: ['1000000000', 'gigabyte'], TB: ['1000000000000', 'terabyte'], PB: ['1000000000000000', 'petabyte'], KiB: ['1024', 'kibibyte'], MiB: ['1048576', 'mebibyte'], GiB: ['1073741824', 'gibibyte'], TiB: ['1099511627776', 'tebibyte'], kbit: ['125', 'kb', 'kilobit'], Mbit: ['125000', 'Mb', 'megabit'], Gbit: ['125000000', 'Gb', 'gigabit'] }),
  energy: k({ J: ['1', 'joule'], kJ: ['1000', 'kilojoule'], cal: ['4.184', 'calorie'], kcal: ['4184', 'kilocalorie', 'food calorie'], Wh: ['3600', 'watt hour'], kWh: ['3600000', 'kilowatt hour', 'kilowatt-hour'], BTU: ['1055.05585262'] }),
  power: k({ W: ['1', 'watt'], kW: ['1000', 'kilowatt'], MW: ['1000000', 'megawatt'], hp: ['745.69987158227022', 'horsepower'], PS: ['735.49875', 'metric horsepower', 'cv', 'ch'] }),
  pressure: k({ Pa: ['1', 'pascal'], hPa: ['100', 'mbar', 'millibar', 'hectopascal'], kPa: ['1000', 'kilopascal'], bar: ['100000'], psi: ['6894.757293168361'], atm: ['101325', 'atmosphere'], mmHg: ['133.322387415', 'torr'] }),
  temperature: k({ '°C': ['0', 'C', 'celsius', 'degrees celsius', 'degc'], '°F': ['0', 'F', 'fahrenheit', 'degrees fahrenheit', 'degf'], K: ['0', 'kelvin'] }),
};
const NOTES = { year: 'A year is counted as 365.25 days.', t: 'Tonnes of 1,000 kg.', 'US gallon': 'US measure.', 'US quart': 'US measure.', 'US pint': 'US measure.', 'US cup': 'US measure.', 'US fl oz': 'US measure.', kB: 'kB, MB and GB count in thousands, KiB, MiB and GiB in 1,024.', MB: 'kB, MB and GB count in thousands, KiB, MiB and GiB in 1,024.', GB: 'kB, MB and GB count in thousands, KiB, MiB and GiB in 1,024.', cal: '1 cal is 4.184 J. The calories on food are kcal.' };
const EXACTLY = new Map(), LOOSELY = new Map();
for (const [kind, units] of Object.entries(UNITS)) for (const [unit, [size, ...names]] of Object.entries(units)) {
  for (const n of [unit, ...names]) {
    EXACTLY.set(n, { kind, unit, size });
    const low = n.toLowerCase();
    if (kind !== 'data' || n.length > 4) for (const x of [low, `${low}s`, low.replace(/^(\S+)/, '$1s')]) if (!LOOSELY.has(x)) LOOSELY.set(x, { kind, unit, size });
  }
}
function unitOf(name) {
  const n = String(name ?? '').trim().replace(/μ/g, 'µ').replace(/\s+/g, ' ').replace(/\.$/, '');
  const low = n.toLowerCase();
  const hit = EXACTLY.get(n) ?? LOOSELY.get(low) ?? LOOSELY.get(low.replace(/^sq\.? /, 'square ')) ?? (/^[kmgtp]i?b$/.test(low) ? EXACTLY.get(low.replace(/^./, (c) => c.toUpperCase()).replace(/b$/, 'B')) : null);
  if (hit) return hit;
  if (/^[$€£¥]$|^(usd|eur|gbp|jpy|chf|cny|btc|eth|okb|dollars?|euros?|pounds? sterling|yen)$/i.test(n)) wrong('This tool does not know exchange rates: they change all the time.');
  return wrong(`This tool does not know the unit "${show(n, 30)}". It knows ${Object.entries(UNITS).map(([kind, u]) => `${kind} (${Object.keys(u).slice(0, 5).join(', ')}...)`).join(', ')}.`);
}
const heat = { '°C': [(v) => v, (v) => v], '°F': [(v) => mul(add(v, frac(-32n)), frac(5n, 9n)), (v) => add(mul(v, frac(9n, 5n)), frac(32n))], K: [(v) => add(v, parseNumber('-273.15')), (v) => add(v, parseNumber('273.15'))] };

const units = guarded(({ value, from, to }) => {
  const v = calculate(value ?? 1), a = unitOf(from), b = unitOf(to);
  if (a.kind !== b.kind) wrong(`${a.unit} is a ${a.kind} and ${b.unit} is a ${b.kind}: one cannot become the other.`);
  if (a.kind === 'temperature') {
    const c = heat[a.unit][0](v);
    if (less(c, parseNumber('-273.15'))) wrong('Nothing is colder than -273.15 °C.');
    const [text, exact] = short(heat[b.unit][1](c));
    return `${short(v)[0]} ${a.unit} = ${text} ${b.unit}${exact ? '' : ' (rounded)'}`;
  }
  const [text, exact] = short(div(mul(v, calculate(a.size)), calculate(b.size)));
  const notes = [...new Set([NOTES[a.unit], NOTES[b.unit]].filter(Boolean))].join(' ');
  return `${short(v)[0]} ${a.unit} = ${text} ${b.unit}${exact ? '' : ' (rounded)'}${notes ? `. ${notes}` : ''}`;
});
function short(v) { // a decimal of at most 12 digits, no fraction
  if (!isExact(v)) return [tidy(v.f), false];
  const { text, whole } = decimal(v, 12);
  return [text, whole];
}

/* ---------- dates ---------- */

const DAY = 86_400_000;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const here = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const pad = (n, w = 2) => String(n).padStart(w, '0');
const dateOf = (t) => { const d = new Date(t); return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
const clockOf = (t) => { const d = new Date(t); return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
const inWords = (t, withTime) => `${DAYS[new Date(t).getUTCDay()]} ${dateOf(t)}${withTime ? ` ${clockOf(t)}` : ''}`;
function utc(y, mo, d, h = 0, mi = 0) { const t = new Date(0); t.setUTCFullYear(y, mo - 1, d); t.setUTCHours(h, mi, 0, 0); return t.getTime(); }

function zone(name) {
  const n = String(name ?? '').trim();
  if (!n) return here();
  try { return new Intl.DateTimeFormat('en', { timeZone: n }).resolvedOptions().timeZone; } catch { /* a city? */ }
  const city = n.toLowerCase().replace(/\s+/g, '_');
  const found = (Intl.supportedValuesOf?.('timeZone') ?? []).find((z) => z.toLowerCase().split('/').at(-1) === city);
  return found ?? wrong(`"${show(n, 40)}" is not a time zone. Write it like Europe/Paris or Asia/Tokyo.`);
}
// What the clocks in a zone show at a moment, written as if it were UTC.
function wall(moment, timeZone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(moment).map((x) => [x.type, Number(x.value)]));
  return utc(p.year, p.month, p.day, p.hour, p.minute);
}
function moment(local, timeZone) { // the other way round. An hour that the clocks skip moves forward.
  const first = local - (wall(local, timeZone) - local);
  const second = local - (wall(first, timeZone) - first);
  return wall(second, timeZone) === local ? second : Math.max(first, second);
}

function readDate(text, timeZone, what) {
  const s = String(text ?? '').trim().toLowerCase();
  const now = wall(Date.now(), timeZone), today = Math.floor(now / DAY) * DAY;
  if (!s || s === 'now') return { t: now, time: true };
  if (s === 'today') return { t: today, time: false };
  if (s === 'tomorrow') return { t: today + DAY, time: false };
  if (s === 'yesterday') return { t: today - DAY, time: false };
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[t ]+(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?)?$/.exec(s);
  if (!m) wrong(`The ${what} must look like 2026-03-31 or 2026-03-31 14:30, without a zone at the end.`);
  const [y, mo, d, h, mi] = m.slice(1).map((x) => Number(x ?? 0)), t = utc(y, mo, d, h, mi);
  if (y < 1 || h > 23 || mi > 59 || dateOf(t) !== `${pad(y, 4)}-${pad(mo)}-${pad(d)}`) wrong(`There is no such ${what}: ${show(text, 30)}.`);
  return { t, time: m[4] !== undefined };
}
function months(t, n) { // the 31st plus one month is the last day of the next month
  const d = new Date(t), first = utc(d.getUTCFullYear(), d.getUTCMonth() + 1 + n, 1), f = new Date(first);
  const last = new Date(utc(f.getUTCFullYear(), f.getUTCMonth() + 2, 0)).getUTCDate();
  return first + (Math.min(d.getUTCDate(), last) - 1) * DAY + (t - Math.floor(t / DAY) * DAY);
}
function week(t) { // ISO 8601: the week of its Thursday
  const day = (new Date(t).getUTCDay() + 6) % 7, thursday = Math.floor(t / DAY) * DAY + (3 - day) * DAY;
  return Math.floor((thursday - utc(new Date(thursday).getUTCFullYear(), 1, 1)) / (7 * DAY)) + 1;
}
function weekdays(a, b) { // Monday to Friday, from the first day up to but not including the last
  const n = Math.round((b - a) / DAY), start = new Date(a).getUTCDay();
  let out = Math.floor(n / 7) * 5;
  for (let i = 0; i < n % 7; i++) if (![0, 6].includes((start + i) % 7)) out++;
  return out;
}

const dates = guarded(({ date, add: more, until, timezone, in_timezone: other }) => {
  const z = zone(timezone);
  let { t, time } = readDate(date, z, 'date');
  const out = [`${String(date ?? '').trim() && String(date).trim().toLowerCase() !== 'now' ? '' : 'Now: '}${inWords(t, time)}${time || !date ? ` (${z})` : ''}, week ${week(t)}`];
  if (more !== undefined && String(more).trim()) {
    const text = String(more).toLowerCase().trim(), re = /([+-]?)\s*(\d{1,7})\s*(minute|min|hour|day|week|month|year)s?/g;
    const steps = [...text.matchAll(re)];
    if (!steps.length || text.replace(re, '').replace(/[\s,+]|and/g, '')) wrong('Write what to add like "10 days", "-2 weeks" or "1 year 3 months".');
    const minus = steps[0][1] === '-' && steps.slice(1).every((s) => !s[1]); // "-1 year 3 months" goes back by both
    for (const [, s, n, unit] of steps) {
      const by = Number(n) * (s === '-' || minus ? -1 : 1);
      if (unit === 'month' || unit === 'year') t = Math.abs(by) < 200_000 ? months(t, unit === 'year' ? by * 12 : by) : NaN;
      else { const ms = { day: DAY, week: 7 * DAY, hour: 3_600_000 }[unit] ?? 60_000; time ||= ms < DAY; t = ms < DAY ? wall(moment(t, z) + by * ms, z) : t + by * ms; }
      const y = new Date(t).getUTCFullYear();
      if (!(y >= 1 && y <= 9999)) wrong('This date is out of reach: years 1 to 9999.');
    }
    out.push(`Adding "${show(more, 60)}" gives ${inWords(t, time)}, week ${week(t)}`);
  }
  if (until !== undefined && String(until).trim()) {
    const end = readDate(until, z, 'second date');
    const [a, b] = t <= end.t ? [t, end.t] : [end.t, t];
    const days = Math.round((Math.floor(b / DAY) - Math.floor(a / DAY)));
    let n = 0;
    while (months(a, n + 1) <= b) n += months(a, n + 1200) <= b ? 1200 : months(a, n + 12) <= b ? 12 : 1;
    const parts = [[Math.floor(n / 12), 'year'], [n % 12, 'month'], [Math.floor((b - months(a, n)) / DAY), 'day']].filter(([x]) => x).map(([x, w]) => `${x} ${w}${x === 1 ? '' : 's'}`);
    out.push(`${t <= end.t ? 'Until' : 'Since'} ${inWords(end.t, end.time)}: ${days} day${days === 1 ? '' : 's'}${days > 31 ? ` (${parts.join(', ')})` : ''}, ${weekdays(Math.floor(a / DAY) * DAY, Math.floor(b / DAY) * DAY)} of them Monday to Friday. The first day counts, the last does not, and holidays are not taken out`);
    if (time && end.time) { const min = Math.round((moment(b, z) - moment(a, z)) / 60_000); out.push(`Exactly ${Math.floor(min / 60)} hours and ${min % 60} minutes`); }
  }
  if (other !== undefined && String(other).trim()) {
    const o = zone(other);
    if (!time) wrong('Give the date with a time to see it in another time zone, such as 2026-03-31 14:30.');
    out.push(`In ${o}: ${inWords(wall(moment(t, z), o), true)}`);
  }
  return `${out.join('.\n')}.`;
});

/* ---------- text ---------- */

const MAX_TEXT = 30_000;
const count = guarded(async ({ text, find, change }) => {
  const s = typeof text === 'string' ? text : wrong('Give the text.');
  if (s.length > MAX_TEXT) wrong('The text is too long: 30,000 characters at most.');
  const pieces = (granularity) => [...new Intl.Segmenter(undefined, { granularity }).segment(s)];
  const letters = pieces('grapheme').map((x) => x.segment); // an accent or an emoji of several parts is one character
  const out = [];
  if (typeof find === 'string' && find) {
    const low = s.toLowerCase(), want = find.toLowerCase();
    let n = 0, same = 0;
    for (let i = low.indexOf(want); i >= 0; i = low.indexOf(want, i + want.length)) n++;
    for (let i = s.indexOf(find); i >= 0; i = s.indexOf(find, i + find.length)) same++;
    out.push(`"${show(find)}" occurs ${n} time${n === 1 ? '' : 's'}${same === n ? '' : `, ${same} of them in exactly this upper and lower case`}.`);
  }
  if (change) {
    const lines = s.split('\n');
    const work = {
      reverse: () => letters.reverse().join(''), upper: () => s.toUpperCase(), lower: () => s.toLowerCase(),
      sort_lines: () => lines.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join('\n'), unique_lines: () => [...new Set(lines)].join('\n'),
      sha256: async () => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), (b) => pad(b.toString(16))).join(''),
    };
    if (!Object.hasOwn(work, change)) wrong(`change must be one of ${Object.keys(work).join(', ')}.`);
    out.push(await work[change]());
  } else {
    const words = pieces('word').filter((x) => x.isWordLike).length;
    out.push(`Characters: ${letters.length}. Without spaces: ${letters.filter((c) => /\S/.test(c)).length}. Letters: ${letters.filter((c) => /\p{L}/u.test(c)).length}. Words: ${words}. Lines: ${s ? s.split('\n').length : 0}.`);
  }
  return out.join('\n');
});

/* ---------- the list, for extensions.js ---------- */

const text = (description, more) => ({ type: 'string', description, ...more });
const schema = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
// own: the answer is made from the question alone, so no outside text can come in with it.
export const DEVICE_TOOLS = [
  { id: 'calculator', name: 'Calculator', own: true, tools: [{
    name: 'calculate', description: 'Exact arithmetic. Use it for every calculation with more than small numbers. Knows + - * / ^ % ! brackets, sqrt, round(x, places), min, max, sum, mean, median, stdev, gcd, lcm, choose, ln, log, sin, cos, pi.',
    inputSchema: schema({ expression: text('One line, such as (1249.99 * 3) * 1.2 or 15% of 80. No units, no commas inside numbers.') }, ['expression']), run: calculator }] },
  { id: 'dates', name: 'Dates and time', own: true, tools: [{
    name: 'date_time', description: 'The date and time now, and exact work with dates: day of the week, a date plus some days, days between two dates, a time in another zone. Without arguments it tells the time now.',
    inputSchema: schema({ date: text('Start, such as 2026-03-31 or 2026-03-31 14:30. Left out: now.'), add: text('What to add, such as "10 days" or "-3 months".'), until: text('A second date: counts the days between.'), timezone: text('Zone of the dates, such as Europe/Paris. Left out: the zone of the user.'), in_timezone: text('Also show the time in this zone.') }), run: dates }] },
  { id: 'units', name: 'Unit converter', own: true, tools: [{
    name: 'convert_units', description: 'Converts length, weight, time, area, volume, speed, data size, energy, power, pressure and temperature. No currencies.',
    inputSchema: schema({ value: { type: 'number', description: 'How many.' }, from: text('Unit, such as mi, kg, °F, MB.'), to: text('Unit, such as km, lb, °C, GiB.') }, ['value', 'from', 'to']), run: units }] },
  { id: 'text', name: 'Text counter', own: true, tools: [{
    name: 'count_text', description: 'Counts characters, words and lines exactly, and how often a letter or word occurs. Can also change the text.',
    inputSchema: schema({ text: text('The text.'), find: text('A letter or word to count.'), change: text('Left out: only count.', { enum: ['reverse', 'upper', 'lower', 'sort_lines', 'unique_lines', 'sha256'] }) }, ['text']), run: count }] },
];

// The same exact numbers and the same small helpers for tables.js.
export { Wrong, decimal, frac, guarded, roundTo, schema, show, text, wrong };
