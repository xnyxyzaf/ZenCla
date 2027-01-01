/* =========================================================
   ZenCla · app.js
   - 不依赖 importmap / ES Module / OrbitControls
   - three.js 用 UMD 版多源加载：国内镜像优先
   - 拖拽旋转 / 滚轮缩放 / 双指捏合 全部手写
   - 只有真正渲染出第一帧，才把占位球淡出
   - 全部失败时会在球的位置显示文字，方便判断卡在哪一步
   ========================================================= */

(function () {
  'use strict';

  /* ---------------- 0. three.js 多源加载 ---------------- */
  var THREE_CDNS = [
    'https://cdn.staticfile.net/three.js/0.160.0/three.min.js',
    'https://cdn.bootcdn.net/ajax/libs/three.js/0.160.0/three.min.js',
    'https://lib.baomitu.com/three.js/0.160.0/three.min.js',
    'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js',
    'https://unpkg.com/three@0.160.0/build/three.min.js'
  ];

  function loadScript(src, ms) {
    return new Promise(function (resolve, reject) {
      var el = document.createElement('script');
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        el.remove();
        reject(new Error('timeout'));
      }, ms);

      el.src = src;
      el.async = true;

      el.onload = function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve();
      };

      el.onerror = function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        el.remove();
        reject(new Error('error'));
      };

      document.head.appendChild(el);
    });
  }

  function loadThree(i) {
    var idx = i || 0;
    if (idx >= THREE_CDNS.length) return Promise.reject(new Error('all cdn failed'));

    return loadScript(THREE_CDNS[idx], 6000)
      .then(function () {
        if (window.THREE && window.THREE.WebGLRenderer) return window.THREE;
        throw new Error('no THREE');
      })
      .catch(function () {
        return loadThree(idx + 1);
      });
  }

  /* ---------------- 1. 启动 ---------------- */
  var hostEl = document.getElementById('globe');
  var canvas = document.getElementById('globe-canvas');

  function fail(msg) {
    if (!hostEl) return;
    if (hostEl.querySelector('.globe-note')) return;

    var p = document.createElement('p');
    p.className = 'globe-note';
    p.textContent = msg;
    p.style.cssText = 'position:absolute;left:0;right:0;bottom:-4px;margin:0;' +
      'text-align:center;font-size:12px;line-height:1.5;color:#8a8a8a;';
    hostEl.appendChild(p);
    hostEl.classList.remove('is-ready');
  }

  if (!hostEl || !canvas) return;

  loadThree(0)
    .then(function (THREE) {
      try {
        startGlobe(THREE);
      } catch (err) {
        console.error('[ZenCla] 地球初始化失败', err);
        fail('地球初始化失败');
      }
    })
    .catch(function (err) {
      console.error('[ZenCla] three.js 全部源加载失败', err);
      fail('地球资源加载失败，请刷新重试');
    });

  /* ---------------- 2. 地球本体 ---------------- */
  function startGlobe(THREE) {
    var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance'
      });
    } catch (err) {
      console.error('[ZenCla] WebGL 不可用', err);
      fail('当前浏览器无法启动 WebGL');
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    var maxAniso = renderer.capabilities.getMaxAnisotropy();

    /* ---------- 场景 ---------- */
    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);

    var root = new THREE.Group();   // 俯仰 + 地轴倾斜
    var spin = new THREE.Group();   // 自转
    root.rotation.z = -0.24;
    root.add(spin);
    scene.add(root);

    var R = 1;

    /* ---------- 贴图：多源回退，最后是仓库本地目录 ---------- */
    var TEX_HOSTS = [
      'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/planets/',
      'https://fastly.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/planets/',
      'https://jsd.onmicrosoft.cn/gh/mrdoob/three.js@r160/examples/textures/planets/',
      'https://threejs.org/examples/textures/planets/',
      'https://raw.githubusercontent.com/mrdoob/three.js/r160/examples/textures/planets/',
      './assets/tex/'
    ];

    function tex(file, srgb, onDone, onFail) {
      var t = new THREE.Texture();
      t.colorSpace = srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      t.anisotropy = maxAniso;

      var i = 0;

      (function attempt() {
        if (i >= TEX_HOSTS.length) {
          console.warn('[ZenCla] 贴图全部失败：' + file);
          if (onFail) onFail();
          return;
        }

        var img = new Image();
        img.crossOrigin = 'anonymous';

        img.onload = function () {
          t.image = img;
          t.needsUpdate = true;
          if (onDone) onDone();
        };
