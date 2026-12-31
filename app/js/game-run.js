// game-run.js: shows a game and lets a person play it: graphics (WebGL2), sound (Web Audio, nothing is a file), keys, touch, gamepad.
// It needs only game-rules.js and the data it is given, so a saved game is these two files, one style and the data in one page.
import { STEP, dice, goals, later, makeWorld, noInput, reached, tryOut } from './game-rules.js';

const fill = (text, ...v) => String(text ?? '').replace(/\{(\d)\}/g, (_, i) => v[i] ?? '');
const drawn = (d, className = '', wave = '') => { const at = (tag, more) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(more)) if (v) n.setAttribute(k, v); return n; }, s = at('svg', { viewBox: '0 0 20 20', 'aria-hidden': 'true', class: className }); s.append(at('path', { d }), ...(wave ? [at('path', { d: wave, class: 'wave' })] : [])); return s; };
const make = (tag, className = '', text = '', ...kids) => { const e = document.createElement(tag); if (className) e.className = className; if (text !== '') e.textContent = text; e.append(...kids); return e; };
const linear = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255].map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); };
const paints = new Map();
const paint = (hex) => { let c = paints.get(hex); if (!c) paints.set(hex, c = linear(hex)); return c; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* ---------- graphics ---------- */

const FLOATS = 20;
const SHARED = `#version 300 es
precision highp float; precision highp sampler2DShadow;
uniform mat4 uView, uLight; uniform vec3 uEye, uSun, uSunColor, uSky, uLow, uFloor; uniform float uTime, uFar; uniform vec4 uLamp; uniform sampler2DShadow uShade;
`;
const POSE = `
layout(location=0) in vec4 aPos; layout(location=1) in vec4 aNor; layout(location=2) in vec4 aCol;
layout(location=3) in vec4 iA; layout(location=4) in vec4 iB; layout(location=5) in vec4 iC; layout(location=6) in vec4 iD; layout(location=7) in vec4 iE;
uniform vec2 uMesh; // size, height
mat3 rx(float a){float s=sin(a),c=cos(a);return mat3(1,0,0,0,c,s,0,-s,c);}
mat3 ry(float a){float s=sin(a),c=cos(a);return mat3(c,0,-s,0,1,0,s,0,c);}
mat3 rz(float a){float s=sin(a),c=cos(a);return mat3(c,s,0,-s,c,0,0,0,1);}
vec3 pose(out mat3 turn){
  vec3 p=aPos.xyz*uMesh.x; float h=uMesh.y, g=iC.w, go=iC.z, w=iC.y;
  if(g>.5&&g<1.5){ // two legs, and arms the other way
    float hip=h*.4, s=sin(w)*sign(p.x)*go; float k=smoothstep(hip+.1,hip-.1,p.y)*smoothstep(.0,.05,abs(p.x));
    float a=s*.75*k; vec2 q=vec2(p.y-hip,p.z); q=vec2(cos(a)*q.x+sin(a)*q.y,cos(a)*q.y-sin(a)*q.x); p.y=mix(p.y,q.x+hip,k); p.z=mix(p.z,q.y,k);
    float arm=smoothstep(.2,.3,abs(p.x))*smoothstep(h*.72,h*.42,p.y)*step(hip,p.y+.06); p.z+=s*.28*arm; p.y+=abs(sin(w))*.05*go;
  } else if(g>1.5&&g<2.5){ // four legs
    float hip=h*.42, s=sin(w*1.25)*sign(p.x)*sign(p.z)*go; float k=smoothstep(hip,hip*.45,p.y); p.z+=s*.3*k*(1.-p.y/max(hip,.01)); p.y+=max(0.,cos(w*1.25)*sign(p.x)*sign(p.z))*.12*k*go; p.y+=abs(sin(w*1.25))*.05*go*(1.-k);
  } else if(g>3.5&&g<4.5){ p.y+=abs(p.x)*sin(iE.w*13.)*.42*smoothstep(.12,.4,abs(p.x)); p.x+=sin(iE.w*7.+p.z*3.)*.05*smoothstep(.1,-.6,p.z);
  } else if(g>4.5&&g<5.5){ float k=smoothstep(.45*h,0.,p.y); p.z+=sin(w*3.2+sign(p.x)*1.5+p.z*7.)*.09*go*k; p.y+=max(0.,cos(w*3.2+sign(p.x)*1.5+p.z*7.))*.07*go*k; }
  turn=ry(iA.w)*rx(iB.w)*rz(iC.x);
  return turn*(p*iB.xyz)+iA.xyz;
}`;
const VERT = SHARED + POSE + `
out vec3 vPos, vNor, vCol, vOwn; out vec4 vMore; flat out float vMat;
void main(){ mat3 t; vec3 p=pose(t); vPos=p; vNor=normalize(t*(aNor.xyz/max(iB.xyz,vec3(.001)))); vec3 c=aCol.rgb*aCol.rgb; vCol=mix(c,iD.rgb,iD.a); vMat=floor(aCol.a*255.+.5); vMore=vec4(iE.x,iE.y,p.y-iA.y,iD.a); vOwn=aPos.xyz*uMesh.x; gl_Position=uView*vec4(p,1.); }`;
const LIGHT = `
float shade(vec3 p,float ndl){ vec4 q=uLight*vec4(p,1.); vec3 s=q.xyz/q.w*.5+.5; if(any(lessThan(s,vec3(0.)))||any(greaterThan(s,vec3(1.)))) return 1.; float b=mix(.0042,.0012,ndl); float t=1./float(textureSize(uShade,0).x), a=0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) a+=texture(uShade,vec3(s.xy+vec2(x,y)*t*1.2,s.z-b)); a/=9.; vec2 e=smoothstep(vec2(.5),vec2(.44),abs(s.xy-.5)); return mix(1.,a,e.x*e.y); }
vec3 air(vec3 d){ float k=clamp(d.y,0.,1.); vec3 c=mix(uLow,uSky,1.-pow(1.-k,2.2)); return c; }
vec3 fog(vec3 c,vec3 p){ float d=length(p-uEye); return mix(c,uLow*.92,smoothstep(uFar*.5,uFar,d)); }
vec3 lamp(vec3 p,vec3 n){ vec3 d=uLamp.xyz-p; float l=length(d); return vec3(1.,.72,.42)*uLamp.w*(max(dot(n,d/max(l,.01)),0.)*.8+.2)/(1.+l*l*.11); }
vec3 tone(vec3 c){ c*=1.06; c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.1); c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); return pow(clamp(c,0.,1.),vec3(1./2.2)); }
`;
const FRAG = SHARED + LIGHT + `
in vec3 vPos, vNor, vCol, vOwn; in vec4 vMore; flat in float vMat; out vec4 o;
void main(){
  vec3 n=normalize(vNor), v=normalize(uEye-vPos); vec3 c=vCol; float ndl=max(dot(n,uSun),0.), s=ndl>0.?shade(vPos+n*.03,ndl):0.;
  if(vMat==6.) c*=.86+.22*sin(vOwn.y*34.+sin(vOwn.x*9.)*2.+vOwn.z*6.); else if(vMat==9.){ vec3 w=vPos*vec3(1.7,2.6,1.7); float a=sin(w.x*1.3+sin(w.z*2.1+w.y)*1.4)*sin(w.z*1.7+sin(w.x*1.9-w.y)*1.3), b=sin(w.x*6.1+w.y*4.)*sin(w.z*5.3-w.y*5.1); c*=.95+.09*a+.06*b; } else if(vMat==7.) c*=.9+.16*sin(vOwn.x*13.+sin(vOwn.y*17.)*1.6)*sin(vOwn.z*15.+vOwn.y*5.);
  float up=n.y*.5+.5, low=mix(.62,1.,smoothstep(-.02,.42,vMore.z));
  vec3 amb=mix(uFloor*.42+uLow*.12,mix(uLow,uSky,.45)*.62+.07,up)*low;
  amb+=lamp(vPos,n); vec3 r=c*(amb+uSunColor*ndl*s*1.22);
  float f=pow(1.-max(dot(n,v),0.),4.); vec3 h=normalize(v+uSun); float nh=max(dot(n,h),0.); vec3 m=reflect(-v,n);
  if(vMat==2.){ vec3 e=mix(uFloor*.6,air(m)*1.25,smoothstep(-.15,.25,m.y)); r=c*(e*.95+amb*.25+uSunColor*ndl*s*.3)+mix(c,vec3(1.),.4)*uSunColor*pow(nh,60.)*s*1.6; }
  else if(vMat==1.||vMat==3.){ r+=uSunColor*pow(nh,70.)*s*.55+air(m)*(.05+f*.4); if(vMat==3.) r=mix(r,air(m),.28)+c*.08; }
  else if(vMat==4.||vMat==5.) r+=c*(f*.5)*(uSky*.6+uSunColor*.35*s+.1); else r+=air(m)*f*.12;
  if(vMat==8.) r=c*1.35+r*.2;
  r+=vCol*vMore.y*1.1; r=mix(r,vec3(1.,.96,.9)*1.5,clamp(vMore.x,0.,1.)*.75);
  o=vec4(tone(fog(r,vPos)),1.);
}`;
const SHADOW_VERT = SHARED + POSE + 'void main(){ mat3 t; gl_Position=uLight*vec4(pose(t),1.); }';
const SHADOW_FRAG = '#version 300 es\nprecision lowp float; void main(){}';
const FLOOR_VERT = SHARED + 'layout(location=0) in vec2 p; uniform vec4 uGround; out vec3 vPos; void main(){ vPos=vec3(p.x*uFar*1.05+uGround.x,uGround.y,p.y*uFar*1.05+uGround.z); gl_Position=uView*vec4(vPos,1.); }';
const FLOOR_FRAG = SHARED + LIGHT + `
in vec3 vPos; uniform float uKind, uWay; out vec4 o;
float hash(vec2 p){ uvec2 q=uvec2(ivec2(floor(p))); uint h=q.x*1597334677u^q.y*3812015801u; h=(h^(h>>16))*2246822519u; h^=h>>13; return float(h&0xffffffu)/16777215.; }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y); }
void main(){
  vec2 q=vec2(vPos.x,vPos.z-uWay); vec3 c=uFloor, n=vec3(0,1,0), v=normalize(uEye-vPos); float d=length(vPos-uEye), near=smoothstep(60.,8.,d);
  float a=noise(q*.12)*.55+noise(q*.47)*.3+noise(q*1.3)*.15, b=noise(q*5.3)*.6+noise(q*13.)*.4;
  if(uKind==4.){ float t=uTime; vec2 w=vec2(noise(q*.8+vec2(t*.7,t*.3))-noise(q*.8+vec2(t*.7+.35,t*.3)),noise(q*.8+vec2(t*.2,t*.8))-noise(q*.8+vec2(t*.2,t*.8+.35))); n=normalize(vec3(w.x*near*1.6,1.,w.y*near*1.6)); vec3 m=reflect(-v,n); m.y=abs(m.y); float f=.06+.94*pow(1.-max(dot(n,v),0.),5.); c=mix(uFloor*(.8+a*.5),air(m),f*.85)+uSunColor*pow(max(dot(n,normalize(v+uSun)),0.),240.)*1.2; c*=.62+.38*shade(vPos,1.); o=vec4(tone(fog(c,vPos)),1.); return; }
  c*=.74+a*.5; if(uKind==2.) c=mix(c,c*vec3(1.13,1.04,.74),smoothstep(.45,.8,noise(q*.21+7.)*.7+noise(q*.8)*.3))*(1.+(b-.5)*.34*near); else if(uKind==3.) c*=1.+(noise(q*vec2(.6,2.2))-.5)*.1*near+(b-.5)*.05*near;
  else if(uKind==5.){ vec2 g=q*.19, i=floor(g); float k=1.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 e=i+vec2(x,y); vec2 m=e+.2+.6*vec2(hash(e),hash(e+9.)); float r=.12+.3*hash(e+4.)*hash(e+2.), l=length(g-m)/r; if(l<1.35){ k*=mix(.72,1.,smoothstep(.2,.9,l)); k*=1.+.28*smoothstep(.22,.0,abs(l-1.05)); } } c*=mix(1.,k,smoothstep(90.,20.,d))*(1.+(b-.5)*.22*near); }
  else if(uKind==6.){ vec2 g=q/vec2(2.1,1.4); g.x+=mod(floor(g.y),2.)*.5; vec2 i=floor(g), f=abs(fract(g)-.5); float e=max(smoothstep(.465,.49,f.x),smoothstep(.45,.485,f.y)); c*=(.86+.26*hash(i))*mix(1.,.62,e*near)*(1.+(b-.5)*.2*near); }
  float s=shade(vPos,max(uSun.y,.1)); vec3 r=c*(mix(uLow,uSky,.5)*.56+.07+lamp(vPos,vec3(0,1,0))+uSunColor*uSun.y*s*1.2);
  o=vec4(tone(fog(r,vPos)),1.);
}`;
const SKY_VERT = '#version 300 es\nlayout(location=0) in vec2 p; out vec2 q; void main(){ q=p; gl_Position=vec4(p,.99999,1.); }';
const SKY_FRAG = SHARED + LIGHT + `
in vec2 q; uniform mat4 uBack; uniform float uStars, uWay; out vec4 o;
float hash(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float hash2(vec2 p){ return hash(vec3(p,1.)); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash2(i),hash2(i+vec2(1,0)),f.x),mix(hash2(i+vec2(0,1)),hash2(i+1.),f.x),f.y); }
void main(){ vec4 w=uBack*vec4(q,1.,1.); vec3 d=normalize(w.xyz/w.w-uEye), c=air(vec3(d.x,max(d.y,0.),d.z)); if(uStars>1.5) c=mix(uLow,uSky,abs(d.y));
  float s=max(dot(d,uSun),0.); c+=uSunColor*(pow(s,900.)*4.+pow(s,24.)*.1);
  if(uStars>.5){ vec3 g=d*150.,i=floor(g); float h=hash(i); if(h>.988&&(d.y>-.02||uStars>1.5)) c+=vec3(1.,.96,.9)*smoothstep(.45,.0,length(fract(g)-.5))*(h-.988)*110.*(.7+.3*sin(uTime*2.+h*900.)); if(uStars>1.5){ float n=noise(d.xy*3.+d.z*2.)*noise(d.zy*5.-d.x); n=n*n; c+=vec3(.2,.06,.3)*n*1.3*(.5+noise(d.xy*9.+d.z*4.))+vec3(.01,.06,.12)*noise(d.xz*3.+d.y*2.)*.5; } }
  else if(d.y>.02){ vec2 p=d.xz/(d.y+.12)*1.1+uTime*.006; float n=noise(p)*.55+noise(p*2.3)*.28+noise(p*5.1)*.17; c=mix(c,mix(uLow,vec3(1.),.6)*(.75+.35*uSunColor),smoothstep(.52,.82,n)*smoothstep(.02,.22,d.y)*.75); }
  o=vec4(tone(c),1.); }`;
const POST_FRAG = `#version 300 es
precision highp float; in vec2 q; uniform sampler2D uPic, uDeep; uniform vec2 uSize; uniform float uStyle, uNear, uFarZ; out vec4 o;
float bayer(ivec2 p){ int m=0; for(int i=0;i<3;i++){ int x=(p.x>>i)&1,y=(p.y>>i)&1; m=m*4+((x^y)*2+y); } return (float(m)+.5)/64.; }
float z(vec2 u){ float d=texture(uDeep,u).r*2.-1.; return 2.*uNear*uFarZ/(uFarZ+uNear-d*(uFarZ-uNear)); }
void main(){ vec2 u=q*.5+.5; ivec2 p=ivec2(u*uSize); vec2 at=(vec2(p)+.5)/uSize, t=1./uSize; vec3 c=texture(uPic,at).rgb; float d=z(at);
  float e=max(max(z(at+vec2(t.x,0.)),z(at-vec2(t.x,0.))),max(z(at+vec2(0.,t.y)),z(at-vec2(0.,t.y))))-d; float edge=smoothstep(.06,.16,e/max(d,1.))*step(d,uFarZ*.28);
  float b=bayer(p);
  if(uStyle<1.5){ c*=1.-edge*.62; float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,1.22); c=floor(c*9.+.25+b*.5)/9.; o=vec4(c,1.); }
  else { float l=dot(c,vec3(.32,.56,.12)); l=pow(smoothstep(.2,.95,l),1.5); l=mix(l,l>.42?0.:1.,edge*.9); o=vec4(l>b*.96+.02?vec3(.957,.937,.894):vec3(.067,.059,.055),1.); } }`;

const look = (e, a) => { const f = norm(sub(e, a)), r = norm(cross([0, 1, 0], f)), u = cross(f, r); return [r[0], u[0], f[0], 0, r[1], u[1], f[1], 0, r[2], u[2], f[2], 0, -dot(r, e), -dot(u, e), -dot(f, e), 1]; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const times = (a, b) => { const o = new Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) o[i * 4 + j] = a[j] * b[i * 4] + a[4 + j] * b[i * 4 + 1] + a[8 + j] * b[i * 4 + 2] + a[12 + j] * b[i * 4 + 3]; return o; };
const lens = (fov, aspect, n, f) => { const t = 1 / Math.tan(fov / 2); return [t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]; };
const box3 = (w, n, f) => [1 / w, 0, 0, 0, 0, 1 / w, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1];
function invert(m) { const o = new Array(16), a = m; const s = [a[0] * a[5] - a[4] * a[1], a[0] * a[6] - a[4] * a[2], a[0] * a[7] - a[4] * a[3], a[1] * a[6] - a[5] * a[2], a[1] * a[7] - a[5] * a[3], a[2] * a[7] - a[6] * a[3]], c = [a[8] * a[13] - a[12] * a[9], a[8] * a[14] - a[12] * a[10], a[8] * a[15] - a[12] * a[11], a[9] * a[14] - a[13] * a[10], a[9] * a[15] - a[13] * a[11], a[10] * a[15] - a[14] * a[11]], d = 1 / (s[0] * c[5] - s[1] * c[4] + s[2] * c[3] + s[3] * c[2] - s[4] * c[1] + s[5] * c[0]);
  o[0] = (a[5] * c[5] - a[6] * c[4] + a[7] * c[3]) * d; o[1] = (-a[1] * c[5] + a[2] * c[4] - a[3] * c[3]) * d; o[2] = (a[13] * s[5] - a[14] * s[4] + a[15] * s[3]) * d; o[3] = (-a[9] * s[5] + a[10] * s[4] - a[11] * s[3]) * d; o[4] = (-a[4] * c[5] + a[6] * c[2] - a[7] * c[1]) * d; o[5] = (a[0] * c[5] - a[2] * c[2] + a[3] * c[1]) * d; o[6] = (-a[12] * s[5] + a[14] * s[2] - a[15] * s[1]) * d; o[7] = (a[8] * s[5] - a[10] * s[2] + a[11] * s[1]) * d; o[8] = (a[4] * c[4] - a[5] * c[2] + a[7] * c[0]) * d; o[9] = (-a[0] * c[4] + a[1] * c[2] - a[3] * c[0]) * d; o[10] = (a[12] * s[4] - a[13] * s[2] + a[15] * s[0]) * d; o[11] = (-a[8] * s[4] + a[9] * s[2] - a[11] * s[0]) * d; o[12] = (-a[4] * c[3] + a[5] * c[1] - a[6] * c[0]) * d; o[13] = (a[0] * c[3] - a[1] * c[1] + a[2] * c[0]) * d; o[14] = (-a[12] * s[3] + a[13] * s[1] - a[14] * s[0]) * d; o[15] = (a[8] * s[3] - a[9] * s[1] + a[10] * s[0]) * d; return o; }

/* The few shapes that are not things: made of triangles right here. */
class Solid {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; }
  face(pts, color = [1, 1, 1], normals = null) { const k = this.p.length, n = normals ? null : norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]))); pts.forEach((p, j) => { this.p.push(p); this.n.push(normals ? normals[j] : n); this.c.push(color); }); for (let j = 2; j < pts.length; j++) this.i.push(k, k + j - 1, k + j); return this; }
  box([x, y, z], [a, b, c], color) { const P = (i, j, k) => [x + i * a, y + j * b, z + k * c]; for (const [u, v, w, q] of [[P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1)], [P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1)], [P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1)], [P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1)], [P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)], [P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1)]]) this.face([u, v, w, q], color); return this; }
  pack(matter = 0) { const size = Math.max(...this.p.flat().map(Math.abs)), h = Math.max(...this.p.map((p) => p[1])); return { size, h, ...weave(this.p.flat(), this.n.flat(), this.c.flat(), this.p.map(() => matter), size), idx: new Uint16Array(this.i) }; }
}
/** 16 bytes for a point: place, direction, colour and matter. */
export function weave(pos, nor, col, mat, size) {
  const n = pos.length / 3, data = new ArrayBuffer(n * 16), s = new Int16Array(data), b = new Int8Array(data), u = new Uint8Array(data);
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { s[i * 8 + k] = Math.round((pos[i * 3 + k] / size) * 32767); b[i * 16 + 8 + k] = Math.round(nor[i * 3 + k] * 127); u[i * 16 + 12 + k] = Math.round(Math.sqrt(clamp(col[i * 3 + k], 0, 1)) * 255); } u[i * 16 + 15] = mat[i]; }
  return { data: u };
}
function shapes() {
  const o = {}, ball = new Solid(), g = (1 + Math.sqrt(5)) / 2;
  let v = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]].map(norm), f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]].map((t) => t.map((i) => v[i]));
  for (let i = 0; i < 2; i++) f = f.flatMap(([a, b, c]) => { const m = (p, q) => norm(p.map((x, i) => x + q[i])), ab = m(a, b), bc = m(b, c), ca = m(c, a); return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]; });
  for (const t of f) ball.face(t, [1, 1, 1], t); o['*ball'] = ball.pack();
  o['*box'] = new Solid().box([0, 0, 0], [0.5, 0.5, 0.5]).pack(9);
  const gem = new Solid(); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.2832, b = ((i + 1) / 6) * 6.2832, A = [Math.sin(a) * 0.42, 0.62, Math.cos(a) * 0.42], B = [Math.sin(b) * 0.42, 0.62, Math.cos(b) * 0.42]; gem.face([A, B, [0, 1.05, 0]], [1, 1, 1]); gem.face([B, A, [0, 0, 0]], [0.8, 0.8, 0.8]); } o['*gem'] = gem.pack();
  const arrow = new Solid(); arrow.face([[0, 0.05, 0.6], [0.55, 0.05, -0.1], [0.28, 0.05, -0.1]]).face([[0, 0.05, 0.6], [0.28, 0.05, -0.1], [0, 0.05, 0.22]]).face([[0, 0.05, 0.6], [0, 0.05, 0.22], [-0.28, 0.05, -0.1]]).face([[0, 0.05, 0.6], [-0.28, 0.05, -0.1], [-0.55, 0.05, -0.1]]); o['*arrow'] = arrow.pack();
  const ring = new Solid(); for (let i = 0; i < 28; i++) { const a = (i / 28) * 6.2832, b = ((i + 1) / 28) * 6.2832, q = (t, r) => [Math.sin(t) * r, Math.cos(t) * r, 0]; ring.face([q(a, 1), q(a, 1.09), q(b, 1.09), q(b, 1)]); ring.face([q(b, 1), q(b, 1.09), q(a, 1.09), q(a, 1)]); } o['*ring'] = ring.pack();
  const gate = new Solid(), W = [0.9, 0.88, 0.82], K = [0.012, 0.011, 0.01], R = [0.64, 0.06, 0.03]; for (const s of [-1, 1]) { gate.box([s * 6.3, 3, 0], [0.16, 3, 0.16], R); gate.box([s * 6.3, 0.15, 0], [0.35, 0.15, 0.35], K); } for (let i = 0; i < 24; i++) for (let j = 0; j < 2; j++) gate.box([-6.04 + i * 0.525, 5.4 + j * 0.5, 0], [0.2625, 0.25, 0.09], (i + j) % 2 ? W : K); o['*gate'] = gate.pack();
  const tuft = new Solid(); for (let i = 0; i < 6; i++) { const a = i * 1.05, x = Math.sin(a) * 0.09, z = Math.cos(a) * 0.09, l = 0.1 + (i % 3) * 0.05, w = 0.03, t = [x + Math.sin(a) * 0.14, 0.24 + l, z + Math.cos(a) * 0.14], p = [x - Math.cos(a) * w, 0, z + Math.sin(a) * w], q = [x + Math.cos(a) * w, 0, z - Math.sin(a) * w], up = [[0, 1, 0], [0, 1, 0], [0, 1, 0]]; tuft.face([p, q, t], [1, 1, 1], up); tuft.face([q, p, t], [1, 1, 1], up); } o['*tuft'] = tuft.pack();
  return o;
}

