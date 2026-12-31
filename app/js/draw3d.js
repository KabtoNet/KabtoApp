// draw3d.js: draws a 3D scene with the graphics card. No library. Two pictures of the same scene:
// a quick one while it moves, then real light, one more ray per pixel each time, until it is clean.
// The formulas of the shapes are the same as in engine/src/solid.rs, which makes the 3D files.

const WIDE = 1024; // numbers of a scene are kept in a texture this many pixels wide: `number` below counts on 1024
export const MATTERS = { matte: 0, gloss: 1, metal: 2, glass: 3, fur: 4, cloth: 5, wood: 6, stone: 7, glow: 8 };
export const SHAPES = { ball: 0, box: 1, tube: 2, cone: 3, stick: 4, ring: 5, star: 6, heart: 7, roof: 8, bowl: 9, gem: 10, pyramid: 11 };
const MAX_ROUNDS = 400;
const CALM = 60, GRAIN = 0.03; // until which round the grain is filtered, and how much one ray differs from the next (measured)

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID == 1 ? 3 : -1, gl_VertexID == 2 ? 3 : -1), 0, 1); }`;

const TRACE = `precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uScene, uBefore;
uniform vec2 uSize; uniform ivec2 uCount; uniform int uRound;
uniform vec3 uEye, uRight, uUp, uFront, uSun, uSunColor, uSky, uLow, uFloor, uBack;
uniform float uLens, uSunWide, uFade, uFloorKind;
out vec4 color;

uint seed;
float chance() { seed = seed * 747796405u + 2891336453u; uint w = ((seed >> ((seed >> 28u) + 4u)) ^ seed) * 277803737u; return float((w >> 22u) ^ w) / 4294967296.0; }
vec4 number(int i) { return texelFetch(uScene, ivec2(i & 1023, i >> 10), 0); }
// Chance values from a small cube of numbers: working them out here made Windows prepare the program three times longer.
uniform highp sampler3D uNoise;
float noise(vec3 x) { return textureLod(uNoise, x * .03125, 0.).r; }
vec3 unturn(vec4 q, vec3 v) { vec3 t = 2. * cross(-q.xyz, v); return v + q.w * t + cross(-q.xyz, t); }
float slab(float d, float h, float t, float r) { vec2 w = vec2(d + r, abs(t) - h + r); return min(max(w.x, w.y), 0.) + length(max(w, 0.)) - r; }

