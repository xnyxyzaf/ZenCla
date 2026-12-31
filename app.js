/* =========================================================
   ZenCla · 配置区
   ========================================================= */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const CONFIG = {
  // Turnstile 站点密钥（公开，放前端正常）
  SITEKEY: '0x4AAAAAAHHppvmggGx3W8Ye',

  // 部署 Worker 后填这里，必须与 Worker 的 EXPECTED_ACTION 一致
  VERIFY_ENDPOINT: 'https://zencla-verify.REPLACE-ME.workers.dev/',
  ACTION: 'zencla-home',

  // 只在本机看样式、还没部署 Worker 时，临时设 true。
  // 这个开关一开就等于没有验证，绝不要带着 true 上线。
  SKIP_VERIFY: false,

  // 地球贴图。想本地化就下到 ./assets/textures/ 并改成相对路径
  TEX_BASE: 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/planets/'
};

/* =========================================================
   1. WebGL 地球
   ========================================================= */

const hostEl = document.getElementById('globe');
const canvasEl = document.getElementById('globe-canvas');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let renderer = null;
try{
  renderer = new THREE.WebGLRenderer({
    canvas: canvasEl,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance'
  });
}catch(err){
  console.warn('WebGL 不可用，保留静态占位球', err);
}

if (renderer){
  renderer.setClearAlpha(0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0.5, 4.5);

  const manager = new THREE.LoadingManager(
    () => hostEl.classList.add('is-ready'),
    () => hostEl.classList.add('is-ready')
  );
  const loader = new THREE.TextureLoader(manager);

  function tex(file, srgb){
    const t = loader.load(
      CONFIG.TEX_BASE + file,
      undefined,
      undefined,
      () => console.warn('贴图加载失败:', file)
    );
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
      transparent: true,
      opacity: 0.88,
      depthWrite: false
    })
  );
  globe.add(clouds);

  /* 大气：菲涅尔边缘辉光，BackSide 所以只在外圈露出 */
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.14, 96, 96),
    new THREE.ShaderMaterial({
      uniforms:{
        uColor:    { value: new THREE.Color(0x6BA6E8) },
        uPower:    { value: 2.6 },
        uStrength: { value: 0.62 }
      },
      vertexShader: `
        varying vec3 vN;
        void main(){
          vN = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uPower;
        uniform float uStrength;
        varying vec3 vN;
        void main(){
          float rim = 1.0 - abs(dot(vN, vec3(0.0, 0.0, 1.0)));
          gl_FragColor = vec4(uColor, pow(rim, uPower) * uStrength);
        }`,
      transparent: true,
      side: THREE.BackSide,
      depthWrite: false
    })
  );
  globe.add(atmo);

  /* 光照：白底页面要柔和，不能死黑 */
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.15);
  keyLight.position.set(-2.4, 1.5, 2.2);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xdfe9ff, 0.55);
  fillLight.position.set(2.6, -0.9, 1.4);
  scene.add(fillLight);

  scene.add(new THREE.AmbientLight(0xffffff, 0.44));

  /* 交互：拖拽 360° + 滚轮缩放 + 双指捏合 */
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.rotateSpeed = 0.85;
  controls.zoomSpeed = 0.8;
  controls.minDistance = 3.2;
  controls.maxDistance = 6.4;
  controls.autoRotate = !reduceMotion;
  controls.autoRotateSpeed = 0.55;
  controls.touches = {
    ONE: THREE.TOUCH.ROTATE,
    TWO: THREE.TOUCH.DOLLY_ROTATE
  };

  let resumeTimer;
  controls.addEventListener('start', () => {
    controls.autoRotate = false;
    clearTimeout(resumeTimer);
  });
  controls.addEventListener('end', () => {
    clearTimeout(resumeTimer);
    if (!reduceMotion){
      resumeTimer = setTimeout(() => { controls.autoRotate = true; }, 2600);
    }
  });

  function resize(){
    const rect = hostEl.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  if ('ResizeObserver' in window){
    new ResizeObserver(resize).observe(hostEl);
  } else {
    window.addEventListener('resize', resize);
  }

  const clock = new THREE.Clock();
  (function loop(){
    requestAnimationFrame(loop);
    const dt = clock.getDelta();
    if (!reduceMotion) clouds.rotation.y += dt * 0.012;
    controls.update();
    renderer.render(scene, camera);
  })();
}

/* =========================================================
   2. Cloudflare Turnstile 人机验证（服务端校验）
   ========================================================= */

const gateEl    = document.getElementById('gate');
const hintEl    = document.getElementById('gate-hint');
const targetBtns = [
  document.getElementById('btn-start'),
  document.getElementById('btn-find')
].filter(Boolean);