class Screen {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl');
    this.canvas = canvas; this.scale = 1; this.meshes = new Map(); this.lists = new Map(); this.away = new Map(); // away: too far for a shadow
    this.main = this.program(VERT, FRAG); this.dark = this.program(SHADOW_VERT, SHADOW_FRAG); this.floor = this.program(FLOOR_VERT, FLOOR_FRAG); this.sky = this.program(SKY_VERT, SKY_FRAG); this.post = this.program(SKY_VERT, POST_FRAG);
    this.quad = gl.createVertexArray(); gl.bindVertexArray(this.quad); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const small = Math.min(innerWidth, innerHeight) < 560; this.shadeSize = small ? 1024 : 2048;
    this.shade = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.shade); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, this.shadeSize, this.shadeSize);
    for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.shadeTo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadeTo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shade, 0); gl.drawBuffers([gl.NONE]); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    for (const [k, m] of Object.entries(shapes())) this.add(k, m);
  }
  program(v, f) {
    const { gl } = this, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(p, o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(o)); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const at = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const { name } = gl.getActiveUniform(p, i); at[name] = gl.getUniformLocation(p, name); }
    return { p, at };
  }
  add(key, { data, idx, size, h }) {
    const { gl } = this, vao = gl.createVertexArray(); this.drop(key); gl.bindVertexArray(vao);
    const vb = gl.createBuffer(), ib = gl.createBuffer(), xb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 4, gl.SHORT, true, 16, 0); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 16, 8); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 16, 12); for (let i = 0; i < 3; i++) gl.enableVertexAttribArray(i);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, xb); for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(3 + i); gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, FLOATS * 4, i * 16); gl.vertexAttribDivisor(3 + i, 1); }
    this.meshes.set(key, { vao, vb, ib, xb, n: idx.length, type: idx instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, size, h, room: 0 });
  }
  drop(key) { const m = this.meshes.get(key), { gl } = this; if (!m) return; gl.deleteVertexArray(m.vao); for (const b of [m.vb, m.ib, m.xb]) gl.deleteBuffer(b); this.meshes.delete(key); }
  clear() { for (const l of this.lists.values()) l.n = 0; for (const l of this.away.values()) l.n = 0; }
  put(key, x, y, z, yaw, sx, sy, sz, pitch, roll, walk, go, gait, tint, mix, flash, glow, t, away = false) {
    const to = away ? this.away : this.lists; let l = to.get(key); if (!l) to.set(key, l = { a: new Float32Array(FLOATS * 16), n: 0 });
    if ((l.n + 1) * FLOATS > l.a.length) { const a = new Float32Array(l.a.length * 2); a.set(l.a); l.a = a; }
    const a = l.a; let i = l.n++ * FLOATS; a[i++] = x; a[i++] = y; a[i++] = z; a[i++] = yaw; a[i++] = sx; a[i++] = sy; a[i++] = sz; a[i++] = pitch; a[i++] = roll; a[i++] = walk; a[i++] = go; a[i++] = gait; a[i++] = tint[0]; a[i++] = tint[1]; a[i++] = tint[2]; a[i++] = mix; a[i++] = flash; a[i++] = glow; a[i++] = 0; a[i] = t;
  }
  fit(style) {
    const c = this.canvas, r = c.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2), k = Math.min(dpr, Math.sqrt(2_300_000 / Math.max(1, r.width * r.height))) * this.scale, w = Math.max(2, Math.round(r.width * k)), h = Math.max(2, Math.round(r.height * k));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    this.aspect = w / h; this.style = style;
    if (style === 'clean') return;
    // Real pixels: a small picture, shown large.
    const small = style === 'pixel' ? 230 : 300, s = Math.max(1, Math.round(Math.min(w, h) / small)), lw = Math.ceil(w / s), lh = Math.ceil(h / s);
    if (this.low?.w === lw && this.low.h === lh) return;
    const { gl } = this; if (this.low) { gl.deleteTexture(this.low.pic); gl.deleteTexture(this.low.deep); gl.deleteFramebuffer(this.low.to); }
    const tex = (f) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, f, lw, lh); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); return t; };
    const pic = tex(gl.RGBA8), deep = tex(gl.DEPTH_COMPONENT24), to = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pic, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, deep, 0); this.low = { w: lw, h: lh, pic, deep, to };
  }
  show({ eye, at, fov, up = 0, air, far, focus, reach, ground, way, stars, time, lamp }) {
    const { gl } = this, view = times(lens((fov * Math.PI) / 180, this.aspect, 0.15, far * 1.6), look(eye, at)), sun = norm(air.sun);
    const mid = focus.map((v) => Math.round(v * 4) / 4), light = times(box3(reach, 1, 140), look([mid[0] + sun[0] * 60, mid[1] + sun[1] * 60, mid[2] + sun[2] * 60], mid));
    if (up) for (let i = 0; i < 4; i++) view[i * 4 + 1] += up * view[i * 4 + 3];
    this.view = view;
    // First those with a shadow, then the far ones, in one list: the shadow pass stops where the first end.
    for (const [k, f] of this.away) if (f.n) { let l = this.lists.get(k); if (!l) this.lists.set(k, l = { a: new Float32Array(FLOATS * 16), n: 0 }); l.near = l.n; if ((l.n + f.n) * FLOATS > l.a.length) { const a = new Float32Array(Math.max(l.a.length * 2, (l.n + f.n) * FLOATS)); a.set(l.a.subarray(0, l.n * FLOATS)); l.a = a; } l.a.set(f.a.subarray(0, f.n * FLOATS), l.n * FLOATS); l.n += f.n; }
    const lists = [...this.lists].filter(([k, l]) => l.n && this.meshes.has(k));
    for (const [k, l] of lists) { const m = this.meshes.get(k); gl.bindBuffer(gl.ARRAY_BUFFER, m.xb); if (m.room < l.a.length) { gl.bufferData(gl.ARRAY_BUFFER, l.a, gl.DYNAMIC_DRAW); m.room = l.a.length; } else gl.bufferSubData(gl.ARRAY_BUFFER, 0, l.a, 0, l.n * FLOATS); }
    const use = (q, more = {}) => { gl.useProgram(q.p); const u = { uView: view, uLight: light, uEye: eye, uSun: sun, uSunColor: air.sunColor.map((v) => v * (air.bright ?? 1)), uSky: air.sky, uLow: air.low, uFloor: air.floor, uTime: time, uFar: far, uLamp: lamp, uShade: 0, ...more }; for (const [n, a] of Object.entries(q.at)) { const v = u[n]; if (v === undefined) continue; if (n === 'uShade' || n === 'uPic' || n === 'uDeep') gl.uniform1i(a, v); else if (typeof v === 'number') gl.uniform1f(a, v); else if (v.length === 2) gl.uniform2fv(a, v); else if (v.length === 3) gl.uniform3fv(a, v); else if (v.length === 4) gl.uniform4fv(a, v); else gl.uniformMatrix4fv(a, false, v); } };
    const all = (q, skip) => { for (const [k, l] of lists) { const n = skip ? l.near ?? l.n : l.n; if (!n || skip?.has(k)) continue; const m = this.meshes.get(k); gl.uniform2f(q.at.uMesh, m.size, m.h); gl.bindVertexArray(m.vao); gl.drawElementsInstanced(gl.TRIANGLES, m.n, m.type, 0, n); } };
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadeTo); gl.viewport(0, 0, this.shadeSize, this.shadeSize); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2); if (!this.plain) { use(this.dark); all(this.dark, NO_SHADE); } gl.disable(gl.POLYGON_OFFSET_FILL);
    const low = this.style !== 'clean' && this.low; gl.bindFramebuffer(gl.FRAMEBUFFER, low ? low.to : null); gl.viewport(0, 0, low ? low.w : this.canvas.width, low ? low.h : this.canvas.height); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.shade);
    use(this.main); all(this.main);
    if (ground !== null) { use(this.floor, { uGround: [eye[0], ground, eye[2] - far * 0.3, 0], uKind: air.floorKind ?? 1, uWay: way }); gl.bindVertexArray(this.quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    gl.depthFunc(gl.LEQUAL); use(this.sky, { uBack: invert(view), uStars: stars, uWay: way }); gl.bindVertexArray(this.quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.depthFunc(gl.LESS);
    if (low) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.disable(gl.DEPTH_TEST); gl.bindTexture(gl.TEXTURE_2D, low.pic); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, low.deep); use(this.post, { uPic: 0, uDeep: 1, uSize: [low.w, low.h], uStyle: this.style === 'pixel' ? 1 : 2, uNear: 0.15, uFarZ: far * 1.6 }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.activeTexture(gl.TEXTURE0); }
    gl.bindVertexArray(null); for (const l of this.lists.values()) l.near = undefined;
  }
}
const NO_SHADE = new Set(['*arrow', '*ring', '*tuft', '*land']);