float shape(int kind, vec3 p, vec4 s, float r) {
  if (kind == 0) { float k0 = length(p / s.xyz), k1 = length(p / (s.xyz * s.xyz)); return k1 < 1e-9 ? -min(s.x, min(s.y, s.z)) : k0 * (k0 - 1.) / k1; }
  if (kind == 1) { vec3 q = abs(p) - s.xyz + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; }
  if (kind == 2) return slab(length(p.xz) - s.x, s.y, p.y, r);
  if (kind == 3) {
    float r1 = max(s.x - r, 1e-4), r2 = max(s.y - r, 1e-4), h = max(s.z - r, 1e-4);
    vec2 q = vec2(length(p.xz), p.y), k2 = vec2(r2 - r1, 2. * h);
    vec2 ca = vec2(q.x - min(q.x, q.y < 0. ? r1 : r2), abs(q.y) - h);
    vec2 cb = q - vec2(r2, h) + k2 * clamp(dot(vec2(r2, h) - q, k2) / dot(k2, k2), 0., 1.);
    return (cb.x < 0. && ca.y < 0. ? -1. : 1.) * sqrt(min(dot(ca, ca), dot(cb, cb))) - r;
  }
  if (kind == 4) {
    float h = max(2. * s.z, 1e-4), k = clamp((s.x - s.y) / h, -.999, .999), m = sqrt(1. - k * k);
    vec2 q = vec2(length(p.xz), p.y + s.z); float along = q.y * m - q.x * k;
    return along < 0. ? length(q) - s.x : along > m * h ? length(q - vec2(0, h)) - s.y : dot(q, vec2(m, k)) - s.x;
  }
  if (kind == 5) {
    vec2 q = vec2(abs(p.x), p.z), sc = vec2(sin(s.w), cos(s.w));
    float k = s.w < 3.14 && sc.y * q.x > sc.x * q.y ? dot(q, sc) : length(q);
    return sqrt(max(dot(p, p) + s.x * s.x - 2. * s.x * k, 0.)) - s.y;
  }
  if (kind == 6) {
    const vec2 k1 = vec2(.809017, -.58778525), k2 = vec2(-.809017, -.58778525);
    vec2 q = vec2(abs(p.x), p.y); q -= 2. * max(dot(k1, q), 0.) * k1; q -= 2. * max(dot(k2, q), 0.) * k2; q = vec2(abs(q.x), q.y - s.x);
    vec2 ba = s.y * vec2(-k1.y, k1.x) - vec2(0, 1); float h = clamp(dot(q, ba) / dot(ba, ba), 0., s.x);
    return slab(length(q - ba * h) * sign(q.y * ba.x - q.x * ba.y), s.z, p.z, r);
  }
  if (kind == 7) {
    vec2 q = vec2(abs(p.x) / s.x, p.y / s.x + .55);
    float d = q.y + q.x > 1. ? length(q - vec2(.25, .75)) - .3535534 : sqrt(min(dot(q - vec2(0, 1), q - vec2(0, 1)), dot(q - .5 * max(q.x + q.y, 0.), q - .5 * max(q.x + q.y, 0.)))) * sign(q.x - q.y);
    return slab(d * s.x, s.z, p.z, r);
  }
  if (kind == 8) return slab(max((abs(p.x) * 2. * s.y + (p.y - s.y) * s.x) / length(vec2(2. * s.y, s.x)), -s.y - p.y), s.z, p.z, r);
  if (kind == 9) {
    float rr = s.x - s.y, w = sqrt(max(rr * rr - s.z * s.z, 0.)); vec2 q = vec2(length(p.xz), p.y);
    return (s.z * q.x < w * q.y ? length(q - vec2(w, s.z)) : abs(length(q) - rr)) - s.y;
  }
  if (kind == 10) return (abs(p.x) / s.x + abs(p.y) / s.y + abs(p.z) / s.z - 1.) / length(1. / s.xyz) - r;
  return max((max(abs(p.x), abs(p.z)) * 2. * s.y + (p.y - s.y) * s.x) / length(vec2(2. * s.y, s.x)), -s.y - p.y);
}

// Direct3D copies every function into each place that calls it. The list of shapes is long, so it is called from ONE place:
// 'follow' is a single loop that changes what it is doing (its 'step'), instead of many loops that each call 'solid'.
uvec4 near; // the groups the ray can meet: the others cost nothing
vec3 hitColor; float hitMatter;
float solid(vec3 p, bool full) {
  float best = 1e9;
  for (int g = 0; g < uCount.x; g++) {
    if ((near[g >> 5] & (1u << uint(g & 31))) == 0u) continue;
    vec4 b = number(1 + g * 2 + 1); float ball = length(p - b.xyz) - b.w;
    if (ball > .3) { best = min(best, ball + .02); continue; }
    // Starts at 50, not at a huge number: Direct3D mixes with a + t * (b - a), which loses everything small next to it.
    vec2 span = number(1 + g * 2).xy; float far = 50., matter = 0.; vec3 tint = vec3(.5);
    int at = 1 + uCount.x * 2 + int(span.x) * 5, end = at + int(span.y) * 5;
    for (; at < end; at += 5) {
      vec4 a = number(at); vec3 c = number(at + 1).xyz;
      float d = shape(int(a.x), unturn(number(at + 2), p - c), number(at + 3), a.w), k = max(a.z, 1e-4), side = a.y > .5 ? -1. : 1.;
      float t = clamp(.5 + .5 * side * (far - side * d) / k, 0., 1.);
      far = mix(far, side * d, t) - side * k * t * (1. - t);
      if (full && t > 0.) { vec4 m = number(at + 4); tint = side > 0. ? mix(tint, m.rgb, t) : t > .5 ? m.rgb : tint; if (t > .5) matter = m.a; }
    }
    if (far < best) { best = far; if (full) { hitColor = tint; hitMatter = matter; } }
  }
  return best;
}
vec3 sky(vec3 d) {
  float up = smoothstep(-.25, .7, d.y); vec3 c = mix(uLow, uSky, up);
  // Two large soft lamps, as in a studio: they are what metal and glass show.
  float a = smoothstep(.80, .93, dot(d, normalize(vec3(-.7, .75, .35)))), b = smoothstep(.86, .95, dot(d, normalize(vec3(.95, .35, -.25))));
  return c + uSunColor * (a * .75 + b * .4) * uFade;
}
// Stars, when the sky is dark enough: one in some of the cells of a grid.
float stars(vec3 d) {
  float dark = 1. - smoothstep(.01, .025, max(uSky.r, max(uSky.g, uSky.b)) * .5); if (dark <= 0.) return 0.;
  vec3 q = d * 64., cell = floor(q); float h = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.547);
  return h < .97 ? 0. : dark * smoothstep(.16, .05, length(q - cell - .5)) * (.2 + 32. * (h - .97));
}
// In a studio the floor bends up into the wall: no line between them.
vec3 wall(vec3 d) { return uFloorKind == 1. ? mix(uBack, uBack * .5, smoothstep(0., .6, d.y)) : mix(uLow, uSky, smoothstep(-.05, .75, d.y)); }
vec3 background(vec3 d) { return wall(d) + stars(d); }
vec3 farAway(vec3 d) { return wall(vec3(d.x, 0, d.z)) + stars(d) * smoothstep(-.4, -.28, d.y); } // where the ground is lost in the distance
mat3 frame(vec3 n) { vec3 a = abs(n.y) < .9 ? vec3(0,1,0) : vec3(1,0,0), t = normalize(cross(a, n)); return mat3(t, cross(n, t), n); }
vec3 around(vec3 n) { float a = 6.2831853 * chance(), r = chance(); return normalize(frame(n) * vec3(cos(a) * sqrt(r), sin(a) * sqrt(r), sqrt(1. - r))); }
vec3 blur(vec3 d, float rough) { float a = 6.2831853 * chance(), r = rough * rough * sqrt(chance()); return normalize(frame(d) * vec3(cos(a) * r, sin(a) * r, 1.)); }

