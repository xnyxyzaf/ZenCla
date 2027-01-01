/* =========================================================
   ZenCla · app.js  v7
   - 不依赖 importmap / ES Module / OrbitControls
   - three.js 只保留实测可用的源，串行回退
   - 贴图 fastly 优先（jsdelivr 主域不可用）
   - 拖拽 / 滚轮 / 双指 全部手写
   - 首帧渲染成功才揭开占位球，并短暂显示「地球已渲染」
   ========================================================= */
(function () {
  'use strict';

  var host = document.getElementById('globe');
  var canvas = document.getElementById('globe-canvas');
  if (!host || !canvas) return;

  function note(text) {
    var p = host.querySelector('.globe-note');
    if (!p) {
      p = document.createElement('p');
      p.className = 'globe-note';
      p.style.cssText = 'position:absolute;left:0;right:0;bottom:-4px;margin:0;text-align:center;font-size:12px;line-height:1.6;color:#8a8a8a;';
      host.appendChild(p);
    }
    p.textContent = text;
  }

  var SOURCES = [
    'https://cdn.staticfile.net/three.js/0.160.0/three.min.js',
    'https://cdn.bootcdn.net/ajax/libs/three.js/0.160.0/three.min.js',
    'https://lib.baomitu.com/three.js/0.160.0/three.min.js',
    'https://unpkg.com/three@0.160.0/build/three.min.js'
  ];

  var cursor = 0;

  function next() {
    if (cursor >= SOURCES.length) {
      note('地球引擎下载失败，请刷新重试');
      return;
    }

    var el = document.createElement('script');
    var done = false;

    var timer = window.setTimeout(function () {
      if (done) return;
      done = true;
      el.onload = null;
      el.onerror = null;
      if (el.parentNode) el.parentNode.removeChild(el);
      cursor += 1;
      next();
    }, 9000);

    el.onload = function () {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      if (window.THREE && window.THREE.WebGLRenderer) {
        start(window.THREE);
      } else {
        cursor += 1;
        next();
      }
    };

    el.onerror = function () {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      if (el.parentNode) el.parentNode.removeChild(el);
      cursor += 1;
      next();
    };

    el.src = SOURCES[cursor];
    el.async = true;
    document.head.appendChild(el);
  }

  function start(THREE) {
    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance'
      });
    } catch (err) {
      note('当前浏览器无法启动 WebGL');
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearAlpha(0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    var aniso = renderer.capabilities.getMaxAnisotropy();

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    camera.position.set(0, 0, 3.2);

    var world = new THREE.Group();
    world.rotation.z = -0.24;
    scene.add(world);

    var HOSTS = [
      'https://fastly.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/planets/',
      'https://jsd.onmicrosoft.cn/gh/mrdoob/three.js@r160/examples/textures/planets/',
      'https://threejs.org/examples/textures/planets/',
      'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/planets/',
      './assets/tex/'
    ];

    function fetchImage(file, onOk) {
      var i = 0;
      function attempt() {
        if (i >= HOSTS.length) return;
        var img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = function () { onOk(img); };
        img.onerror = function () { i += 1; attempt(); };
        img.src = HOSTS[i] + file;
      }
      attempt();
    }

    function makeTexture(file, srgb) {
      var tex = new THREE.Texture();
      tex.colorSpace = srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      tex.anisotropy = aniso;
      fetchImage(file, function (img) {
        tex.image = img;
        tex.needsUpdate = true;
      });
      return tex;
    }

    var R = 1;

    var earthMat = new THREE.MeshPhongMaterial({
      color: 0x1B3E63,
      map: makeTexture('earth_atmos_2048.jpg'),
      normalMap: makeTexture('earth_normal_2048.jpg', false),
      normalScale: new THREE.Vector2(0.85, 0.85),
      specular: new THREE.Color(0x2A2A2A),
      shininess: 12
    });
    world.add(new THREE.Mesh(new THREE.SphereGeometry(R, 72, 72), earthMat));

    var cloudMat = new THREE.MeshPhongMaterial({
      map: makeTexture('earth_clouds_1024.png'),
      transparent: true,
      opacity: 0.66,
      depthWrite: false
    });
    var clouds = new THREE.Mesh(new THREE.SphereGeometry(R * 1.006, 72, 72), cloudMat);
    world.add(clouds);

    var halo = new THREE.Mesh(
      new THREE.SphereGeometry(R * 1.09, 48, 48),
      new THREE.MeshBasicMaterial({
        color: 0x8FC0F0,
        transparent: true,
        opacity: 0.16,
        side: THREE.BackSide,
        depthWrite: false
      })
    );
    world.add(halo);

    var sun = new THREE.DirectionalLight(0xFFFFFF, 2.0);
    sun.position.set(-2.2, 1.3, 2.0);
    scene.add(sun);

    var fill = new THREE.DirectionalLight(0xDFE9FF, 0.5);
    fill.position.set(2.4, -0.8, 1.4);
    scene.add(fill);

    scene.add(new THREE.AmbientLight(0xFFFFFF, 0.5));

    var rx = 0;
    var ry = 0;
    var vx = 0;
    var vy = 0;
    var dist = 3.2;
    var auto = true;
    var dragging = false;
    var px = 0;
    var py = 0;
    var pinch = 0;

    function clampDist(v) {
      dist = Math.max(2.2, Math.min(5.4, v));
    }

    canvas.addEventListener('mousedown', function (e) {
      dragging = true;
      auto = false;
      px = e.clientX;
      py = e.clientY;
      e.preventDefault();
    });

    window.addEventListener('mousemove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - px;
      var dy = e.clientY - py;
      px = e.clientX;
      py = e.clientY;
      vy = dx * 0.006;
      vx = dy * 0.004;
      ry += vy;
      rx = Math.max(-1.1, Math.min(1.1, rx + vx));
    });

    window.addEventListener('mouseup', function () {
      if (!dragging) return;
      dragging = false;
      window.setTimeout(function () { auto = true; }, 2600);
    });

    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      clampDist(dist + e.deltaY * 0.0016);
    }, { passive: false });

    canvas.addEventListener('touchstart', function (e) {
      auto = false;
      if (e.touches.length === 1) {
        dragging = true;
        px = e.touches[0].clientX;
        py = e.touches[0].clientY;
      } else if (e.touches.length === 2) {
        dragging = false;
        pinch = Math.sqrt(
          Math.pow(e.touches[0].clientX - e.touches[1].clientX, 2) +
          Math.pow(e.touches[0].clientY - e.touches[1].clientY, 2)
        );
      }
    }, { passive: true });

    canvas.addEventListener('touchmove', function (e) {
      if (e.touches.length === 1 && dragging) {
        var dx = e.touches[0].clientX - px;
        var dy = e.touches[0].clientY - py;
        px = e.touches[0].clientX;
        py = e.touches[0].clientY;
        vy = dx * 0.006;
        vx = dy * 0.004;
        ry += vy;
        rx = Math.max(-1.1, Math.min(1.1, rx + vx));
        e.preventDefault();
      } else if (e.touches.length === 2) {
        var d = Math.sqrt(
          Math.pow(e.touches[0].clientX - e.touches[1].clientX, 2) +
          Math.pow(e.touches[0].clientY - e.touches[1].clientY, 2)
        );
        if (pinch > 0 && d > 0) clampDist(dist * (pinch / d));
        pinch = d;
        e.preventDefault();
      }
    }, { passive: false });

    canvas.addEventListener('touchend', function (e) {
      if (e.touches.length === 0) {
        dragging = false;
        pinch = 0;
        window.setTimeout(function () { auto = true; }, 2600);
      }
    }, { passive: true });

    function resize() {
      var w = Math.max(1, host.clientWidth);
      var h = Math.max(1, host.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }

    resize();
    window.addEventListener('resize', resize);
    if ('ResizeObserver' in window) {
      new ResizeObserver(resize).observe(host);
    }

    var ready = false;
    var last = 0;

    function frame(now) {
      window.requestAnimationFrame(frame);

      var dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;

      if (auto) {
        ry += dt * 0.12;
        vy = 0;
        vx = 0;
      } else if (!dragging) {
        ry += vy;
        vy *= 0.93;
      }

      world.rotation.y = ry;
      world.rotation.x = rx;
      clouds.rotation.y += dt * 0.012;
      camera.position.z = dist;

      renderer.render(scene, camera);

      if (!ready) {
        ready = true;
        host.classList.add('is-ready');
        note('地球已渲染');
        window.setTimeout(function () {
          var p = host.querySelector('.globe-note');
          if (p) p.textContent = '';
        }, 2600);
      }
    }

    window.requestAnimationFrame(frame);
  }

  next();
})();