/* ---------- sound: every tone is made here ---------- */

const PACE = { fight: 126, quest: 94, run: 140, jump: 116, race: 148, fly: 132, defend: 100 };
class Sound {
  constructor() { this.on = true; this.last = {}; }
  start() {
    if (!this.ctx) {
      const C = globalThis.AudioContext ?? globalThis.webkitAudioContext; if (!C) return; const c = this.ctx = new C(); this.out = c.createGain(); this.out.gain.value = this.on ? 0.5 : 0; const k = c.createDynamicsCompressor(); this.out.connect(k); k.connect(c.destination);
      this.songOut = c.createGain(); this.songOut.gain.value = 0.42; this.songOut.connect(this.out);
      this.hiss = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = this.hiss.getChannelData(0), r = dice(5); for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }
  mute(off) { this.on = !off; if (this.out) this.out.gain.setTargetAtTime(this.on ? 0.5 : 0, this.ctx.currentTime, 0.03); }
  tone(f, to, long, type = 'square', loud = 0.2, at = 0, out = this.out, cut = 0) { const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + long); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(loud, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + long); if (cut) { const l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = cut; o.connect(l); l.connect(g); } else o.connect(g); g.connect(out); o.start(t); o.stop(t + long + 0.02); }
  noise(long, cut, loud = 0.2, at = 0, type = 'lowpass', out = this.out, end = cut) { const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.hiss; s.loop = true; f.type = type; f.frequency.setValueAtTime(cut, t); if (end !== cut) f.frequency.exponentialRampToValueAtTime(end, t + long); g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(0.0001, t + long); s.connect(f); f.connect(g); g.connect(out); s.start(t, (t * 7) % 0.9); s.stop(t + long + 0.02); }
  play(name, e = {}) {
    if (!this.ctx || !this.on) return;
    const now = this.ctx.currentTime, least = { shot: 0.05, hit: 0.045, pop: 0.05, prize: 0.04, spit: 0.08 }[name] ?? 0.02; if (now - (this.last[name] ?? -9) < least) return; this.last[name] = now;
    const s = e.soft ? 0.45 : 1, up = 1 + ((now * 13) % 1) * 0.12;
    switch (name) {
      case 'prize': this.chain = now - (this.chainAt ?? -9) < 0.7 ? Math.min(10, this.chain + 1) : 0; this.chainAt = now; { const f = 760 * 2 ** (this.chain / 12); this.tone(f, f, 0.07, 'square', 0.09); this.tone(f * 1.5, f * 1.5, 0.16, 'square', 0.09, 0.06); } break;
      case 'shot': this.tone(620 * up, 170, 0.1, 'square', 0.07 * s); break;
      case 'swing': this.noise(0.16, 700, 0.22, 0, 'bandpass', this.out, 2600); break;
      case 'hit': this.noise(0.06, 2600, 0.12 * s); this.tone(230 * up, 90, 0.07, 'triangle', 0.18 * s); break;
      case 'pop': this.noise(0.18, 1500, 0.2, 0, 'lowpass', this.out, 200); this.tone(340 * up, 70, 0.17, 'square', 0.09); break;
      case 'bigpop': case 'boom': case 'cannon': { const k = name === 'bigpop' ? 1 : 0.42; this.noise(0.2 + 0.7 * k, 1300, 0.45 * k, 0, 'lowpass', this.out, 60); this.tone(140, 32, 0.25 + 0.5 * k, 'sine', 0.5 * k); break; }
      case 'thud': this.noise(0.14, 420, 0.35); this.tone(110, 45, 0.16, 'sine', 0.35); break;
      case 'hurt': this.tone(420, 95, 0.28, 'sawtooth', 0.17); this.noise(0.14, 900, 0.2); break;
      case 'jump': this.tone(270, 610, 0.15, 'square', 0.09); break; case 'jump2': this.tone(410, 860, 0.15, 'square', 0.09); break; case 'land': this.noise(0.07, 500, 0.14); break;
      case 'step': this.tone(300, 420, 0.06, 'triangle', 0.16); break; case 'slide': this.noise(0.24, 1500, 0.12, 0, 'bandpass', this.out, 500); break; case 'dash': this.noise(0.2, 500, 0.24, 0, 'bandpass', this.out, 3200); break;
      case 'boost': this.noise(0.6, 400, 0.24, 0, 'bandpass', this.out, 3600); this.tone(120, 480, 0.55, 'sawtooth', 0.09); break;
      case 'spit': this.tone(300, 520, 0.12, 'triangle', 0.16); break; case 'leap': this.tone(180, 380, 0.14, 'sawtooth', 0.06); break; case 'seen': this.tone(880, 880, 0.06, 'square', 0.08); this.tone(1170, 1170, 0.12, 'square', 0.08, 0.08); break;
      case 'wave': [0, 3, 7].forEach((n, i) => this.tone(294 * 2 ** (n / 12), 294 * 2 ** (n / 12), 0.16, 'triangle', 0.17, i * 0.08)); break; case 'boss': [0, 1, 0, 1].forEach((n, i) => this.tone(98 * 2 ** (n / 12), 96, 0.24, 'sawtooth', 0.16, i * 0.2)); break;
      case 'door': case 'level': case 'heart': [0, 4, 7, 12].forEach((n, i) => this.tone(523 * 2 ** (n / 12), 523 * 2 ** (n / 12), 0.15, 'triangle', 0.17, i * 0.06)); break;
      case 'pick': case 'build': this.tone(392, 392, 0.07, 'square', 0.08); this.tone(587, 587, 0.13, 'square', 0.08, 0.07); break; case 'no': this.tone(150, 120, 0.13, 'square', 0.08); break;
      case 'tick': this.tone(440, 440, 0.16, 'square', 0.11); break; case 'go': this.tone(880, 880, 0.42, 'square', 0.12); break; case 'back': this.tone(700, 120, 0.4, 'triangle', 0.14); break;
      case 'won': [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => { this.tone(392 * 2 ** (n / 12), 392 * 2 ** (n / 12), 0.34, 'square', 0.09, i * 0.09); this.tone(196 * 2 ** (n / 12), 196 * 2 ** (n / 12), 0.34, 'triangle', 0.14, i * 0.09); }); break;
      case 'lost': [0, -2, -4, -7].forEach((n, i) => this.tone(311 * 2 ** (n / 12), 305 * 2 ** (n / 12), 0.42, 'triangle', 0.2, i * 0.2)); break;
      default:
    }
  }
  song(game, minor) { // four chords, a bass, a tune that the seed chooses, and drums
    const r = dice(game.seed + 91), scale = minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11], ways = minor ? [[0, 5, 2, 6], [0, 3, 5, 4], [0, 6, 5, 4]] : [[0, 4, 5, 3], [0, 3, 4, 4], [0, 5, 3, 4]];
    const tune = Array.from({ length: 32 }, () => (r() < 0.55 ? Math.floor(r() * 7) : -1)); for (let i = 0; i < 8; i++) tune[16 + i] = tune[i];
    this.now = { root: 45 + Math.floor(r() * 6), scale, way: r.of(ways), tune, hats: r() < 0.5 ? 2 : 1, beat: 60 / PACE[game.kind] / 4, step: 0, at: 0, drums: true };
  }
  beat(playing) { // called with every picture: writes the next moment of music
    const c = this.ctx, s = this.now; if (!c || !s || !this.on || c.state !== 'running') return;
    if (s.at < c.currentTime) s.at = c.currentTime + 0.05;
    while (s.at < c.currentTime + 0.18) {
      const at = s.at - c.currentTime, i = s.step % 16, bar = Math.floor(s.step / 16), chord = s.way[bar % 4], f = (deg, oct) => 440 * 2 ** ((s.root + s.scale[((deg % 7) + 7) % 7] + 12 * (Math.floor(deg / 7) + oct) - 69) / 12), to = this.songOut;
      if (i % 4 === 0 || (i % 8 === 6 && playing)) this.tone(f(chord, 0), f(chord, 0), s.beat * 3, 'triangle', 0.32, at, to);
      if (i === 0) for (const k of [0, 2, 4]) this.tone(f(chord + k, 1), f(chord + k, 1), s.beat * 15, 'sawtooth', 0.035, at, to, 700);
      const n = s.tune[s.step % 32]; if (n >= 0 && (playing || i % 4 === 0) && bar % 8 !== 7) this.tone(f(chord + n, 2), f(chord + n, 2), s.beat * 2.2, 'square', playing ? 0.055 : 0.04, at, to, 2300);
      if (playing) { if (i % 8 === 0 || (i === 10 && bar % 2)) this.tone(130, 42, 0.16, 'sine', 0.5, at, to); if (i % 8 === 4) this.noise(0.13, 1900, 0.17, at, 'bandpass', to); if (i % s.hats === 0) this.noise(0.03, 7000, i % 4 === 2 ? 0.08 : 0.045, at, 'highpass', to); }
      s.step++; s.at += s.beat;
    }
  }
  /** The motor of a race: higher when it is fast. v below 0 is silence. */
  engine(v, boost) {
    const c = this.ctx; if (!c || (v < 0 && !this.motor)) return;
    if (!this.motor) { const o = c.createOscillator(), l = c.createBiquadFilter(), g = c.createGain(); o.type = 'sawtooth'; l.type = 'lowpass'; l.frequency.value = 420; g.gain.value = 0; o.connect(l); l.connect(g); g.connect(this.out); o.start(); this.motor = { o, g }; }
    const t = c.currentTime; this.motor.o.frequency.setTargetAtTime(46 + Math.max(0, v) * 74 + (boost ? 26 : 0), t, 0.08); this.motor.g.gain.setTargetAtTime(v < 0 ? 0 : 0.045 + v * 0.03, t, 0.1);
  }
  rest() { this.ctx?.suspend?.(); }
}

