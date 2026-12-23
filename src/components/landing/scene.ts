/** A small landscape drawn live on the GPU. Light and camera follow the hero controls. */
export const LIGHT_LOOKS = {
  golden_hour: { top: [0.13, 0.1, 0.32], horizon: [1.0, 0.56, 0.34], sun: [1.0, 0.86, 0.62], ridge: [0.09, 0.05, 0.16], height: 0.1, stars: 0.15 },
  neon: { top: [0.02, 0.02, 0.1], horizon: [0.55, 0.16, 0.95], sun: [0.32, 0.72, 1.0], ridge: [0.02, 0.02, 0.09], height: 0.2, stars: 0.9 },
  dramatic: { top: [0.02, 0.03, 0.07], horizon: [0.24, 0.33, 0.56], sun: [0.82, 0.88, 1.0], ridge: [0.01, 0.015, 0.035], height: 0.27, stars: 0.35 },
  natural: { top: [0.12, 0.3, 0.68], horizon: [0.68, 0.82, 1.0], sun: [1.0, 0.98, 0.9], ridge: [0.06, 0.12, 0.27], height: 0.32, stars: 0 },
} as const;
export type LightLook = keyof typeof LIGHT_LOOKS;
export const MOVES = ["zoom_in", "pan", "tilt", "orbit"] as const;
export type Move = (typeof MOVES)[number];

const FRAGMENT = `precision highp float;
uniform vec2 size; uniform float t; uniform vec3 cam; uniform vec3 top, horizon, sun, ridge; uniform float height, stars, twist;
float hash(float n){return fract(sin(n)*43758.5453);}
float hash2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(hash(i),hash(i+1.),f);}
float noise2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash2(i),hash2(i+vec2(1,0)),f.x),mix(hash2(i+vec2(0,1)),hash2(i+vec2(1,1)),f.x),f.y);}
float range(float x,float s){float h=0.,a=.5;for(int i=0;i<6;i++){float n=noise(x*s);h+=a*(1.-abs(2.*n-1.));s*=2.03;a*=.47;x+=17.3;}return h;}
vec3 sky(vec2 p,vec2 s){
 float g=smoothstep(-.05,.75,p.y);vec3 c=mix(horizon,top,pow(g,.62));
 float d=length(p-s);c+=sun*(.34*exp(-d*3.6)+.5*exp(-d*13.));c=mix(c,mix(vec3(1.),sun,.45+.5*noise2((p-s)*46.)*smoothstep(.0,.06,d)),smoothstep(.058,.054,d));
 float cl=noise2(vec2(p.x*2.2+t*.02,p.y*9.))*noise2(vec2(p.x*5.-t*.014,p.y*17.));
 c=mix(c,mix(horizon,sun,.4),smoothstep(.28,.72,cl)*.5*smoothstep(.62,.08,p.y));
 vec2 g2=p*150.;vec2 q=floor(g2);float st=step(.992,hash2(q))*smoothstep(.2,.02,length(fract(g2)-.5)-.06*hash2(q+3.))*smoothstep(.12,.5,p.y);
 return c+st*stars*(.55+.45*sin(t*1.6+hash2(q)*40.));}
vec3 land(vec2 p,vec2 s){
 vec3 c=sky(p,s);
 for(int i=0;i<5;i++){float f=float(i)/4.;float x=p.x+cam.x*(.25+f*1.5)+twist*f*f;
  float h=range(x*(.72+f*.55)+float(i)*9.7,1.25)*(.4-.17*f)-.055-f*.045+(.02*cam.y*f);
  float e=h-p.y;if(e>0.){
   vec3 r=mix(mix(horizon,top,.32),ridge,pow(.16+f*.84,.8));
   float lit=range((x+.012)*(.72+f*.55)+float(i)*9.7,1.25)-range((x-.012)*(.72+f*.55)+float(i)*9.7,1.25);
   r+=sun*clamp(-lit*sign(p.x-s.x)*2.4,0.,1.)*.2*(1.-f*.55)*exp(-e*7.);
   r=mix(r,horizon,exp(-e*3.2)*(.0)+smoothstep(.0,.34,e)*.32*(1.-f));
   c=r;}}
 return c;}
void main(){
 vec2 p=(gl_FragCoord.xy-.5*size)/size.y;p*=cam.z;p.y+=.03+cam.y*.12;
 vec2 s=vec2(.3-cam.x*.1,height+.05);float water=-.155;vec3 c;
 if(p.y>water)c=land(p,s);
 else{float k=(water-p.y);vec2 r=vec2(p.x+sin(p.y*230.+t*1.7)*.006*(.4+k*9.)+noise2(vec2(p.x*9.,p.y*85.+t*.6))*.03*k,2.*water-p.y);
  c=mix(land(r,s)*.74,ridge,smoothstep(0.,.55,k)*.72);
  float gl=smoothstep(.17,0.,abs(p.x-s.x)-k*.22)*step(.62,noise2(vec2(p.x*34.,p.y*210.-t*1.1)));c+=sun*gl*.3;
  c+=horizon*exp(-k*85.)*.2;}
 vec2 v=gl_FragCoord.xy/size-.5;c*=1.-dot(v,v)*.62;c+=(hash2(gl_FragCoord.xy+fract(t))-.5)*.018;
 gl_FragColor=vec4(c,1.);}`;

