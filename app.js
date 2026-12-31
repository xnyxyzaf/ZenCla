import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* =========================================================
   1. WebGL 地球
   ========================================================= */

/* 贴图来源：three.js 官方示例纹理。
   想完全本地化：把 4 张图下到 ./assets/textures/，把这里改成 './assets/textures/' */
const TEX_BASE = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/planets/';

const host   = document.getElementById('globe');
const canvas = document.getElementById('globe-canvas');
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let renderer = null;
try{
  renderer = new THREE.WebGLRenderer({
    canvas, alpha:true, antialias:true, powerPreference:'high-performance'
  });
}catch(err){
  console.warn('WebGL 不可用，保留静态占位球', err);
}

if (renderer){
  renderer.setClearAlpha(0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const scene  = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0.5, 4.5);

  const manager = new THREE.LoadingManager(
    () => host.classList.add('is-ready'),
    () => host.classList.add('is-ready')
  );
  const loader = new THREE.TextureLoader(manager);

  function tex(file, srgb){
    const t = loader.load(TEX_BASE + file, undefined, undefined,
      () => console.warn('贴图加载失败:', file));
    t.anisotropy = maxAniso;
    if (srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  const R = 1;
  const globe = new THREE.Group();
  scene.add(globe);

  /* 地表：颜色 + 法线 + 镜面高光（海洋反光） */
  globe.add(new THREE.Mesh(
    new THREE.SphereGeometry(R, 96, 96),
    new THREE.MeshPhongMaterial({
      map:         tex('earth_atmos_2048.jpg'),
      normalMap:   tex('earth_normal_2048.jpg', false),
      normalScale: new THREE.Vector2(0.9, 0.9),
      specularMap: tex('earth_specular_2048.jpg', false),
      specular:    new THREE.Color(0x2f2f2f),
      shininess:   14
    })
  ));

  /* 云层：略大半径、半透明、独立缓慢自转 */
  const clouds = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.006, 96, 96),
    new THREE.MeshPhongMaterial({
      map: tex('earth_clouds_1024.png'),
      transparent:true,
      opacity:0.88,
      depthWrite:false
    })
  );
  globe.add(clouds);

  /* 大气：菲涅尔边缘辉光，BackSide 只在外圈露出 */
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.14, 96, 96),
    new THREE.ShaderMaterial({
      uniforms:{
        uColor:   { value: new THREE.Color(0x6BA6E8) },
        uPower:   { value: 2.6 },
        uStrength:{ value: 0.62 }
      },
      vertexShader:`
        varying vec3 vN;
        void main(){
          vN = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader:`
        uniform vec3 uColor; uniform float uPower; uniform float uStrength;
        varying vec3 vN;
        void main(){
          float rim = 1.0 - abs(dot(vN, vec3(0.0, 0.0, 1.0)));
          gl_FragColor = vec4(uColor, pow(rim, uPower) * uStrength);
        }`,
      transparent:true,
      side:THREE.BackSide,
      depthWrite:false
    })
  );
  globe.add(atmo);

  /* 光照：白底页面要柔和 */
  const key = new THREE.DirectionalLight(0xffffff, 2.15);
  key.position.set(-2.4, 1.5, 2.2);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xdfe9ff, 0.55);
  fill.position.set(2.6, -0.9, 1.4);
  scene.add(fill);

  scene.add(new THREE.AmbientLight(0xffffff, 0.44));

  /* 交互：拖拽 360° + 滚轮缩放 + 双指捏合 */
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan   = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.rotateSpeed = 0.85;
  controls.zoomSpeed   = 0.8;
  controls.minDistance = 3.2;
  controls.maxDistance = 6.4;
  controls.autoRotate  = !reduce;
  controls.autoRotateSpeed = 0.55;
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE };

  let resumeTimer;
  controls.addEventListener('start', () => {
    controls.autoRotate = false;
    clearTimeout(resumeTimer);
  });
  controls.addEventListener('end', () => {
    clearTimeout(resumeTimer);
    if (!reduce) resumeTimer = setTimeout(() => { controls.autoRotate = true; }, 2600);
  });

  function resize(){
    const r = host.getBoundingClientRect();
    const w = Math.max(1, r.width), h = Math.max(1, r.height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(host);
  else window.addEventListener('resize', resize);

  const clock = new THREE.Clock();
  (function loop(){
    requestAnimationFrame(loop);
    const dt = clock.getDelta();
    if (!reduce) clouds.rotation.y += dt * 0.012;
    controls.update();
    renderer.render(scene, camera);
  })();
}

/* =========================================================
   2. Cloudflare Turnstile 人机验证
   ========================================================= */

const SITEKEY = '0x4AAAAAAHHppvmggGx3W8Ye';   // 站点密钥，公开，放前端正常

const slot    = document.getElementById('ts-slot');
const gate    = document.getElementById('gate');
const hint    = document.getElementById('gate-hint');
const targets = [document.getElementById('btn-start'), document.getElementById('btn-find')];

let widgetId = null;
let unlocked = false;

function setHint(text, state){
  hint.textContent = text;
  gate.classList.remove('is-ok', 'is-fail');
  if (state) gate.classList.add(state);
}

function lock(){
  unlocked = false;
  targets.forEach(b => b.classList.add('is-locked'));
}

function unlock(){
  if (unlocked) return;
  unlocked = true;
  targets.forEach(b => {
    b.classList.remove('is-locked');
    b.classList.add('just-unlocked');
    setTimeout(() => b.classList.remove('just-unlocked'), 500);
  });
  setHint('验证通过，欢迎', 'is-ok');
}

lock();
setHint('完成验证后即可进入');

/* 等待 turnstile 脚本就绪（最长约 8 秒），失败则给提示 */
function waitTurnstile(done, fail, tries = 0){
  if (window.turnstile && typeof window.turnstile.render === 'function') return done();
  if (tries >= 160) return fail();
  setTimeout(() => waitTurnstile(done, fail, tries + 1), 50);
}

waitTurnstile(
  () => {
    try{
      widgetId = window.turnstile.render('#ts-slot', {
        sitekey: SITEKEY,
        theme: 'light',
        size: 'normal',
        language: 'zh-cn',
        action: 'zencla-home',
        callback: () => unlock(),
        'expired-callback': () => {
          lock();
          setHint('验证已过期，请重新验证');
          window.turnstile.reset(widgetId);
        },
        'timeout-callback': () => {
          lock();
          setHint('验证超时，请重新验证');
        },
        'error-callback': (code) => {
          lock();
          console.warn('Turnstile error:', code);
          setHint('验证组件出错，请刷新页面重试');
        }
      });
    }catch(e){
      console.warn(e);
      setHint('验证组件初始化失败', 'is-fail');
    }
  },
  () => {
    setHint('验证组件加载失败：请检查网络（部分地区需代理）后刷新', 'is-fail');
  }
);
