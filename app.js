/* ============================================================
   ZenCla · app.js  v8
   地球：three.js r0.147.0（UMD，含 three.min.js 的最后稳定线）
         + 手写拖拽 / 滚轮 / 双指捏合
   ------------------------------------------------------------
   关键修正
   1. three.js 版本降到 0.147.0 —— r160 已删除 build/three.min.js，
      此前五个 CDN 全部 404，这是长期白屏的真因
   2. 不用 ResizeObserver —— 消除 "loop completed with undelivered
      notifications" 被误报为脚本错误
   3. 容器尺寸三重兜底，永远不会算出 0 / NaN
   4. 先渲染后贴图：贴图挂了球也照样转，不会白屏
   ============================================================ */
(function () {
  'use strict';

  var host   = document.getElementById('globe');
  var canvas = document.getElementById('globe-canvas');
  var note   = document.getElementById('globe-note');
  if (!host || !canvas) return;

  function say(t) {
    if (!note) return;
    note.textContent = t;
    note.style.display = 'block';
  }
  function quiet() {
    if (!note) return;
    note.style.display = 'none';
  }

  /* ---------------- three.js：五源串行 ---------------- */
  var VER = '0.147.0';
  var CDNS = [
    'https://cdn.staticfile.net/three.js/' + VER + '/three.min.js',
    'https://cdn.bootcdn.net/ajax/libs/three.js/' + VER + '/three.min.js',
    'https://lib.baomitu.com/three.js/' + VER + '/three.min.js',
    'https://unpkg.com/three@' + VER + '/build/three.min.js',
    'https://cdn.jsdelivr.net/npm/three@' + VER + '/build/three.min.js'
  ];

  function loadScript(src, ms) {
    return new Promise(function (resolve, reject) {
      var el = document.createElement('script');
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        if (el.parentNode) el.parentNode.removeChild(el);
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
        if (el.parentNode) el.parentNode.removeChild(el);
        reject(new Error('error'));
      };
      document.head.appendChild(el);
    });
  }

  function loadThree(i) {
    var idx = i || 0;
    if (idx >= CDNS.length) return Promise.reject(new Error('all down'));
    say('正在加载 3D 引擎…（' + (idx + 1) + '/' + CDNS.length + '）');
    return loadScript(CDNS[idx], 8000)
      .then(function () {
        if (window.THREE && window.THREE.WebGLRenderer) return window.THREE;
        throw new Error('THREE missing');
      })
      .catch(function () {
        return loadThree(idx + 1);
      });
  }

  /* ---------------- 尺寸（三重兜底） ---------------- */
  function measure() {
    var r = host.getBoundingClientRect();
    var w = Math.round(r.width  || host.clientWidth  || host.offsetWidth  || 0);
    var h = Math.round(r.height || host.clientHeight || host.offsetHeight || 0);
    if (w < 40) w = Math.max(240, Math.round(window.innerWidth * 0.78));
    if (h < 40) h = w;
    return { w: w, h: h };
  }

  /* ---------------- 贴图：多源探测 ---------------- */
  var BASES = [
    'https://fastly.jsdelivr.net/gh/mrdoob/three.js@r147/examples/textures/planets/',
    'https://jsd.onmicrosoft.cn/gh/mrdoob/three.js@r147/examples/textures/planets/',
    'https://threejs.org/examples/textures/planets/',
    'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r147/examples/textures/planets/',
    './assets/tex/'
  ];

  function probe(url, ms) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        reject(new Error('timeout'));
      }, ms);
      img.crossOrigin = 'anonymous';
      img.onload = function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(img);
      };
      img.onerror = function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(new Error('error'));
      };
      img.src = url;
    });
  }

  function findImage(file) {
    var i = 0;
    return new Promise(function (resolve, reject) {
      (function next() {
        if (i >= BASES.length) return reject(new Error(file));
        probe(BASES[i++] + file, 10000).then(resolve, next);
      })();
    });
  }

  /* ---------------- 入口 ---------------- */
  loadThree(0)
    .then(function (THREE) {
      try {
        start(THREE);
      } catch (e) {
        say('初始化失败：' + ((e && e.message) || e));
      }
    })
    .catch(function () {
      say('3D 引擎加载失败，五个源都没通。请检查网络后刷新。');
    });

  function start(THREE) {
    var s = measure();

    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance'
      });
    } catch (e) {
      say('这台设备无法启用 WebGL');
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(s.w, s.h, false);
    if (THREE.sRGBEncoding !== undefined) {
      renderer.outputEncoding = THREE.sRGBEncoding;
    }
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;

    var maxAniso = 1;
    try { maxAniso = renderer.capabilities.getMaxAnisotropy(); } catch (e) {}

    var scene = new THREE.Scene();

    /* 球半径 1，相机距离 3.25，fov 38 → 球约占画面 91% */
    var Z0 = 3.25;
    var camera = new THREE.PerspectiveCamera(38, s.w / s.h, 0.1, 100);
    camera.position.set(0, 0, Z0);

    /* --- 倾角 / 自转 两层容器 --- */
    var tilt = new THREE.Group();
    var spin = new THREE.Group();
    tilt.rotation.z = -0.22;
    tilt.add(spin);
    scene.add(tilt);

    /* --- 地球本体：先上底色，保证一定能看见 --- */
    var earthMat = new THREE.MeshPhongMaterial({
      color: 0x2f6fd0,
      shininess: 14,
      specular: new THREE.Color(0x1b2a44)
    });
    var earth = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 72), earthMat);
    spin.add(earth);

    /* --- 云层 --- */
    var cloudMat = new THREE.MeshPhongMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    var clouds = new THREE.Mesh(new THREE.SphereGeometry(1.012, 96, 72), cloudMat);
    spin.add(clouds);

    /* --- 大气辉光：纯 shader，不依赖任何贴图 --- */
    var atmoMat = new THREE.ShaderMaterial({
      vertexShader: [
        'varying vec3 vNormal;',
        'varying vec3 vView;',
        'void main() {',
        '  vNormal = normalize(normalMatrix * normal);',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  vView = normalize(-mv.xyz);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vNormal;',
        'varying vec3 vView;',
        'void main() {',
        '  float f = 1.0 - abs(dot(vView, vNormal));',
        '  f = pow(f, 2.6);',
        '  gl_FragColor = vec4(0.30, 0.60, 1.0, 1.0) * f * 1.35;',
        '}'
      ].join('\n'),
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false
    });
    var atmo = new THREE.Mesh(new THREE.SphereGeometry(1.16, 64, 48), atmoMat);
    tilt.add(atmo);

    /* --- 光照 --- */
    scene.add(new THREE.AmbientLight(0xffffff, 0.42));
    var sun = new THREE.DirectionalLight(0xffffff, 1.05);
    sun.position.set(3.2, 1.4, 2.6);
    scene.add(sun);
    var fill = new THREE.DirectionalLight(0x88aaff, 0.28);
    fill.position.set(-3, -1.2, -2);
    scene.add(fill);

    /* --- 贴图：异步换取，失败就保持底色 --- */
    findImage('earth_atmos_2048.jpg').then(function (img) {
      var t = new THREE.Texture(img);
      if (THREE.sRGBEncoding !== undefined) t.encoding = THREE.sRGBEncoding;
      t.anisotropy = maxAniso;
      t.needsUpdate = true;
      earthMat.map = t;
      earthMat.color.set(0xffffff);
      earthMat.needsUpdate = true;
    }).catch(function () {});

    findImage('earth_clouds_1024.png').then(function (img) {
      var t = new THREE.Texture(img);
      if (THREE.sRGBEncoding !== undefined) t.encoding = THREE.sRGBEncoding;
      t.anisotropy = maxAniso;
      t.needsUpdate = true;
      cloudMat.map = t;
      cloudMat.opacity = 0.82;
      cloudMat.needsUpdate = true;
    }).catch(function () {});

    /* ---------------- 交互 ---------------- */
    var rotY = -0.6, wantY = -0.6;
    var rotX = 0.30, wantX = 0.30;
    var zoom = Z0, wantZoom = Z0;
    var dragging = false, lastX = 0, lastY = 0;
    var pinchStart = 0, pinchZoom = Z0;

    function clampZoom(v) { return Math.max(1.9, Math.min(6.5, v)); }

    function onDown(x, y) { dragging = true; lastX = x; lastY = y; }

    function onMove(x, y) {
      if (!dragging) return;
      wantY += (x - lastX) * 0.0062;
      wantX += (y - lastY) * 0.0062;
      wantX = Math.max(-1.15, Math.min(1.15, wantX));
      lastX = x;
      lastY = y;
    }

    function onUp() { dragging = false; }

    /* 鼠标 */
    host.addEventListener('mousedown', function (e) {
      e.preventDefault();
      onDown(e.clientX, e.clientY);
    });
    window.addEventListener('mousemove', function (e) {
      onMove(e.clientX, e.clientY);
    });
    window.addEventListener('mouseup', onUp);

    /* 触屏：单指拖拽 360° 转动，双指捏合缩放 */
    host.addEventListener('touchstart', function (e) {
      if (e.touches.length === 1) {
        onDown(e.touches[0].clientX, e.touches[0].clientY);
      } else if (e.touches.length === 2) {
        dragging = false;
        pinchStart = Math.sqrt(
          Math.pow(e.touches[0].clientX - e.touches[1].clientX, 2) +
          Math.pow(e.touches[0].clientY - e.touches[1].clientY, 2)
        );
        pinchZoom = zoom;
      }
    }, { passive: false });

    host.addEventListener('touchmove', function (e) {
      e.preventDefault();
      if (e.touches.length === 1) {
        onMove(e.touches[0].clientX, e.touches[0].clientY);
      } else if (e.touches.length === 2 && pinchStart > 0) {
        var d = Math.sqrt(
          Math.pow(e.touches[0].clientX - e.touches[1].clientX, 2) +
          Math.pow(e.touches[0].clientY - e.touches[1].clientY, 2)
        );
        wantZoom = clampZoom(pinchZoom * (pinchStart / d));
      }
    }, { passive: false });

    host.addEventListener('touchend', function (e) {
      if (e.touches.length === 0) {
        onUp();
        pinchStart = 0;
      }
    }, { passive: false });

    /* 桌面滚轮缩放 */
    host.addEventListener('wheel', function (e) {
      e.preventDefault();
      wantZoom = clampZoom(wantZoom + e.deltaY * 0.0018);
    }, { passive: false });

    /* ---------------- 尺寸变化（不用 ResizeObserver） ---------------- */
    var rt = null;
    function resize() {
      if (rt) clearTimeout(rt);
      rt = setTimeout(function () {
        var m = measure();
        camera.aspect = m.w / m.h;
        camera.updateProjectionMatrix();
        renderer.setSize(m.w, m.h, false);
      }, 120);
    }
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', resize);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', resize);
    }

    /* ---------------- 渲染循环 ---------------- */
    var startAt = 0;
    var quieted = false;

    function frame(now) {
      requestAnimationFrame(frame);

      if (!startAt) startAt = now;

      if (!dragging) wantY += 0.0016;      /* 自动自转 */

      rotX += (wantX - rotX) * 0.10;
      rotY += (wantY - rotY) * 0.10;
      tilt.rotation.x = rotX;
      spin.rotation.y = rotY;
      clouds.rotation.y += 0.00025;        /* 云层轻微差速 */

      zoom += (wantZoom - zoom) * 0.10;
      camera.position.z = zoom;

      renderer.render(scene, camera);

      if (!quieted && now - startAt > 260) {
        quieted = true;
        quiet();
      }
    }

    renderer.render(scene, camera);   /* 先出第一帧 */
    requestAnimationFrame(frame);
  }
})();