// What a matter does to the colour and the direction of a surface.
void touch(vec3 p, inout vec3 n, out float rough, out float coat, out float metal) {
  int m = int(hitMatter + .5); rough = .9; coat = 0.; metal = 0.;
  if (m == 1) { rough = .12; coat = .045; }
  else if (m == 2) { metal = 1.; rough = .2 + .12 * noise(p * 9.); }
  else if (m == 4) {
    vec3 q = p * 46.; float f = noise(q) * .6 + noise(q * 2.3) * .4; hitColor *= .72 + .5 * f; hitColor *= .88 + .24 * noise(p * 6.);
    n = normalize(n + (vec3(noise(q + 7.), noise(q + 31.), noise(q + 57.)) - .5) * 1.1);
  } else if (m == 5) {
    vec3 q = p * 85.; float w = sin(q.x + q.y * .3) * sin(q.y + q.z) * sin(q.z + q.x * .2); hitColor *= .93 + .1 * w + .1 * noise(p * 30.);
    n = normalize(n + (vec3(noise(q), noise(q + 9.), noise(q + 19.)) - .5) * .28);
  } else if (m == 6) {
    float g = noise(vec3(p.x * 7., p.y * 1.4, p.z * 7.) + 4.), l = .5 + .5 * sin(g * 26.); hitColor *= .74 + .3 * l + .1 * noise(p * vec3(80., 8., 80.)); rough = .5; coat = .02;
  } else if (m == 7) {
    float g = noise(p * 7.) * .5 + noise(p * 19.) * .3 + noise(p * 48.) * .2; hitColor *= .62 + .7 * g;
    n = normalize(n + (vec3(noise(p * 24.), noise(p * 24. + 9.), noise(p * 24. + 19.)) - .5) * .6);
  }
}
vec3 floorColor(vec3 p) {
  if (uFloorKind < 1.5) return uFloor;
  if (uFloorKind < 2.5) return uFloor * (.72 + .3 * noise(p * 9.) + .22 * noise(p * 70.)); // grass
  if (uFloorKind < 3.5) return uFloor * (.93 + .09 * noise(p * 6.)); // snow, sand
  if (uFloorKind > 4.5) { float a = noise(p * 3.), b = noise(p * 11.), c = noise(p * 60.); return uFloor * (.5 + .34 * a + .4 * b * b + .28 * c); } // dust
  float w = noise(vec3(p.x * 1.6, 0, p.z * 3.2) * 2.) ; return uFloor * (.8 + .3 * w); // water
}


