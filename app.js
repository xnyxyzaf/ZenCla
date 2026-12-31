/* =========================================================
   ZenCla · app.js
   - 不用 importmap，不依赖 OrbitControls 插件
   - three.js 六源依次回退（国内镜像优先）
   - 拖拽旋转 / 滚轮缩放 / 双指捏合 全部手写
   - 只有真正渲染出第一帧，才把占位球淡出
   ========================================================= */

/* ---------------- 0. 站点配置 ---------------- */
const CONFIG = {
  SITEKEY: '0x4AAAAAAHHppvmggGx3W8Ye',
  VERIFY_ENDPOINT: '',
  ACTION: 'zencla-home',
  SKIP_VERIFY: true
};

/* ---------------- 1. three.js 多源加载 ---------------- */
const THREE_CDNS = [
  'https://cdn.staticfile.net/three.js/0.160.0/three.module.js',
  'https://cdn.bootcdn.net/ajax/libs/three.js/0.160.0/three.module.js',
  'https://lib.baomitu.com/three.js/0.160.0/three.module.js',
  'https://fastly.jsdelivr.net/npm/three@0.160.0/build/three.module.js',
  'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js',
  'https://unpkg.com/three@0.160.0/build/three.module.js'
];

function withTimeout(promise, ms) {
  let timer = 0;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function loadThree() {
  for (const url of THREE_CDNS) {
    try {
      const mod = await withTimeout(import(url), 6000);
      if (mod && mod.WebGLRenderer) {
        console.info('[ZenCla] three.js 已加载：' + url);
        return mod;
      }
    } catch (err) {
      console.warn('[ZenCla] three.js 源不可用：' + url);
    }
  }
  return null;
}

const THREE = await loadThree();

if (!THREE) {
  console.error('[ZenCla] 所有 three.js 源均失败，地球保持占位球');
} else {
  startGlobe(THREE);
}

/* ---------------- 2. 地球 ---------------- */
function startGlobe(THREE) {
  const hostEl = document.getElementById('globe');
  const canvas = document.getElementById('globe-canvas');
  if (!hostEl || !canvas) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- 渲染器 ---------- */
  const renderer = new THREE.WebGLRenderer({
    canvas: canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  /* ---------- 场景 ---------- */
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);

  const root = new THREE.Group();      // 负责俯仰 + 地轴倾斜
  const spin = new THREE.Group();      // 负责自转
  root.rotation.z = -0.24;
  root.add(spin);
  scene.add(root);

  const R = 1;

  /* ---------- 贴图：多源回退，最后一项是仓库本地目录 ---------- */
  const TEX_HOSTS = [
    'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/planets/',
    'https://fastly.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/planets/',
    'https://jsd.onmicrosoft.cn/gh/mrdoob/three.js@r160/examples/textures/planets/',
    'https://raw.githubusercontent.com/mrdoob/three.js/r160/examples/textures/planets/',
    './assets/tex/'
  ];

  function tex(file, srgb, onDone) {
    const t = new THREE.Texture();
    t.colorSpace = srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;

    let i = 0;
    (function attempt() {
      if (i >= TEX_HOSTS.length) {
        console.warn('[ZenCla] 贴图全部失败：' + file);
        return;
      }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        t.image = img;
        t.needsUpdate = true;
        if (onDone) onDone();
      };
      img.onerror = () => { i += 1; attempt(); };
      img.src = TEX_HOSTS[i] + file;
    })();

    return t;
  }

  /* ---------- 地表：颜色 + 法线 + 镜面高光 ---------- */
  const surfaceMat = new THREE.MeshPhongMaterial({
    color: 0x16375a,
    specular: new THREE.Color(0x2f2f2f),
    shininess: 14
  });
  surfaceMat.normalScale = new THREE.Vector2(0.9, 0.9);

  surfaceMat.map = tex('earth_atmos_2048.jpg', true, () => {
    surfaceMat.color.set(0xffffff);
  });
  surfaceMat.normalMap = tex('earth_normal_2048.jpg', false);
  surfaceMat.specularMap = tex('earth_specular_2048.jpg', false);

  spin.add(new THREE.Mesh(new THREE.SphereGeometry(R, 96, 96), surfaceMat));

  /* ---------- 云层 ---------- */
  const cloudsMat = new THREE.MeshPhongMaterial({
    transparent: true,
    opacity: 0.66,
    depthWrite: false
  });
  cloudsMat.map = tex('earth_clouds_1024.png', true);

  const clouds = new THREE.Mesh(new THREE.SphereGeometry(R * 1.006, 96, 96), cloudsMat);
  clouds.rotation.y = Math.PI * 0.6;
  spin.add(clouds);

  /* ---------- 大气：菲涅尔边缘辉光 ---------- */
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.09, 96, 96),
    new THREE.ShaderMaterial({
      uniforms: {
        uColor:    { value: new THREE.Color(0x8FC0F0) },
        uPower:    { value: 3.6 },
        uStrength
