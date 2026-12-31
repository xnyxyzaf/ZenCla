/* =========================================================
   ZenCla · app.js
   —— 纯前端，无构建步骤，Three.js 由 index.html 的 importmap 提供
   —— 人机验证默认关闭（SKIP_VERIFY），不依赖任何 gate 元素
   ========================================================= */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* =========================================================
   0. 配置
   ========================================================= */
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
   1. DOM 引用与用户偏好
   ========================================================= */
const hostEl   = document.getElementById('globe');
const canvasEl = document.getElementById('globe-canvas');
const gateEl   = document.getElementById('gate');
const slotEl   = document.getElementById('ts-slot');
const hintEl   = document.getElementById('gate-hint');
const btnStart = document.getElementById('btn-start');
const btnFind  = document.getElementById('btn-find');

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* =========================================================
   2. 地球
   ========================================================= */
const TEX_HOSTS = [
  CONFIG.TEX_BASE,
  'https://fastly.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/planets/',
  'https://gcore.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/planets/',
  'https://raw.githubusercontent.com/mrdoob/three.js/r160/examples/textures/planets/'
];

let readyDone = false;

function markReady() {
  if (readyDone || !hostEl) return;
  readyDone = true;
  hostEl.classList.add('is-ready');
}

// 兜底：2.5 秒后无论贴图是否到位，先让画布可见
setTimeout(markReady, 2500);

if (hostEl && canvasEl) createGlobe();

function createGlobe() {
  /* ---------- 渲染器 ---------- */
  const renderer = new THREE.WebGLRenderer({
    canvas: canvasEl,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance'
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  /* ---------- 场景 / 相机 ---------- */
  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(0, 0.4, 4.2);

  const globe = new THREE.Group();
  globe.rotation.z = -0.28;          // 地轴轻微倾斜；想正着转就删掉这行
  scene.add(globe);

  const R = 1;

  /* ---------- 贴图：多源回退，任一张到位即显示 ---------- */
  function tex(file, srgb, onDone) {
    const t = new THREE.Texture();
    t.colorSpace = srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;

    let i = 0;
    (function attempt() {
      if (i >= TEX_HOSTS.length) {
        console.warn('贴图所有源均失败:', file);
        markReady();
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
      img.onerror = () => { i += 1; attempt(); };
      img.src = TEX_HOSTS[i] + file;
    })();

    return t;
  }

  /* ---------- 地表：颜色 + 法线 + 镜面高光 ---------- */
  const surfaceMat = new THREE.MeshPhongMaterial({
    color: 0x16375a,                 // 贴图到位前的深蓝底，避免白球
    specular: new THREE.Color(0x2f2f2f),
    shininess: 14
  });
  surfaceMat.normalScale = new THREE.Vector2(0.9, 0.9);

  surfaceMat.map = tex('earth_atmos_2048.jpg', true, () => {
    surfaceMat.color.set(0xffffff);  // 贴图到了恢复正常配色
  });
  surfaceMat.normalMap = tex('earth_normal_2048.jpg', false);
  surfaceMat.specularMap = tex('earth_specular_2048.jpg', false);

  globe.add(new THREE.Mesh(new THREE.SphereGeometry(R, 96, 96), surfaceMat));

  /* ---------- 云层 ---------- */
  const cloudsMat = new THREE.MeshPhongMaterial({
    transparent: true,
    opacity: 0.66,
    depthWrite: false
  });
  cloudsMat.map = tex('earth_clouds_1024.png', true);

  const clouds = new THREE.Mesh(new THREE.SphereGeometry(R * 1.006, 96, 96), cloudsMat);
  clouds.rotation.y = Math.PI * 0.6;
  globe.add(clouds);

  /* ---------- 大气：菲涅尔边缘辉光（已调淡） ---------- */
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.09, 96, 96),
    new THREE.ShaderMaterial({
      uniforms: {
        uColor:    { value: new THREE.Color(0x8FC0F0) },
        uPower:    { value: 3.6 },
        uStrength: { value: 0.30 }
      },
      vertexShader: `
        varying vec3 vN;
        void main(){
          vN = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * 