const REASON_TEXT = {
  verify_failed:         '验证未通过，请重新验证',
  missing_or_invalid_token: '验证信息缺失，请重新验证',
  timeout_or_duplicate:  '验证已过期，请重新验证',
  hostname_mismatch:     '验证来源不匹配',
  action_mismatch:       '验证场景不匹配',
  origin_not_allowed:    '当前来源未被允许',
  siteverify_unreachable:'验证服务暂时不可用，请稍后重试'
};

let widgetId = null;
let unlocked = false;
let verifying = false;

const ENDPOINT_READY =
  CONFIG.VERIFY_ENDPOINT.startsWith('http') &&
  !CONFIG.VERIFY_ENDPOINT.includes('REPLACE-ME');

function setHint(text, state){
  hintEl.textContent = text;
  gateEl.classList.remove('is-ok', 'is-fail');
  if (state) gateEl.classList.add(state);
}

function lock(){
  unlocked = false;
  targetBtns.forEach(b => b.classList.add('is-locked'));
}

function unlock(){
  if (unlocked) return;
  unlocked = true;
  targetBtns.forEach(b => {
    b.classList.remove('is-locked');
    b.classList.add('just-unlocked');
    setTimeout(() => b.classList.remove('just-unlocked'), 500);
  });
  setHint('验证通过，欢迎', 'is-ok');
}

/* 把 token 交给 Worker 校验，8 秒超时 */
async function verifyOnServer(token){
  const ctrl  = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try{
    const res = await fetch(CONFIG.VERIFY_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token }),
      signal: ctrl.signal
    });
    const data = await res.json().catch(() => ({}));
    return {
      ok: res.ok && data.ok === true,
      reason: data.reason || ('http_' + res.status)
    };
  } finally {
    clearTimeout(timer);
  }
}

async function handleToken(token){
  if (verifying) return;
  verifying = true;
  setHint('正在验证…');

  try{
    if (!ENDPOINT_READY){
      console.error('[ZenCla] 还没配置 VERIFY_ENDPOINT，无法服务端校验');
      lock();
      setHint('验证服务尚未配置', 'is-fail');
      return;
    }

    const r = await verifyOnServer(token);
    if (r.ok){
      unlock();
    } else {
      lock();
      setHint(REASON_TEXT[r.reason] || '验证未通过，请重试', 'is-fail');
      if (widgetId !== null) window.turnstile.reset(widgetId);
    }
  }catch(err){
    lock();
    setHint('无法连接验证服务器，请稍后重试', 'is-fail');
    if (widgetId !== null) window.turnstile.reset(widgetId);
  }finally{
    verifying = false;
  }
}

/* 初始化状态 */
if (CONFIG.SKIP_VERIFY){
  unlock();
  setHint('已跳过验证（仅调试）', 'is-ok');
  console.warn('[ZenCla] SKIP_VERIFY = true，验证已关闭，上线前务必改回 false');
} else {
  lock();
  setHint('完成验证后即可进入');
}

/* 等 turnstile 脚本就绪，最长约 8 秒 */
function waitTurnstile(done, fail, tries = 0){
  if (window.turnstile && typeof window.turnstile.render === 'function') return done();
  if (tries >= 160) return fail();
  setTimeout(() => waitTurnstile(done, fail, tries + 1), 50);
}

if (!CONFIG.SKIP_VERIFY){
  waitTurnstile(
    () => {
      try{
        widgetId = window.turnstile.render('#ts-slot', {
          sitekey: CONFIG.SITEKEY,
          theme: 'light',
          size: 'normal',
          language: 'zh-cn',
          action: CONFIG.ACTION,
          callback: (token) => handleToken(token),
          'expired-callback': () => {
            lock();
            setHint('验证已过期，请重新验证');
            if (widgetId !== null) window.turnstile.reset(widgetId);
          },
          'timeout-callback': () => {
            lock();
            setHint('验证超时，请重新验证');
          },
          'error-callback': (code) => {
            lock();
            console.warn('[ZenCla] Turnstile error:', code);
            setHint('验证组件出错，请刷新页面重试', 'is-fail');
          }
        });

        if (!ENDPOINT_READY){
          console.error('[ZenCla] VERIFY_ENDPOINT 未配置，验证通过后也不会解锁');
          setHint('请输入验证，但服务端尚未配置', 'is-fail');
        }
      }catch(e){
        console.warn(e);
        setHint('验证组件初始化失败', 'is-fail');
      }
    },
    () => {
      setHint('验证组件加载失败：请检查网络（部分地区需代理）后刷新', 'is-fail');
    }
  );
}