/* ---------- a game on the page ---------- */

const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'), calm = () => !!still?.matches;
const REACH = { fight: 21, quest: 21, run: 27, jump: 19, race: 27, fly: 30, defend: 25 }, FAR = { fight: 95, quest: 95, run: 105, jump: 95, race: 190, fly: 150, defend: 120 }; // how far shadows and the picture go
const STAR = 'M10 2.2l2.4 5 5.4.7-4 3.8 1 5.4L10 14.4 5.2 17.1l1-5.4-4-3.8 5.4-.7z';
const KEYS = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'a', KeyJ: 'a', KeyK: 'a' };
const HEART = 'M10 17S2.5 12.4 2.5 7.2A3.9 3.9 0 0 1 10 5.6a3.9 3.9 0 0 1 7.5 1.6C17.5 12.4 10 17 10 17z';

export class Play {
  /** data: {game, sizes, air, meshes: {key: {data, idx, size, h}}}. words: texts with {0} for a value. */
  constructor(host, words, { onEnd = () => {}, best = () => 0, marks = () => [], muted = false, onMute = () => {}, onSend = null } = {}) {
    this.host = host; this.T = words; this.onEnd = onEnd; this.best = best; this.marks = marks; this.onSend = onSend; this.round = 1; this.carry = 0; this.onMute = onMute;
    this.canvas = make('canvas', 'play-canvas'); this.canvas.tabIndex = 0; this.canvas.setAttribute('role', 'application');
    this.life = make('div', 'play-life'); this.goal = make('div', 'play-goal'); this.score = make('div', 'play-score'); this.big = make('div', 'play-big'); this.bar = make('div', 'play-boss'); this.bar.append(make('i')); this.panel = make('div', 'play-panel'); this.tray = make('div', 'play-tray'); this.xp = make('div', 'play-xp'); this.xp.append(make('i')); this.chain = make('div', 'play-chain'); this.hint = make('div', 'play-hint'); this.red = make('div', 'play-red');
    this.muteBtn = this.icon(words.mute, drawn('M4 8v4h3l4 3V5L7 8z', '', 'M13.5 7.5a4 4 0 0 1 0 5M15.5 5.5a7 7 0 0 1 0 9'), () => this.mute(!this.muted)); this.fullBtn = this.icon(words.full, drawn('M4 8V4h4M12 4h4v4M16 12v4h-4M8 16H4v-4'), () => this.full()); this.pauseBtn = this.icon(words.pause, drawn('M7 5v10M13 5v10'), () => this.pause());
    if (!host.requestFullscreen) this.fullBtn.hidden = true;
    this.actBtn = make('button', 'play-act', words.act.fight); this.actBtn.type = 'button'; this.actBtn.tabIndex = -1; this.stick = make('div', 'play-stick'); this.stick.append(make('i'));
    const top = make('div', 'play-top', '', this.life, this.goal, make('div', 'play-side', '', this.score, make('div', 'play-tools', '', this.pauseBtn, this.muteBtn, this.fullBtn)));
    for (const e of [this.life, this.goal, this.score]) e.setAttribute('aria-hidden', 'true');
    host.classList.add('play'); host.replaceChildren(this.canvas, top, this.bar, this.xp, this.red, this.big, this.chain, this.hint, this.tray, this.stick, this.actBtn, this.panel);
    this.screen = new Screen(this.canvas); this.sound = new Sound(); this.mute(muted, true);
    this.keys = new Set(); this.press = {}; this.dt = 0; this.bits = []; this.mode = 'title'; this.time = 0; this.shake = 0; this.slow = 0;
    this.listen();
    this.frame = this.frame.bind(this);
  }
  icon(label, picture, act) { const b = make('button', 'play-icon'); b.type = 'button'; b.setAttribute('aria-label', label); b.title = label; b.append(picture); b.onclick = (e) => { e.stopPropagation(); act(); this.canvas.focus({ preventScroll: true }); }; return b; }
  mute(off, quiet = false) { this.muted = off; this.sound.mute(off); this.muteBtn.setAttribute('aria-pressed', String(off)); if (!quiet) this.onMute(off); }
  full() { if (document.fullscreenElement) document.exitFullscreen(); else this.host.requestFullscreen?.().catch(() => {}); }