#ifdef FAST
float ROUGH, COAT, METAL;
vec3 shadeQuick(vec3 d, vec3 n, float lit, float open, float seen, bool ground) {
  bool onFloor = seen < 0.; float t = abs(seen);
  if (hitMatter > 7.5) return hitColor * 1.2;
  vec3 r = reflect(d, n), light = uSunColor * max(dot(n, uSun), 0.) * lit * 2.1 + mix(uLow, uSky, .5 + .5 * n.y) * open * .95, c = hitColor * light * (1. - METAL), back = sky(r);
  float f = pow(1. - max(dot(-d, n), 0.), 5.);
  if (METAL > 0.) c += mix(hitColor, vec3(1), f) * (back * mix(.45, 1., open) + light * .22);
  else if (COAT > .03) c += back * (COAT + .5 * f) * open;
  if (hitMatter > 2.5 && hitMatter < 3.5) c = mix(background(d) * hitColor, back, .12 + .7 * f);
  if (onFloor && uFloorKind == 4.) c = mix(c, back, .25 + .6 * f);
  return onFloor ? mix(c, farAway(d), smoothstep(6., 20., t)) : c;
}
#endif

#ifdef FAST
const int STEPS = 260;
#else
const int STEPS = 900;
#endif
const int MARCH = 0, COLOR = 5, SHADE = 6, OPEN = 7; // 1 to 4: the slope, measured at four points around the hit

vec3 follow(vec3 o, vec3 d) {
  vec3 sum = vec3(0), k = vec3(1), p = o, n = vec3(0, 1, 0), slope = vec3(0), sun = vec3(0), from = o, way = d;
  float inside = 1., t = 0., far = 0., most = 60., soft = 1., open = 1., seen = 0., rough, coat, metal;
  int step = MARCH, hop = 0; bool launch = true, ground = false;
  for (int i = 0; i < STEPS; i++) {
    if (launch) {
      launch = false; from = step == MARCH ? o : p + n * .004; way = step == MARCH ? d : sun;
      t = step == MARCH ? 0. : .012; most = step == MARCH ? 60. : 14.; ground = false; near = uvec4(0); far = 0.;
      if (step == MARCH && uFloorKind > 0. && way.y < 0. && inside > 0.) { float f = -from.y / way.y; if (f > 0. && f < most) { most = f; ground = true; } }
      for (int g = 0; g < uCount.x; g++) {
        vec4 b = number(1 + g * 2 + 1); vec3 q = from - b.xyz; float m = dot(q, way), c = dot(q, q) - b.w * b.w;
        if (c < 0. || (m < 0. && m * m > c)) { near[g >> 5] |= 1u << uint(g & 31); far = max(far, b.w - m); }
      }
      far = min(far, most);
    }
    vec3 tap = step == 1 ? vec3(1, -1, -1) : step == 2 ? vec3(-1, -1, 1) : step == 3 ? vec3(-1, 1, -1) : vec3(1);
    float s = 1e9;
    if (step == MARCH || step == SHADE) { if (t < far) s = solid(from + way * t, false); }
    else s = solid(step == COLOR ? p : step >= OPEN ? p + n * float(step - OPEN + 1) * .07 : p + tap * .0009, step == COLOR);

    if (step == MARCH) {
      s *= inside;
      if (s >= .0006 + .0004 * t) {
        t += s * .92;
        if (t < far) continue;
        if (!ground) { sum += k * (hop == 0 ? background(way) : sky(way)); break; }
        t = most; p = from + way * most; n = vec3(0, 1, 0); hitColor = floorColor(p); hitMatter = 0.;
#ifndef FAST
        if (hop == 0 && t > 6.) { float fog = smoothstep(6., 22., t); sum += k * fog * farAway(d); k *= 1. - fog; if (fog > .995) break; }
#endif
      } else { p = from + way * t; slope = vec3(0); ground = false; step = 1; continue; }
    } else if (step < COLOR) { slope += tap * s; step++; continue; }
    else if (step == SHADE) {
#ifdef FAST
      soft = min(soft, 9. * s / t);
      if (soft > .01) { t += clamp(s, .02, .4); if (t < min(far, 9.)) continue; } else soft = 0.;
      soft = soft * soft * (3. - 2. * soft); return shadeQuick(d, n, soft, open, seen, ground);
#else
      if (s >= .0008) { t += max(s, .004); if (t < far) continue; sum += k * hitColor * uSunColor * 2.1 * soft; }
      k *= hitColor; o = p + n * .003; d = around(n); step = MARCH; launch = true; hop++;
      if (hop > 6) break;
      if (hop > 2) { float stay = max(k.r, max(k.g, k.b)); if (chance() > stay) break; k /= max(stay, .05); }
      continue;
#endif
    }
#ifdef FAST
    else if (step >= OPEN) {
      float r = float(step - OPEN + 1) * .07; open -= max(r - s, 0.) * 2.1 / float(step - OPEN + 1);
      if (step < OPEN + 2) { step++; continue; }
      open = clamp(open, .15, 1.); sun = uSun; soft = 1.; step = SHADE; launch = true;
      if (dot(n, uSun) <= 0.) return shadeQuick(d, n, 0., open, seen, ground);
      continue;
    }
#endif

    // The colour of the place is known: what does the light do there?
    bool floorHere = ground && step == MARCH;
    if (!floorHere) { n = normalize(slope) * inside; touch(p, n, rough, coat, metal); }
    else { rough = .9; coat = 0.; metal = 0.; }
#ifdef FAST
    seen = floorHere ? -t : t; near = uvec4(0xffffffffu); step = OPEN; ROUGH = rough; COAT = coat; METAL = metal; continue;
#else
    if (floorHere && uFloorKind == 4.) { coat = .03; rough = .16; n = normalize(n + (vec3(noise(p * 11.), .5, noise(p * 11. + 9.)) - .5) * .12); }
    int m = int(hitMatter + .5);
    if (m == 8) { sum += k * hitColor * (hop == 0 ? 1.25 : 4.); break; }
    if (dot(n, d) > 0. && m != 3) n = normalize(n - 1.05 * dot(n, d) * d);
    float f0 = max(coat, .04), f = f0 + (1. - f0) * pow(1. - clamp(dot(-d, n), 0., 1.), 5.);
    vec3 next = vec3(0);
    if (m == 3) {
      if (inside < 0.) k *= exp(-(1. - hitColor) * t * 3.2);
      vec3 q = refract(d, n, inside > 0. ? 1. / 1.45 : 1.45);
      if (q == vec3(0) || chance() < f) { next = reflect(d, n); o = p + n * .004; } else { next = q; o = p - n * .006; inside = -inside; }
    } else if (metal > 0. || (coat > 0. && chance() < f)) {
      next = blur(reflect(d, n), rough); if (dot(next, n) <= 0.) next = reflect(d, n);
      if (metal > 0.) k *= mix(hitColor, vec3(1), f * .6);
      o = p + n * .003;
    }
    if (next != vec3(0)) { d = next; step = MARCH; launch = true; if (++hop > 6) break; continue; }
    // A soft surface: ask if the sun reaches it, then leave in a direction by chance.
    sun = normalize(uSun + uSunWide * (vec3(chance(), chance(), chance()) * 2. - 1.)); soft = dot(n, sun);
    if (m == 4) soft = soft * .75 + .25; // light goes a little way through fur
    soft = max(soft, 0.); step = SHADE; launch = true;
#endif
  }
  return min(sum, vec3(9));
}