export interface SceneState {
  light: LightLook;
  move: Move;
}

export function startScene(canvas: HTMLCanvasElement, state: { current: SceneState }) {
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
  if (!gl) return null;
  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  };
  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl.VERTEX_SHADER, "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}"));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(program, 0, "p");
  gl.vertexAttribPointer(gl.getAttribLocation(program, "p"), 2, gl.FLOAT, false, 0, 0);
  const at = (name: string) => gl.getUniformLocation(program, name);
  const u = { size: at("size"), t: at("t"), cam: at("cam"), top: at("top"), horizon: at("horizon"), sun: at("sun"), ridge: at("ridge"), height: at("height"), stars: at("stars"), twist: at("twist") };

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const look = structuredClone(LIGHT_LOOKS[state.current.light]) as unknown as Record<string, number | number[]>;
  const cam = { x: 0, y: 0, zoom: 1, twist: 0 };
  let frame = 0;
  let last = performance.now();
  let clock = 20;
  let visible = true;

  const draw = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (!still) clock += dt;
    const ease = still ? 1 : 1 - Math.exp(-dt * 2.2);
    const target = LIGHT_LOOKS[state.current.light] as unknown as Record<string, number | number[]>;
    for (const key of Object.keys(target)) {
      const goal = target[key];
      const from = look[key];
      look[key] = Array.isArray(goal) ? goal.map((v, i) => (from as number[])[i] + (v - (from as number[])[i]) * ease) : (from as number) + (goal - (from as number)) * ease;
    }
    const wave = Math.sin(clock * 0.22);
    const goal = { zoom_in: [0, 0, 0.86 + 0.12 * Math.cos(clock * 0.2), 0], pan: [wave * 0.85, 0, 1, 0], tilt: [0, wave * 1.1, 1, 0], orbit: [wave * 0.35, 0, 0.96, wave * 0.9] }[state.current.move];
    const camEase = still ? 1 : 1 - Math.exp(-dt * 1.4);
    cam.x += (goal[0] - cam.x) * camEase;
    cam.y += (goal[1] - cam.y) * camEase;
    cam.zoom += (goal[2] - cam.zoom) * camEase;
    cam.twist += (goal[3] - cam.twist) * camEase;

    const scale = Math.min(devicePixelRatio, 1.25) * (canvas.clientWidth > 1100 ? 0.72 : 0.9);
    const width = Math.max(1, Math.round(canvas.clientWidth * scale));
    const height = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    }
    gl.uniform2f(u.size, width, height);
    gl.uniform1f(u.t, clock);
    gl.uniform3f(u.cam, cam.x, cam.y, cam.zoom);
    gl.uniform1f(u.twist, cam.twist);
    for (const key of ["top", "horizon", "sun", "ridge"] as const) gl.uniform3fv(u[key], look[key] as number[]);
    gl.uniform1f(u.height, look.height as number);
    gl.uniform1f(u.stars, look.stars as number);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (visible) frame = requestAnimationFrame(draw);
  };
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    cancelAnimationFrame(frame);
    if (visible) {
      last = performance.now();
      frame = requestAnimationFrame(draw);
    }
  });
  observer.observe(canvas);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
  };
}