  /** Another game, or the same after a change. The robot plays it behind the title. */
  load(data, { keep = false, rival = 0 } = {}) {
    for (const k of this.own ?? []) this.screen.drop(k);
    this.data = data; this.first = this.game = data.game; this.round = 1; this.carry = 0; this.rival = rival; this.goals = goals(data.game, data.robot); paints.set('floor', data.air.floor.map((v) => v * 0.8)); this.own = Object.keys(data.meshes);
    for (const [k, m] of Object.entries(data.meshes)) this.screen.add(k, m);
    this.stones = new Map([...this.game.prizes, ...this.game.props].filter((p) => p.thing === 'gem').map((p) => [p.key, p.color ?? '#3fb8e8']));
    this.canvas.setAttribute('aria-label', `${this.game.title}. ${this.T.how[this.game.kind]}`);
    this.sound.song(this.game, this.game.time === 'night' || ['moon', 'mars', 'space'].includes(this.game.place) || this.game.set === 'castle' || (this.game.kind === 'fight' && this.game.seed % 3 > 0));
    this.actBtn.textContent = this.T.act[this.game.kind] ?? ''; this.host.dataset.kind = this.game.kind; this.host.dataset.style = this.game.style;
    if (keep) this.begin(); else this.title();
  }
  world0() { this.world = makeWorld(this.game, this.data.sizes); this.world.score = this.mode === 'play' ? this.carry : 0; this.fast = false; this.bits = []; this.cam = null; this.land(); this.bare = new Map(); this.tray.replaceChildren(); this.hudWas = {}; this.landed = this.world.landed; }
  land() { // a road made of triangles
    this.screen.drop('*land'); const l = this.world.land(); if (!l) return; const n = l.pos.length / 3, size = Math.max(1, ...l.pos.map(Math.abs)); const nor = new Float32Array(n * 3); for (let i = 0; i < n; i++) nor[i * 3 + 1] = 1; const col = l.col.flatMap((c) => paint(c)); for (let i = 0; i < l.idx.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => l.idx[i + k] * 3), y = (l.pos[b + 2] - l.pos[a + 2]) * (l.pos[c] - l.pos[a]) - (l.pos[b] - l.pos[a]) * (l.pos[c + 2] - l.pos[a + 2]); if (y < 0) { const t = l.idx[i + 1]; l.idx[i + 1] = l.idx[i + 2]; l.idx[i + 2] = t; } }
    this.screen.add('*land', { ...weave(l.pos, nor, col, new Uint8Array(n), size), idx: new Uint32Array(l.idx), size, h: 1 });
  }
  title() {
    this.mode = 'title'; this.world0(); this.host.dataset.mode = 'title';
    const b = make('button', 'play-go', this.T.play); b.type = 'button'; b.onclick = () => this.begin();
    this.panel.replaceChildren(make('h2', '', this.game.title), make('p', 'play-aim', this.aim()), ...(this.rival ? [make('p', 'play-rival', fill(this.T.rival, this.rival))] : []), b, this.starList(this.marks(this.first), true), make('p', 'play-how', this.how()));
    this.panel.hidden = false; this.clearHud();
  }
  /** The three goals, each with its star. */
  starList(have, small = false) {
    const list = make('ul', small ? 'play-stars small' : 'play-stars');
    this.goals.forEach(([name, n], i) => { const li = make('li', have?.[i] ? 'on' : ''), icon = make('span'); icon.append(drawn(STAR)); icon.setAttribute('role', 'img'); icon.setAttribute('aria-label', have?.[i] ? this.T.star : this.T.noStar); li.append(icon, make('span', '', fill(this.T.goals[name], name === 'time' ? this.clock(n) : n))); list.append(li); });
    return list;
  }
  touch() { return this.touched ?? matchMedia('(pointer: coarse)').matches; }
  how() { return (this.touch() ? this.T.howTouch : this.T.how)[this.game.kind]; }
  aim() { const g = this.game, T = this.T, one = g.kind === 'run' ? [g.length] : [g.rounds]; let t = fill(T.aim[g.endless ? 'endless' : g.boss && g.kind !== 'race' ? `${g.kind}Boss` : g.kind] ?? T.aim[g.kind], ...one); if (g.rounds === 1 && T.aimOne[g.kind]) t = T.aimOne[g.kind]; if (g.seconds) t += ` ${fill(T.aim.clock, g.seconds)}`; return t; }
  begin() {
    this.sound.start(); this.mode = 'play'; this.world0(); this.hint.textContent = this.how(); this.hint.hidden = false; this.moved = 0; this.host.dataset.mode = 'play'; this.panel.hidden = true; this.keys.clear(); this.press = {}; this.acc = 0; this.canvas.focus({ preventScroll: true });
    this.start();
  }
  pause() {
    if (this.mode === 'pause') { this.resume(); return; } if (this.mode !== 'play') return;
    this.mode = 'pause'; this.host.dataset.mode = 'pause'; const b = make('button', 'play-go', this.T.resume), c = make('button', 'play-second', this.T.restart); b.type = c.type = 'button'; b.onclick = () => this.resume(); c.onclick = () => this.begin();
    this.panel.replaceChildren(make('h2', '', this.T.paused), make('p', 'play-how', this.how()), make('div', 'play-row', '', b, c), this.starList(this.marks(this.first), true)); this.panel.hidden = false; b.focus({ preventScroll: true }); this.sound.rest();
  }
  resume() { this.mode = 'play'; this.host.dataset.mode = 'play'; this.panel.hidden = true; this.keys.clear(); this.sound.start(); this.canvas.focus({ preventScroll: true }); }
  finish() {
    const w = this.world, won = w.state === 'won', T = this.T, place = w.result?.match(/^place (\d)/)?.[1];
    this.mode = 'end'; this.host.dataset.mode = 'end'; const was = this.best(this.game), better = w.score > was;
    const now = reached(this.goals, w, this.carry), had = this.marks(this.first), all = this.goals.map((_, i) => !!(now[i] || had?.[i]));
    this.onEnd({ won, score: w.score, time: w.t, better, marks: all, round: this.round }, this.first);
    const next = won && !this.first.endless, b = make('button', 'play-go', next ? T.nextRound : T.again); b.type = 'button'; b.onclick = () => { if (b.disabled) return; if (next) { b.disabled = true; b.textContent = T.building; setTimeout(() => this.up(w.score), 30); } else this.begin(); };
    const send = this.onSend && w.score > 0 ? make('button', 'play-second', T.send) : null; if (send) { send.type = 'button'; send.onclick = () => this.onSend(w.score); }
    const line = place && place !== '1' ? fill(T.placed, place, w.cars.length) : w.result === 'time' && !won ? T.timeUp : '';
    const vs = this.rival ? make('p', 'play-rival', w.score > this.rival ? fill(T.rivalBeaten, this.rival) : fill(T.rivalAhead, this.rival)) : null, over = !won && this.first.endless ? T.far : won ? T.won : T.lost;
    this.panel.replaceChildren(make('h2', '', this.round > 1 && won ? fill(T.roundWon, this.round) : over), ...(line ? [make('p', 'play-aim', line)] : []), make('p', 'play-result', fill(T.result, w.score, this.clock(w.t))), make('p', 'play-best', better ? T.newBest : fill(T.bestLine, was)), ...(vs ? [vs] : []), this.round === 1 ? this.starList(all) : '', make('div', 'play-row', '', b, ...(send ? [send] : [])));
    this.panel.hidden = false; setTimeout(() => { if (this.mode === 'end') b.focus({ preventScroll: true }); }, 350);
  }
  /** The next round is harder. A robot plays it first: what it cannot win becomes easier. */
  up(score) {
    this.round++; this.carry = score; let ease = 1, g = later(this.first, this.round);
    for (let i = 0; i < 4 && !tryOut(g, this.data.sizes, 300).won; i++) { ease *= 0.82; g = later(this.first, this.round, ease); }
    this.game = g; this.begin();
  }
  clock(s) { s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }

  start() { if (this.raf || !this.world) return; this.was = performance.now(); this.raf = requestAnimationFrame(this.frame); }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; if (this.mode === 'play') this.pause(); this.sound.rest(); }
  end() { this.stop(); this.off.abort(); this.screen.gl.getExtension('WEBGL_lose_context')?.loseContext(); this.sound.ctx?.close?.(); }

  /* ---------- keys, fingers, gamepads ---------- */

  listen() {
    this.off = new AbortController(); const on = (t, n, f, o = {}) => t.addEventListener(n, f, { signal: this.off.signal, ...o }), hold = this.canvas;
    // A key counts when nothing else on the page has the focus.
    on(window, 'keydown', (e) => {
      if (!this.raf || (e.target !== document.body && !this.host.contains(e.target))) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return; const k = KEYS[e.code];
      if (e.target instanceof HTMLButtonElement && (e.code === 'Space' || e.code === 'Enter')) return;
      if (e.code === 'Escape' || e.code === 'KeyP') { if (this.mode === 'play' || this.mode === 'pause') { e.preventDefault(); this.pause(); } return; }
      if (this.mode === 'title' && (e.code === 'Enter' || e.code === 'Space')) { e.preventDefault(); this.begin(); return; }
      if (this.mode !== 'play') return; this.touched = false;
      if (/^(Digit|Numpad)[1-3]$/.test(e.code)) { const n = +e.code.at(-1) - 1; if (this.world.state === 'choose') this.press.pick = n; else this.kind = n; e.preventDefault(); return; }
      if (e.code === 'KeyF' && this.game.kind === 'defend') { this.fast = !this.fast; e.preventDefault(); return; }
      if (e.code === 'Enter' || e.code === 'KeyN') { this.press.go = true; if (this.game.kind !== 'defend') this.press.act = true; e.preventDefault(); return; }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { this.press.act = true; return; }
      if (!k) return; e.preventDefault(); if (e.repeat) return; if (k === 'a') this.press.act = true; this.keys.add(k);
    });
    on(window, 'keyup', (e) => { const k = KEYS[e.code]; if (k) this.keys.delete(k); });
    on(window, 'blur', () => { this.keys.clear(); if (this.mode === 'play') this.pause(); }); on(document, 'visibilitychange', () => { if (document.hidden && this.mode === 'play') this.pause(); });
    // A finger on the picture is a stick where it lands. A quick move is a lane or a jump.
    on(hold, 'pointerdown', (e) => {
      if (this.mode !== 'play') return; hold.focus({ preventScroll: true });
      if (e.pointerType === 'mouse') { this.touched = false; if (this.game.kind === 'defend') { this.point = this.ray(e); this.press.act = true; } else if (['fight', 'quest', 'jump'].includes(this.game.kind)) this.press.act = true; return; }
      this.touched = true; hold.setPointerCapture(e.pointerId);
      if (this.game.kind === 'defend') { const p = this.ray(e), was = this.world.cursor.join(); this.point = p; const c = p && [Math.round(p.x / 2.1 + 7), Math.round(p.z / 2.1 + 4)].join(); if (c === was) this.press.act = true; return; }
      if (this.finger !== undefined) { this.press.act = true; return; }
      const r = this.host.getBoundingClientRect(); this.finger = e.pointerId; this.from = [e.clientX, e.clientY]; this.pull = [0, 0]; this.stick.style.left = `${e.clientX - r.left}px`; this.stick.style.top = `${e.clientY - r.top}px`; this.stick.classList.toggle('on', this.game.kind !== 'run'); this.stick.firstChild.style.transform = '';
      if (this.game.kind === 'race') this.pull = [e.clientX - r.left < r.width / 2 ? -1 : 1, 0];
    });
    on(hold, 'pointermove', (e) => {
      if (e.pointerType === 'mouse') { if (this.game?.kind === 'defend' && this.mode === 'play') this.point = this.ray(e); return; } if (e.pointerId !== this.finger) return;
      const dx = e.clientX - this.from[0], dy = e.clientY - this.from[1];
      if (this.game.kind === 'run') { if (Math.abs(dx) > 28 || Math.abs(dy) > 28) { this.swipe = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, -Math.sign(dy)]; this.from = [e.clientX, e.clientY]; } return; }
      const l = Math.hypot(dx, dy), m = 52, k = l > m ? m / l : 1; if (this.game.kind === 'race' && l < 14) return; this.pull = [(dx * k) / m, (-dy * k) / m]; this.stick.firstChild.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    });
    for (const n of ['pointerup', 'pointercancel']) on(hold, n, (e) => { if (e.pointerId !== this.finger) return; if (this.game.kind === 'run' && !this.swiped && Math.hypot(e.clientX - this.from[0], e.clientY - this.from[1]) < 10) this.press.act = true; this.swiped = false; this.finger = undefined; this.pull = null; this.stick.classList.remove('on'); });
    on(this.actBtn, 'pointerdown', (e) => { e.preventDefault(); if (this.mode === 'play') { this.press.act = true; this.keys.add('a'); } }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) on(this.actBtn, n, () => this.keys.delete('a'));
    on(this.canvas, 'webglcontextlost', (e) => { e.preventDefault(); this.stop(); this.panel.replaceChildren(make('p', '', this.T.lostCard)); this.panel.hidden = false; }); on(this.canvas, 'contextmenu', (e) => e.preventDefault());
  }
  ray(e) { const r = this.canvas.getBoundingClientRect(), m = invert(this.screen.view), at = (z) => { const x = ((e.clientX - r.left) / r.width) * 2 - 1, y = 1 - ((e.clientY - r.top) / r.height) * 2, q = [0, 1, 2, 3].map((i) => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]); return q.map((v) => v / q[3]); }, a = at(-1), b = at(1), t = a[1] / (a[1] - b[1]); return t > 0 ? { x: a[0] + (b[0] - a[0]) * t, z: a[2] + (b[2] - a[2]) * t } : null; }
  input() {
    const i = noInput(), k = this.keys; i.x = (k.has('r') ? 1 : 0) - (k.has('l') ? 1 : 0); i.y = (k.has('u') ? 1 : 0) - (k.has('d') ? 1 : 0); i.hold = k.has('a') || k.has('u');
    if (this.pull) { i.x = this.pull[0]; i.y = this.pull[1]; if (this.game.kind === 'jump') i.y = 0; if (this.game.kind === 'race') i.y = this.pull[1] < -0.8 ? -1 : 0; if (this.game.kind === 'defend') i.x = i.y = 0; }
    i.once = !!this.swipe; if (this.swipe) { i.x = this.swipe[0]; i.y = this.swipe[1]; this.swipe = null; this.swiped = true; }
    for (const p of navigator.getGamepads?.() ?? []) if (p?.connected) { const b = (n) => p.buttons[n]?.pressed, dead = (v) => (Math.abs(v ?? 0) > 0.22 ? v : 0); const x = dead(p.axes[0]) || (b(15) ? 1 : 0) - (b(14) ? 1 : 0), y = -dead(p.axes[1]) || (b(12) ? 1 : 0) - (b(13) ? 1 : 0); if (x || y) { i.x = x; i.y = this.game.kind === 'jump' && y > 0 ? 0 : y; } if (b(0) || b(7)) { if (!this.padHeld) this.press.act = true; i.hold = true; } this.padHeld = b(0) || b(7); break; }
    if (i.x || i.y || i.act || this.press.act) this.moved++;
    i.act = !!this.press.act; i.pick = this.press.pick ?? -1; i.go = !!this.press.go; i.kind = this.kind ?? 0; i.point = this.point; this.point = null; this.press = {}; return i;
  }

  /** The gamepad in the menus: the first button is the main one, left and right choose a card, Start is pause. */
  pads() {
    const p = [...(navigator.getGamepads?.() ?? [])].find((o) => o?.connected); if (!p) return;
    const b = (n) => !!p.buttons[n]?.pressed, x = Math.abs(p.axes[0] ?? 0) > 0.6 ? Math.sign(p.axes[0]) : (b(15) ? 1 : 0) - (b(14) ? 1 : 0), was = this.padWas ?? {}, now = this.padWas = { a: b(0), start: b(9), x };
    if (now.start && !was.start && (this.mode === 'play' || this.mode === 'pause')) { this.pause(); return; }
    if (this.panel.hidden) return; const list = [...this.panel.querySelectorAll('button')]; if (!list.length) return;
    if (x && x !== was.x) list[(Math.max(0, list.indexOf(document.activeElement)) + x + list.length) % list.length].focus();
    if (now.a && !was.a) { this.padHeld = true; (list.includes(document.activeElement) ? document.activeElement : list[0]).click(); }
  }

  /* ---------- one picture ---------- */

  frame(now) {
    this.raf = requestAnimationFrame(this.frame);
    let dt = Math.min(0.05, (now - this.was) / 1000); const real = now - this.was; this.was = now; this.dt = dt;
    // A slow card gets fewer pixels, never fewer rules.
    this.pace = (this.pace ?? 16) * 0.95 + Math.min(300, real) * 0.05; const heavy = this.pace > 60; this.slowFor = this.pace > 24 ? (this.slowFor ?? 0) + 1 : 0;
    if (this.slowFor > (heavy ? 6 : 50) && this.screen.scale > 0.3) { this.screen.scale = Math.max(0.3, this.screen.scale * (heavy ? 0.6 : 0.82)); this.slowFor = 0; this.pace = heavy ? 40 : 16; }
    if (heavy) this.screen.plain = true; // no shadows
    this.pads();
    if (this.mode !== 'pause') {
      this.time += dt; this.shake = Math.max(0, this.shake - dt * 2.6); this.slow = Math.max(0, this.slow - dt);
      if (this.mode !== 'end') {
        const w = this.world, input = this.mode === 'play' ? this.input() : null; this.acc = Math.min(this.fast ? 0.2 : 0.1, (this.acc ?? 0) + dt * (this.slow > 0 ? 0.3 : 1) * (this.fast ? 2.5 : 1)); const step = STEP / 2;
        while (this.acc >= step) { this.acc -= step; w.tick(step, input ?? w.bot()); if (input) { input.act = false; input.pick = -1; input.go = false; input.point = null; if (input.once) input.x = input.y = 0; } }
        if (this.mode === 'title' && (w.state === 'won' || w.state === 'lost')) this.world0();
      }
      if (this.world.landed !== this.landed) { this.landed = this.world.landed; this.cam = null; }
      this.happen(); this.move(dt);
    }
    this.draw(); this.hud(); this.sound.beat(this.mode === 'play'); const c = this.world.cars?.[0]; this.sound.engine(this.mode === 'play' && c && this.world.ready <= 0 && !this.world.sizes[c.key].gait ? c.v / this.world.max : -1, c?.boost > 0);
    if (this.mode === 'play' && (this.world.state === 'won' || this.world.state === 'lost')) { this.mode = 'over'; setTimeout(() => { if (this.mode === 'over') this.finish(); }, 1100); }
  }
  happen() {
    for (const e of this.world.events) {
      if (this.mode !== 'title') this.sound.play(e.name, e);
      const y = (e.y ?? 0) + 0.6, burst = (n, v, tint, k = 0.14, glow = 0.3, up = 3) => { for (let i = 0; i < n && this.bits.length < 360; i++) { const a = Math.random() * 6.28, q = Math.random() * v; this.bits.push({ x: e.x, y, z: e.z, vx: Math.sin(a) * q, vy: up * (0.4 + Math.random()), vz: Math.cos(a) * q, t: 0, long: 0.35 + Math.random() * 0.4, k: k * (0.6 + Math.random() * 0.8), tint, glow }); } };
      if (e.name === 'pick') this.moved = 99;
      switch (e.name) {
        case 'pop': burst(12, 5, '#f4efe4', 0.15); burst(5, 3, '#ffb43a', 0.12, 1.2); break;
        case 'bigpop': burst(60, 11, '#ffb43a', 0.3, 1.3, 7); burst(30, 8, '#f4efe4', 0.26, 0.3, 6); this.shake = 1; this.slow = 0.7; break;
        case 'boom': burst(14, 6, '#ff8a3a', 0.2, 1.2); break; case 'thud': this.shake = Math.max(this.shake, 0.45); burst(8, 5, '#c9bba0', 0.16, 0); break;
        case 'hit': burst(3, 4, '#ffe2a0', 0.08, 1.4, 2); break; case 'prize': burst(6, 2.6, '#ffd25a', 0.08, 1.2, 3); break; case 'heart': case 'level': burst(16, 4, '#ff8aa0', 0.11, 1, 4); break;
        case 'hurt': this.shake = 0.8; burst(10, 5, '#ff5a3c', 0.13, 0.8); if (this.mode === 'play') { navigator.vibrate?.(60); this.red.classList.remove('in'); void this.red.offsetWidth; this.red.classList.add('in'); } break;
        case 'dash': case 'jump': case 'jump2': case 'land': case 'slide': burst(6, 2.4, '#e8dfcc', 0.13, 0, 1); break; case 'door': case 'build': burst(18, 4, '#d8ccff', 0.12, 1, 5); break; case 'won': for (const c of ['#e0412e', '#e6b13a', '#4aa35a', '#5fb4e0', '#f4efe4']) burst(16, 7, c, 0.17, 0.2, 9); break; default:
      }
    }
    this.world.events.length = 0;
  }
  move(dt) { for (const b of this.bits) { b.t += dt; if (!b.line) b.vy -= 11 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; } this.bits = this.bits.filter((b) => b.t < b.long);
    const c = this.world.cars?.[0]; if (c && c.v > 4 && this.mode !== 'end') { const b = c.boost > 0; if (Math.random() < (b ? 0.9 : Math.abs(c.lean) > 0.6 ? 0.5 : 0)) for (const s of [-0.5, 0.5]) { const q = 1.05 + Math.random() * 0.35, w = c.v * 0.72; this.bits.push({ x: c.x - Math.sin(c.yaw) * q - Math.cos(c.yaw) * s, y: 0.32 + Math.random() * 0.12, z: c.z - Math.cos(c.yaw) * q + Math.sin(c.yaw) * s, vx: Math.sin(c.yaw) * w, vy: b ? 0.9 : 1.4, vz: Math.cos(c.yaw) * w, t: 0, long: b ? 0.16 + Math.random() * 0.12 : 0.34, k: b ? 0.16 : 0.13, tint: b ? (Math.random() < 0.5 ? '#ff7a2a' : '#ffc04a') : '#e0d8c6', glow: b ? 0.9 : 0 }); } }
    this.wind(dt);
    if (this.game.kind === 'fly' && this.mode !== 'end') { const h = this.world.hero; this.bits.push({ x: h.x, y: h.y, z: h.z + 1, vx: 0, vy: 0, vz: 9, t: 0, long: 0.16, k: 0.1, tint: '#7fe0ff', glow: 1.8 }); } }

  /** Light lines that fly past when it is fast. */
  wind(dt) {
    const w = this.world, k = this.game.kind, h = w.hero, v = k === 'race' ? h.v / 21 + (h.boost > 0 ? 0.5 : 0) : k === 'run' ? (w.v - 9) / 9 : k === 'fly' ? 0.7 : 0;
    if (v < 0.55 || this.mode === 'end' || this.mode === 'pause' || calm()) return;
    this.gust = (this.gust ?? 0) + dt * v * 16; const f = k === 'race' ? [Math.sin(h.yaw), Math.cos(h.yaw)] : [0, -1];
    for (; this.gust > 1; this.gust--) { const s = (Math.random() < 0.5 ? -1 : 1) * (2.6 + Math.random() * 4.5), a = 9 + Math.random() * 12, y = k === 'fly' ? (h.y || 0) + (Math.random() - 0.5) * 9 : 0.5 + Math.random() * 3.2; this.bits.push({ x: h.x + f[0] * a - f[1] * s, y, z: (h.z || 0) + f[1] * a + f[0] * s, vx: k === 'fly' ? 0 : 0, vy: 0, vz: k === 'fly' ? 34 : 0, t: 0, long: 0.34, k: 0.03, line: 1.5 + v, yaw: Math.atan2(f[0], f[1]), tint: '#f4f1ea', glow: 0.25 }); }
  }

  /** 2: neither in the picture nor close enough to throw a shadow into it, not drawn at all. 1: too far for a shadow. 0: near. */
  cull(g, view, h) {
    const c = this.cam; if (!c || view.wide || view.deep || this.mode === 'title') return () => 0;
    const dx = c.at[0] - c.eye[0], dz = c.at[2] - c.eye[2], l = Math.hypot(dx, dz) || 1, fx = dx / l, fz = dz / l, far = FAR[g.kind] + 6, wide = Math.tan((c.fov * Math.PI) / 360 + 0.04) * this.screen.aspect * 1.12, [a, b] = this.focus ?? [h.x, h.z], reach = (REACH[g.kind] * 1.42 + 3) ** 2;
    return (x, z, r) => {
      const px = x - c.eye[0], pz = z - c.eye[2], ahead = px * fx + pz * fz, side = Math.abs(px * fz - pz * fx);
      if (ahead > far + r) return 2;
      if ((x - a) ** 2 + (z - b) ** 2 < reach) return 0;
      return ahead < -r - 1 || side > (Math.max(0, ahead) + 7) * wide + r ? 2 : 1;
    };
  }

  draw() {
    const w = this.world, g = this.game, S = this.screen, sizes = this.data.sizes; S.fit(g.style); const view = w.camera(S.aspect < 0.9); S.clear();
    const white = [1, 1, 1];
    let hide = view.hide ? w.hero : null; const heroKey = g.hero.key;
    const hidden = this.cull(g, view, w.hero);
    const add = (key, x, y, z, o = {}) => {
      const away = sizes[key] ? hidden(x, z, (o.k ?? 1) * 3) : 0; if (away > 1) return;
      if (this.stones.has(key)) { o = { ...o, k: (o.k ?? 1) * 0.72, tint: this.stones.get(key), mix: 0.85, glow: 0.35 }; key = '*gem'; }
      if (hide && key === heroKey && x === hide.x && z === hide.z) { hide = null; return; }
      const s = sizes[key], k = o.k ?? 1, q = o.sq ?? 1; let sx = (o.kx ?? k) / Math.sqrt(q), sy = (o.ky ?? k) * q, sz = (o.kz ?? k) / Math.sqrt(q), gait = s?.gait ?? 0, walk = 0, go = 0;
      if (o.lift) y += o.lift; if (o.y !== undefined) y = o.y + (o.lift ?? 0);
      if (s && !o.still) {
        go = o.go ?? 0; walk = (o.walk ?? 0) * (gait === 1 ? 3.4 : gait === 2 ? 3 : 2.6);
        if (gait === 3 && go > 0 && !o.air) { const a = Math.abs(Math.sin(walk)); y += a * 0.3 * go * Math.min(1.6, k); const e = 1 + (a - 0.45) * 0.24 * go; sy *= e; sx /= Math.sqrt(e); sz /= Math.sqrt(e); }
        else if (gait === 3 && !o.air) { const e = 1 + Math.sin((o.t ?? 0) * 4) * 0.02; sy *= e; } else if ((gait === 4 || gait === 6) && g.kind !== 'fly') y += (gait === 4 ? 0.35 : 0.25) * k + Math.sin((o.t ?? 0) * 3.2) * 0.1;
        if (o.shake) y += Math.sin((o.t ?? 0) * 60) * o.shake;
      }
      S.put(key, x, y, z, o.yaw ?? 0, sx, sy, sz, o.pitch ?? 0, o.roll ?? 0, walk, go, o.still ? 0 : gait, o.tint ? paint(o.tint) : white, o.tint ? o.mix ?? 0 : 0, o.flash ?? 0, o.glow ?? 0, o.t ?? 0, away === 1);
    };
    w.draw(add);
    for (const b of this.bits) if (b.line) S.put('*ball', b.x, b.y, b.z, b.yaw, b.k, b.k, b.line * (1 - b.t / b.long), 0, 0, 0, 0, 0, paint(b.tint), 1, 0, b.glow, 0); else S.put('*ball', b.x, Math.max(b.y, -8), b.z, 0, b.k * (1 - b.t / b.long), b.k * (1 - b.t / b.long), b.k * (1 - b.t / b.long), 0, 0, 0, 0, 0, paint(b.tint), 1, 0, b.glow, 0);
    if (S.meshes.has('*land')) S.put('*land', 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, white, 0, 0, 0, 0);
    // A phone held upright sees less to the sides: the camera steps back.
    const a = S.aspect; let { eye, at, fov } = view; const back = view.wide ? Math.max(1, view.wide / (2 * Math.hypot(...sub(eye, at)) * Math.tan((fov * Math.PI) / 360) * a)) : clamp(1.05 / a, 1, 1.55); if (!view.hide) eye = at.map((v, i) => v + (eye[i] - v) * back);
    const f = this.cam ? 1 - Math.exp(-(view.tight ? 13 : 8) * (this.mode === 'pause' ? 0 : this.dt)) : 1; this.cam ??= { eye: [...eye], at: [...at], fov }; for (let i = 0; i < 3; i++) { const q = view.hide || (g.kind === 'run' && i === 2) ? 1 : f; this.cam.eye[i] += (eye[i] - this.cam.eye[i]) * q; this.cam.at[i] += (at[i] - this.cam.at[i]) * q; } this.cam.fov += (fov - this.cam.fov) * (1 - Math.exp(-5 * this.dt));
    const e = [...this.cam.eye], sh = this.shake * this.shake * 0.35; if (sh > 0.001 && !calm()) for (let i = 0; i < 3; i++) e[i] += Math.sin(this.time * (47 + i * 13)) * sh;
    const air = this.data.air, ground = g.sky ? null : view.deep ? -7 : 0, h = w.hero, focus = g.kind === 'defend' ? [0, 0, 0] : g.kind === 'run' ? [0, 0, h.z - 16] : g.kind === 'fly' ? [0, 4, -20] : g.kind === 'race' ? [h.x + Math.sin(h.yaw) * 13, 0, h.z + Math.cos(h.yaw) * 13] : [this.cam.at[0], view.deep ? h.y : 0, this.cam.at[2]];
    const reach = REACH[g.kind]; this.focus = [focus[0], focus[2]];
    if (air.floorKind === 2 && ground === 0 && g.kind !== 'fly') this.grass(focus, air.floor, reach);
    this.rise = this.mode === 'title' ? 0.42 : (this.rise ?? 0) * Math.exp(-6 * this.dt); if (this.rise < 0.002) this.rise = 0;
    S.show({ eye: e, at: this.cam.at, fov: this.cam.fov, up: this.rise + (view.up ?? 0), air, far: FAR[g.kind], focus, reach, ground, way: g.kind === 'fly' ? w.way : 0, stars: g.place === 'space' ? 2 : g.time === 'night' || g.place === 'moon' ? 1 : 0, time: this.time, lamp: [h.x, (h.y || 0) + 2.4, (h.z || 0) + 0.6, air.lamp ?? 0] });
  }
  grass(at, floor, reach) { // the same place always grows the same grass
    const c = 1.25, n = Math.min(20, Math.ceil(reach / c)), x0 = Math.round(at[0] / c), z0 = Math.round(at[2] / c), w = this.world, k = this.game.kind, S = this.screen;
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const a = x0 + i, b = z0 + j, id = a * 4096 + b; let q = this.bare.get(id);
      if (q === undefined) { const r = dice((a * 73856093) ^ (b * 19349663)), x = (a + r() - 0.5) * c, z = (b + r() - 0.5) * c; q = r() < 0.9 && !(k === 'run' ? Math.abs(x) < 4.3 : k === 'race' ? w.lane(x, z) < 6.6 : k === 'defend' ? Math.abs(x) < 18 && Math.abs(z) < 10.6 : k === 'quest' && w.blocked(x, z) && Math.max(Math.abs(x), Math.abs(z)) < w.half) ? { x, z, y: r() * 6.28, k: r.from(0.55, 1.25), t: r.from(0.75, 1.35) } : null; if (this.bare.size > 9000) this.bare.clear(); this.bare.set(id, q); }
      if (q) S.put('*tuft', q.x, 0, q.z, q.y, q.k, q.k, q.k, Math.sin(this.time * 1.7 + q.x) * 0.09, 0, 0, 0, 0, [floor[0] * q.t, floor[1] * q.t * 1.06, floor[2] * q.t * 0.85], 1, 0, 0, 0);
    }
  }

  /* ---------- the numbers over the picture ---------- */

  clearHud() { this.big.textContent = this.chain.textContent = ''; this.hint.hidden = true; this.bar.hidden = true; this.xp.hidden = true; this.tray.replaceChildren(); this.hudWas = {}; }
  text(e, name, v) { if (this.hudWas[name] !== v) { this.hudWas[name] = v; e.textContent = v; } }
  hud() {
    if (this.mode === 'title' || this.mode === 'end') return; const w = this.world, h = w.hud(), T = this.T, was = this.hudWas;
    const life = this.game.kind === 'race' ? '' : `${w.life}/${w.most}`;
    if (was.life !== life) { was.life = life; this.life.replaceChildren(); if (life) { if (w.most > (this.host.clientWidth < 520 ? 5 : 9)) this.life.append(drawn(HEART), make('b', '', String(w.life))); else this.life.append(...Array.from({ length: w.most }, (_, i) => drawn(HEART, i < w.life ? '' : 'off'))); this.life.classList.remove('bump'); void this.life.offsetWidth; this.life.classList.add('bump'); } else if (h.place) this.life.textContent = ''; }
    if (h.place) this.text(this.life, 'place', fill(T.place, ...h.place));
    this.text(this.goal, 'goal', [this.round > 1 ? fill(T.round, this.round) : '', fill(T.goal[h.goal[0]], h.goal[1], h.goal[2]), h.level ? fill(T.goal.level, ...h.level) : '', w.clock !== undefined ? this.clock(Math.ceil(w.clock)) : h.time !== undefined ? this.clock(h.time) : ''].filter(Boolean).join(this.host.clientWidth < 520 ? '\n' : '   '));
    this.goal.classList.toggle('hurry', w.clock !== undefined && w.clock < 10);
    this.text(this.score, 'score', h.money !== undefined ? fill(T.money, h.money) : String(w.score));
    const big = h.big ? fill(T.big[h.big[0]], h.big[1]) : h.wait ? fill(T.big.next, h.wait) : ''; if (was.big !== big) { was.big = big; this.big.textContent = big; this.big.classList.toggle('low', !!h.wait && !h.big); this.big.classList.remove('in'); void this.big.offsetWidth; if (big) this.big.classList.add('in'); }
    const times = h.times > 1 ? `x${h.times}` : ''; if (was.times !== times) { was.times = times; this.chain.textContent = times; this.chain.classList.remove('in'); void this.chain.offsetWidth; if (times) this.chain.classList.add('in'); }
    if (!this.hint.hidden && (this.mode !== 'play' || w.state !== 'play' || w.t > 9 || (this.moved > 40 && w.t > 2.5))) this.hint.hidden = true;
    const b = w.boss, part = b ? Math.max(0, b.life / b.all) : -1; if (was.boss !== part) { was.boss = part; this.bar.hidden = part < 0; this.bar.firstChild.style.transform = `scaleX(${Math.max(0, part)})`; }
    const xp = h.fuel !== undefined && h.fuel !== null ? Math.min(1, h.fuel / 5) : h.xp ?? -1; if (was.xp !== xp) { was.xp = xp; this.xp.hidden = xp < 0; this.xp.firstChild.style.transform = `scaleX(${Math.max(0, xp)})`; }
    this.actBtn.classList.toggle('ready', this.game.kind === 'race' ? w.fuel >= 5 : !(w.hero.rest > 0));
    if (h.towers) this.towers(h);
    if (w.state === 'choose' && this.mode === 'play' && was.choose !== w.level) { was.choose = w.level; const row = make('div', 'play-cards'); w.choices.forEach((u, i) => { const c = make('button', 'play-card', '', make('strong', '', T.upgrades[u][0]), make('span', '', T.upgrades[u][1])); c.type = 'button'; c.onclick = () => { this.press.pick = i; this.canvas.focus({ preventScroll: true }); }; row.append(c); }); this.panel.replaceChildren(make('h2', '', T.choose), row); this.panel.hidden = false; this.host.dataset.mode = 'choose'; row.firstChild.focus({ preventScroll: true }); }
    else if (w.state === 'play' && this.mode === 'play' && !this.panel.hidden) { this.panel.hidden = true; this.host.dataset.mode = 'play'; this.keys.clear(); }
  }
  towers(h) {
    if (!this.tray.children.length) { this.tray.append(...h.towers.map(([n, c], i) => { const b = make('button', 'play-tower', '', make('strong', '', this.T.towers[n]), make('span', '', fill(this.T.money, c))); b.type = 'button'; b.dataset.kind = n; b.onclick = () => { this.kind = i; this.canvas.focus({ preventScroll: true }); }; return b; })); const g = make('button', 'play-next', this.T.next); g.type = 'button'; g.onclick = () => { if (this.canGo) this.press.go = true; else this.fast = !this.fast; this.canvas.focus({ preventScroll: true }); }; this.tray.append(g); }
    [...this.tray.children].forEach((b, i) => { if (i < 3) { b.setAttribute('aria-pressed', String(i === h.kind)); b.classList.toggle('poor', h.money < h.towers[i][1]); } else { this.canGo = !!h.wait; this.text(b, 'go', h.wait ? this.T.next : this.fast ? this.T.normal : this.T.faster); } });
    const up = h.up ? fill(this.T.upgrade, h.up) : ''; if (this.hudWas.up !== up) { this.hudWas.up = up; this.tray.dataset.tip = up; }
  }
}