void main() {
  vec2 px = gl_FragCoord.xy; seed = uint(px.x) * 1973u + uint(px.y) * 9277u + uint(uRound) * 26699u + 1u; chance();
#ifdef FAST
  vec2 u = (px - .5 * uSize) / uSize.y;
  color = vec4(follow(uEye, normalize(uFront * uLens + uRight * u.x + uUp * u.y)), 1);
#else
  vec2 u = (px + vec2(chance(), chance()) - .5 - .5 * uSize) / uSize.y;
  vec3 c = follow(uEye, normalize(uFront * uLens + uRight * u.x + uUp * u.y)); if (any(isnan(c)) || any(isinf(c))) c = vec3(0);
  color = (uRound > 0 ? texelFetch(uBefore, ivec2(px), 0) : vec4(0)) + vec4(c, 1);
#endif
}`;

const SHOW = `#version 300 es
precision highp float; uniform sampler2D uPicture; uniform vec2 uOut; uniform float uBright, uGrain; out vec4 color;
vec3 film(vec3 x) { x *= .62; return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
vec3 seen(ivec2 q) { vec4 p = texelFetch(uPicture, clamp(q, ivec2(0), ivec2(uOut) - 1), 0); return sqrt(film(p.rgb / max(p.a, 1.) * uBright)); }
// Fewer grains without losing the edges: a place is mixed with the places around it whose surroundings look the same.
// uGrain says how much of a difference is only chance. It goes down with every round, and the filter with it.
vec3 calm(ivec2 at) {
  vec3 mine[9], sum = vec3(0); float all = 0.;
  for (int i = 0; i < 9; i++) mine[i] = seen(at + ivec2(i % 3 - 1, i / 3 - 1));
  for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) {
    ivec2 to = at + ivec2(x, y) * (abs(x) + abs(y) > 3 ? 2 : 1); float d = 0.; vec3 middle = vec3(0);
    for (int i = 0; i < 9; i++) { vec3 c = seen(to + ivec2(i % 3 - 1, i / 3 - 1)), e = c - mine[i]; d += dot(e, e); if (i == 4) middle = c; }
    float w = exp(-max(d / 27. - uGrain * 2., 0.) / (uGrain * .6)); sum += w * middle; all += w;
  }
  return sum / all;
}
void main() {
  vec2 at = gl_FragCoord.xy / uOut; vec3 c;
  if (uGrain > 0.) { c = calm(ivec2(gl_FragCoord.xy)); c *= c; }
  else { vec4 p = texture(uPicture, at); c = film(p.rgb / max(p.a, 1.) * uBright); }
  c *= 1. - .16 * dot(at - .5, at - .5) * 2.;
  c = mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c));
  color = vec4(c + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255., 1);
}`;

const minus = (a, b) => a.map((v, i) => v - b[i]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };

/** Throws an Error with `kind` 'card' when the browser cannot draw. */
export class Drawing {
  constructor(canvas, { onState = () => {} } = {}) {
    this.canvas = canvas;
    this.onState = onState;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!gl) throw Object.assign(new Error('WebGL2 is not there'), { kind: 'card' });
    this.gl = gl;
    this.real = !!gl.getExtension('EXT_color_buffer_float'); // without it: only the quick picture
    gl.getExtension('OES_texture_float_linear');
    this.later = gl.getExtension('KHR_parallel_shader_compile');
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.stop(); this.lost = true; this.onState('lost'); });
    // Two programs from one text: the quick one is small and ready first.
    this.fastTrace = this.#program(`#version 300 es\n#define FAST\n${TRACE}`);
    this.trace = this.real ? this.#program(`#version 300 es\n${TRACE}`) : null;
    this.show = this.#program(SHOW);
    this.#noise();
    this.camera = { turn: 0.55, tilt: 0.24, far: 5, look: [0, 0.8, 0], lens: 2.1 };
    this.size = [0, 0];
    this.least = 1e9; // ms until the card answers when it has nothing to do
    this.tries = 0;
    this.tile = 1 / 8; // the share of the picture drawn in one go: it follows the speed of the card
    this.scale = 1;
    this.rounds = 160;
  }

  // The same cube every time: a picture can be made again.
  #noise() {
    const { gl } = this, data = new Uint8Array(32 ** 3);
    let x = 0x2545f491;
    for (let i = 0; i < data.length; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; data[i] = x & 255; }
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_3D, gl.createTexture());
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, 32, 32, 32, 0, gl.RED, gl.UNSIGNED_BYTE, data);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR);
    gl.activeTexture(gl.TEXTURE0);
  }

  #program(fragment) {
    const { gl } = this;
    const p = gl.createProgram();
    const parts = [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]].map(([kind, text]) => {
      const s = gl.createShader(kind);
      gl.shaderSource(s, text);
      gl.compileShader(s);
      gl.attachShader(p, s);
      return s;
    });
    gl.linkProgram(p);
    return { p, parts, at: null };
  }

  // The card builds the program in the background: the page is not blocked while it does.
  async ready(list = [this.show, this.fastTrace]) {
    const { gl } = this;
    for (const prog of list) {
      while (this.later && !gl.isContextLost() && !gl.getProgramParameter(prog.p, this.later.COMPLETION_STATUS_KHR)) await new Promise((r) => { setTimeout(r, 30); });
      if (!gl.getProgramParameter(prog.p, gl.LINK_STATUS)) {
        throw Object.assign(new Error(prog.parts.map((s) => gl.getShaderInfoLog(s)).join('\n') || gl.getProgramInfoLog(prog.p) || 'program'), { kind: 'card' });
      }
      prog.at = (name) => { prog.names ??= {}; return (prog.names[name] ??= gl.getUniformLocation(prog.p, name)); };
    }
    // The large one follows: until then the quick picture is all there is.
    if (this.trace && !this.trace.at && !list.includes(this.trace)) this.full = this.ready([this.trace]).then(() => { this.moved = performance.now(); }, (e) => { console.error(e); this.real = false; });
  }

  /** numbers: see solid.rs. set: {sun, sunColor, sky, low, floor, floorKind, lamps, bright, sunWide} */
  scene(numbers, set) {
    const { gl } = this;
    this.set = set;
    this.count = [numbers[0], numbers[1]];
    const rows = Math.ceil(numbers.length / 4 / WIDE);
    const full = new Float32Array(rows * WIDE * 4);
    full.set(numbers);
    this.numbers ??= gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.numbers);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, WIDE, rows, 0, gl.RGBA, gl.FLOAT, full);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    this.again();
  }

  /** Steps back until every point is in the picture. box: [lowest corner, highest corner]. */
  fit(box, look) {
    const c = this.camera, side = Math.max(16, this.size[0]) / Math.max(16, this.size[1]);
    const eye = [Math.sin(c.turn) * Math.cos(c.tilt), Math.sin(c.tilt), Math.cos(c.turn) * Math.cos(c.tilt)];
    const right = unit(cross([0, 1, 0], eye)), up = cross(eye, right), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    c.look = [...look];
    c.far = 1;
    for (let i = 0; i < 8; i++) {
      const v = minus([box[i & 1][0], box[(i >> 1) & 1][1], box[i >> 2][2]], look);
      c.far = Math.max(c.far, dot(v, eye) + (c.lens * Math.max(Math.abs(dot(v, right)) / side, Math.abs(dot(v, up)))) / 0.425);
    }
    this.again();
  }

  resize(w, h) {
    w = Math.max(16, Math.round(w)); h = Math.max(16, Math.round(h));
    if (this.size[0] === w && this.size[1] === h) return;
    this.size = [w, h];
    this.canvas.width = w;
    this.canvas.height = h;
    const { gl } = this;
    for (const b of this.pages ?? []) { gl.deleteTexture(b.t); gl.deleteFramebuffer(b.f); }
    this.pages = this.real ? [0, 1].map(() => this.#page(w, h)) : null;
    this.again();
  }

  #page(w, h) {
    const { gl } = this;
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, w, h);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f, w, h };
  }

  /** Something moved: start over, quick first. */
  again() { this.round = 0; this.row = 0; this.moved = performance.now(); this.fresh = false; }

  start() { if (!this.frame && !this.lost) { const next = () => { this.frame = requestAnimationFrame(next); this.#tick(); }; this.frame = requestAnimationFrame(next); } }
  stop() { cancelAnimationFrame(this.frame); this.frame = 0; }

  #tick() {
    const { gl } = this;
    if (!this.set || !this.pages && this.real) return;
    if (this.wait) { // the card is still busy with the last piece
      const s = gl.clientWaitSync(this.wait, 0, 0);
      if (s === gl.TIMEOUT_EXPIRED) return;
      gl.deleteSync(this.wait);
      this.wait = null;
      const ms = performance.now() - this.sent;
      if (!this.fast) {
        // Even a piece that costs nothing answers a frame or two later. That delay says nothing about the card, so the first
        // pieces are tiny and only measure it.
        this.least = Math.min(this.least, ms);
        if (this.tries < 4) this.tries++;
        else this.tile = Math.min(4, Math.max(1 / 64, this.tile * Math.min(1.7, Math.max(0.4, (performance.now() - this.moved > 1500 ? 50 : 22) / Math.max(ms - this.least, 1)))));
      }
      else if (ms > 55) this.scale = Math.max(0.25, this.scale * 0.75);
      else if (ms < 20) this.scale = Math.min(1, this.scale * 1.1);
    }
    if (this.spin) { this.camera.turn += this.spin * Math.min(0.05, (performance.now() - (this.last ?? 0)) / 1000); this.last = performance.now(); this.fresh = false; this.round = 0; this.row = 0; }
    if (!this.fresh) { this.#quick(); this.fresh = true; return; }
    if (!this.real || !this.trace?.at || this.spin || performance.now() - this.moved < 140 || this.round >= this.rounds) return;
    this.#more();
  }

  #camera(prog, w, h) {
    const { gl } = this, c = this.camera, S = this.set, at = prog.at;
    const back = S.floor.map((v, i) => v * (2.1 * S.sunColor[i] * unit(S.sun)[1] + (S.sky[i] * 0.7 + S.low[i] * 0.3)));
    const eye = [c.look[0] + c.far * Math.sin(c.turn) * Math.cos(c.tilt), Math.max(0.04, c.look[1] + c.far * Math.sin(c.tilt)), c.look[2] + c.far * Math.cos(c.turn) * Math.cos(c.tilt)];
    const front = unit(minus(c.look, eye)), right = unit(cross(front, [0, 1, 0])), up = cross(right, front);
    gl.uniform2f(at('uSize'), w, h);
    gl.uniform2i(at('uCount'), ...this.count);
    for (const [k, v] of Object.entries({ uEye: eye, uRight: right, uUp: up, uFront: front, uSun: unit(S.sun), uSunColor: S.sunColor, uSky: S.sky, uLow: S.low, uFloor: S.floor, uBack: back })) gl.uniform3f(at(k), ...v);
    gl.uniform1f(at('uLens'), c.lens);
    gl.uniform1f(at('uSunWide'), S.sunWide ?? 0.09);
    gl.uniform1f(at('uFade'), S.lamps ?? 1);
    gl.uniform1f(at('uFloorKind'), S.floorKind ?? 1);
    gl.uniform1i(at('uScene'), 0);
    gl.uniform1i(at('uBefore'), 1);
    gl.uniform1i(at('uNoise'), 2);
  }

  #paint(texture, round) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, ...this.size);
    gl.useProgram(this.show.p);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(this.show.at('uPicture'), 1);
    gl.uniform2f(this.show.at('uOut'), ...this.size);
    gl.uniform1f(this.show.at('uBright'), this.set.bright ?? 1);
    gl.uniform1f(this.show.at('uGrain'), round && round < CALM ? GRAIN / round : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.onState('round', round);
  }

  #quick() {
    const { gl } = this;
    const w = Math.max(16, Math.round(this.size[0] * this.scale)), h = Math.max(16, Math.round(this.size[1] * this.scale));
    if (this.small?.w !== w || this.small?.h !== h) {
      if (this.small) { gl.deleteTexture(this.small.t); gl.deleteFramebuffer(this.small.f); }
      const t = gl.createTexture(), f = gl.createFramebuffer();
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, this.real ? gl.RGBA16F : gl.RGBA8, w, h);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      this.small = { t, f, w, h };
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.small.f);
    gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.fastTrace.p);
    this.#bind(null);
    this.#camera(this.fastTrace, w, h);
    gl.uniform1i(this.fastTrace.at('uRound'), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.#paint(this.small.t, 0);
    this.fast = true;
    this.#send();
  }

  #bind(before) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.numbers);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, before);
  }
  #send() { const { gl } = this; this.wait = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); this.sent = performance.now(); }

  // One more ray for a band of the picture. A round is over when every band has had its ray.
  #more() {
    const before = this.round;
    let left = this.tries < 4 ? 1 : Math.max(1, Math.round(this.size[1] * this.tile));
    while (left > 0 && this.round < this.rounds) left -= this.#piece(left);
    // The first rounds are too grainy to show: the quick picture stays until there are a few.
    if (this.round > before && this.round >= 6) this.#paint(this.pages[(this.round + 1) % 2].t, this.round);
    this.fast = false;
    this.#send();
  }
  #piece(most) {
    const { gl } = this, [w, h] = this.size;
    const to = this.pages[this.round % 2], from = this.pages[(this.round + 1) % 2];
    const rows = Math.max(1, Math.min(h - this.row, most));
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.f);
    gl.viewport(0, 0, w, h);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, this.row, w, rows);
    gl.useProgram(this.trace.p);
    this.#bind(from.t);
    this.#camera(this.trace, w, h);
    gl.uniform1i(this.trace.at('uRound'), this.round);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
    this.row += rows;
    if (this.row >= h) { this.row = 0; this.round++; }
    return rows;
  }

  /** Draws `rounds` rounds at once, for a picture in a file or a test. Resolves with a Blob. */
  async picture(w, h, rounds = MAX_ROUNDS, onRound = () => {}) {
    if (rounds) await this.full;
    const size = this.size, was = this.rounds, spin = this.spin;
    this.spin = 0;
    this.stop();
    this.resize(w, h);
    this.again();
    this.rounds = rounds;
    while (this.round < (this.real ? rounds || 1 : 1) && !this.lost) {
      this.moved = -1e9;
      this.#tick();
      if (!this.real && this.fresh) break;
      if (!rounds && this.fresh) break;
      onRound(this.round);
      await new Promise((r) => { setTimeout(r, 0); });
    }
    const blob = await new Promise((r) => { this.canvas.toBlob(r, 'image/png'); });
    this.rounds = was;
    this.spin = spin;
    this.resize(...size);
    this.again();
    this.start();
    return blob;
  }
}
