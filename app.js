/* =========================================================
   ZenCla · app.js
   ========================================================= */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const CONFIG = {
  // Turnstile 站点密钥（公开，放前端正常）
  SITEKEY: '0x4AAAAAAHHppvmggGx3W8Ye',

  // 服务端校验地址。留空 = 不启用验证
  VERIFY_ENDPOINT: '',

  // 必须与 Worker 的 EXPECTED_ACTION 一致
  ACTION: 'zencla-home',

  // true = 完全关闭人机验证，按钮直接可用
  SKIP_VERIFY: true,

  // 地球贴图主源；失败会自动换备用源
  TEX_BASE: 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/planets/'
};

/* =========================================================
   1. WebGL 地球
   ========================================================= */

const hostEl = document.getElementById('globe');
const canvasEl = document.getElementById('globe-canvas');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({
    canvas: canvasEl,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance'
  });
} catch (err) {
  console.warn('WebGL 不可用，保留静态占位球', err);
}

if (renderer && hostEl) {
  renderer.setClearAlpha(0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(0, 0.5, 4.5);

  /* ---------- 贴图：多源回退 + 首张到位即显示 ---------- */

  const TEX_HOSTS = [
    CONFIG.TEX_BASE,
    'https://fastly.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/planets/',
    'https://gcore.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/planets/',
    'https://raw.githubusercontent.com/mrdoob/three.js/r160/examples/textures/planets/'
  ];

  let readyDone = false;
  function markReady() {
    if (readyDone) return;
    readyDone = true;
    hostEl.classList.add('is-ready');
  }
  // 兜底：2.5 秒后无论贴图是否到位，先让画布可见
  setTimeout(markReady, 2500);

  function tex(file, srgb, onDone) {
    const t = new THREE.Texture();
    t.colorSpace = srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;

    let i = 0;
    (function attempt() {
      if (i >= TEX_HOSTS.length) {
        console.warn('贴图所有源均失败:', file);
        return;
      }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        t.image = img;
        t.needsUpdate = true;
        markReady();
        if (onDone) onDone();
      };
      img.onerror = () => { i++; attempt(); };
      img.src = TEX_HOSTS[i] + file;
    })();

    return t;
  }

  const R = 1;
  const globe = new THREE.Group();
  scene.add(globe);

  /* ---------- 地表：颜色 + 法线 + 镜面高光 ---------- */

  const surfaceMat = new THREE.MeshPhongMaterial({
    color: 0x16375a,                     // 贴图到位前的深蓝底，避免白球
    normalScale: new THREE.Vector2(0.9, 0.9),
    specular: new THREE.Color(0x2f2f2f),
    shininess: 14
  });

  surfaceMat.map = tex('earth_atmos_2048.jpg', true, () => {
    surfaceMat.color.set(0xffffff);      // 贴图到了恢复正常配色
  });
  surfaceMat.normalMap = tex('earth_normal_2048.jpg', false);
  surfaceMat.specularMap = tex('earth_specular_2048.jpg', false);

  globe.add(new THREE.Mesh(new THREE.SphereGeometry(R, 96, 96), surfaceMat));

  /* ---------- 云层 ---------- */

  const cloudsMat = new THREE.MeshPhongMaterial({
    transparent: true,
    opacity: 0.86,
    depthWrite: false
  });
  cloudsMat.map = tex('earth_clouds_1024.png', true);

  const clouds = new THREE.Mesh(new THREE.SphereGeometry(R * 1.006, 96, 96), cloudsMat);
  globe.add(clouds);

  /* ---------- 大气：菲涅尔边缘辉光 ---------- */

  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.14, 96, 96),
    new THREE.ShaderMaterial({
      uniforms: {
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

  /* ---------- 光照：白底页面要柔和 ---------- */

  const keyLight = new THREE.DirectionalLight(0xffffff, 2.15);
  keyLight.position.set(-2.4, 1.5, 2.2);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xdfe9ff, 0.55);
  fillLight.position.set(2.6, -0.9, 1.4);
  scene.add(fillLight);

  scene.add(new THREE.AmbientLight(0xffffff, 0.44));

  /* ---------- 交互：拖拽 360° + 滚轮缩放 + 双指捏合 ---------- */

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.rotateSpeed = 0.85;
  controls.zoomSpeed = 0.8;
  controls.minDistance = 3.2;
  controls.maxDistance = 6.4;
  controls.enableZoom = true;
  controls.autoRotate = !reduceMotion;
  controls.autoRotateSpeed = 0.55;
  controls.touches = { TWO: THREE.TOUCH.DOLLY_ROTATE };

  let resumeTimer;
  controls.addEventListener('start', () => {
    controls.autoRotate = false;
    clearTimeout(resumeTimer);
  });
  controls.addEventListener('end', () => {
    clearTimeout(resumeTimer);
    if (!reduceMotion) {
      resumeTimer = setTimeout(() => { controls.autoRotate = true; }, 2600);
    }
  });

  /* ---------- 尺寸 ---------- */

  function resize() {
    const rect = hostEl.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  resize();
  if ('ResizeObserver' in window) {
    new ResizeObserver(resize).observe(hostEl);
  } else {
    window.addEventListener('resize', resize);
  }

  /* ---------- 渲染循环 ---------- */

  const clock = new THREE.Clock();
  (function loop() {
    requestAnimationFrame(loop);
    const dt = clock.getDelta();
    if (!reduceMotion) clouds.rotation.y += dt * 0.012;
    controls.update();
    renderer.render(scene, camera);
  })();
}

/* =========================================================
   2. 人机验证（默认关闭；开起来才加载 Turnstile）
   ========================================================= */

const gateEl = document.getElementById('gate');
const hintEl = document.getElementById('gate-hint');
const slotEl = document.getElementById('ts-slot');
const btns = ['btn-start', 'btn-find']
  .map((id) => document.getElementById(id))
  .filter(Boolean);

function setHint(text, cls) {
  if (!hintEl) return;
  hintEl.textContent = text;
  hintEl.classList.remove('is-ok', 'is-fail');
  if (cls) hintEl.classList.add(cls);
}

function unlock() {
  btns.forEach((b) => b.classList.remove('is-locked'));
  if (gateEl) gateEl.hidden = true;
}

function lock() {
  btns.forEach((b) => b.classList.add('is-locked'));
  if (gateEl) gateEl.hidden = false;
}

const verifyEnabled = CONFIG.SKIP_VERIFY === false && CONFIG.VERIFY_ENDPOINT !== '';

if (!verifyEnabled) {
  unlock();
  console.info('[ZenCla] 人机验证未启用，按钮直接可用');
} else {
  lock();
  setHint('正在加载验证…');
  bootTurnstile();
}

function bootTurnstile() {
  const s = document.createElement('script');
  s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  s.async = true;
  s.defer = true;
  s.onerror = () => setHint('验证组件加载失败，请刷新重试', 'is-fail');
  s.onload = () => {
    waitFor(
      () => window.turnstile && typeof window.turnstile.render === 'function',
      renderWidget,
      () => setHint('验证组件加载超时，请刷新重试', 'is-fail')
    );
  };
  document.head.appendChild(s);
}

function waitFor(test, ok, fail, tries) {
  tries = tries || 0;
  if (test()) return ok();
  if (tries >= 160) return fail();
  setTimeout(() => waitFor(test, ok, fail, tries + 1), 50);
}

let widgetId = null;

function renderWidget() {
  try {
    widgetId = window.turnstile.render(slotEl, {
      sitekey: CONFIG.SITEKEY,
      theme: 'light',
      size: 'normal',
      language: 'zh-cn',
      action: CONFIG.ACTION,
      callback: (token) => submitToken(token),
      'expired-callback': () => {
        lock();
        setHint('验证已过期，请重新完成验证');
      },
      'error-callback': () => setHint('验证出错，请刷新重试', 'is-fail')
    });
    setHint('完成验证后即可进入');
  } catch (err) {
    console.warn('Turnstile 渲染失败', err);
    setHint('验证组件初始化失败，请刷新重试', 'is-fail');
  }
}

async function submitToken(token) {
  if (!token) return;
  setHint('正在校验…');
  try {
    const res = await fetch(CONFIG.VERIFY_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok === true) {
      setHint('验证通过', 'is-ok');
      unlock();
    } else {
      setHint('校验未通过，请重试', 'is-fail');
      if (widgetId !== null && window.turnstile) window.turnstile.reset(widgetId);
    }
  } catch (err) {
    console.warn('校验请求失败', err);
    setHint('网络异常，校验请求未能送达', 'is-fail');
  }
}
