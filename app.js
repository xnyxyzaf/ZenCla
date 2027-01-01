/* ZenCla 地球交互模块
 * 基于 three.js，支持鼠标拖拽旋转、滚轮/双指缩放
 * 贴图与库均走多 CDN 源兜底，优先国内稳定源
 */
(function () {
  const globeWrap = document.getElementById('globe');
  const canvas = document.getElementById('globe-canvas');
  const note = document.getElementById('globe-note');

  if (!globeWrap || !canvas) return;

  // three.js 多源兜底加载
  const THREE_SOURCES = [
    'https://cdn.staticfile.org/three.js/r147/three.min.js',
    'https://cdn.bootcdn.net/ajax/libs/three.js/r147/three.min.js',
    'https://unpkg.com/three@0.147.0/build/three.min.js',
    'https://cdn.jsdelivr.net/npm/three@0.147.0/build/three.min.js',
    'https://cdn.baomitu.com/three.js/r147/three.min.js'
  ];

  // 贴图多源兜底（国内优先）
  const TEXTURE_SOURCES = {
    map: [
      'https://cdn.staticfile.org/three.js/r147/examples/textures/earth_atmos_2048.jpg',
      'https://cdn.bootcdn.net/ajax/libs/three.js/r147/examples/textures/earth_atmos_2048.jpg',
      'https://unpkg.com/three@0.147.0/examples/textures/earth_atmos_2048.jpg',
      'https://cdn.jsdelivr.net/npm/three@0.147.0/examples/textures/earth_atmos_2048.jpg'
    ],
    clouds: [
      'https://cdn.staticfile.org/three.js/r147/examples/textures/earth_clouds_1024.png',
      'https://cdn.bootcdn.net/ajax/libs/three.js/r147/examples/textures/earth_clouds_1024.png',
      'https://unpkg.com/three@0.147.0/examples/textures/earth_clouds_1024.png',
      'https://cdn.jsdelivr.net/npm/three@0.147.0/examples/textures/earth_clouds_1024.png'
    ]
  };

  function loadScript(urls, index = 0) {
    return new Promise((resolve, reject) => {
      if (index >= urls.length) {
        reject(new Error('所有 three.js CDN 源均加载失败'));
        return;
      }
      const script = document.createElement('script');
      script.src = urls[index];
      script.onload = () => resolve();
      script.onerror = () => {
        console.warn('three.js 源加载失败，尝试下一个：', urls[index]);
        loadScript(urls, index + 1).then(resolve).catch(reject);
      };
      document.head.appendChild(script);
    });
  }

  function loadTextureMultiSource(urls, crossOrigin = 'anonymous') {
    return new Promise((resolve, reject) => {
      if (!urls || urls.length === 0) {
        reject(new Error('无可用贴图源'));
        return;
      }
      const loader = new THREE.TextureLoader();
      loader.crossOrigin = crossOrigin;

      function tryLoad(index) {
        if (index >= urls.length) {
          reject(new Error('所有贴图源均加载失败'));
          return;
        }
        loader.load(
          urls[index],
          (texture) => resolve(texture),
          undefined,
          () => {
            console.warn('贴图源加载失败，尝试下一个：', urls[index]);
            tryLoad(index + 1);
          }
        );
      }
      tryLoad(0);
    });
  }

  function init() {
    if (typeof THREE === 'undefined') {
      note.textContent = '3D 引擎加载失败，请检查网络后刷新';
      return;
    }

    const width = globeWrap.clientWidth;
    const height = globeWrap.clientHeight;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    camera.position.z = 3;

    const renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    // 地球
    const geometry = new THREE.SphereGeometry(1, 64, 64);
    const material = new THREE.MeshPhongMaterial({
      color: 0x2a6dd4,
      shininess: 5,
      specular: 0x111111
    });
    const earth = new THREE.Mesh(geometry, material);
    scene.add(earth);

    // 云层
    const cloudGeometry = new THREE.SphereGeometry(1.01, 64, 64);
    const cloudMaterial = new THREE.MeshLambertMaterial({
      transparent: true,
      opacity: 0.8
    });
    const clouds = new THREE.Mesh(cloudGeometry, cloudMaterial);
    scene.add(clouds);

    // 灯光
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambientLight);
    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(5, 3, 5);
    scene.add(directionalLight);

    // 加载贴图（多源兜底）
    note.textContent = '正在加载地球贴图…';

    Promise.all([
      loadTextureMultiSource(TEXTURE_SOURCES.map),
      loadTextureMultiSource(TEXTURE_SOURCES.clouds)
    ])
      .then(([mapTexture, cloudsTexture]) => {
        material.map = mapTexture;
        material.color.set(0xffffff);
        material.needsUpdate = true;
        cloudMaterial.map = cloudsTexture;
        cloudMaterial.needsUpdate = true;
        note.textContent = '拖拽旋转 · 滚轮缩放';
      })
      .catch((err) => {
        console.warn('贴图加载失败，使用纯色地球：', err);
        note.textContent = '贴图加载失败，已使用简化模式';
      });

    // 交互：拖拽旋转
    let isDragging = false;
    let previousMousePosition = { x: 0, y: 0 };
    let rotationVelocity = { x: 0, y: 0 };

    function onPointerDown(e) {
      isDragging = true;
      const point = e.touches ? e.touches[0] : e;
      previousMousePosition = { x: point.clientX, y: point.clientY };
      rotationVelocity = { x: 0, y: 0 };
    }

    function onPointerMove(e) {
      if (!isDragging) return;
      const point = e.touches ? e.touches[0] : e;
      const deltaX = point.clientX - previousMousePosition.x;
      const deltaY = point.clientY - previousMousePosition.y;

      earth.rotation.y += deltaX * 0.005;
      earth.rotation.x += deltaY * 0.005;
      clouds.rotation.y = earth.rotation.y;
      clouds.rotation.x = earth.rotation.x;

      rotationVelocity = { x: deltaY * 0.005, y: deltaX * 0.005 };
      previousMousePosition = { x: point.clientX, y: point.clientY };
    }

    function onPointerUp() {
      isDragging = false;
    }

    canvas.addEventListener('mousedown', onPointerDown);
    canvas.addEventListener('mousemove', onPointerMove);
    canvas.addEventListener('mouseup', onPointerUp);
    canvas.addEventListener('mouseleave', onPointerUp);

    canvas.addEventListener('touchstart', onPointerDown, { passive: true });
    canvas.addEventListener('touchmove', onPointerMove, { passive: true });
    canvas.addEventListener('touchend', onPointerUp);

    // 交互：缩放
    function onWheel(e) {
      e.preventDefault();
      camera.position.z += e.deltaY * 0.002;
      camera.position.z = Math.max(1.5, Math.min(6, camera.position.z));
    }
    canvas.addEventListener('wheel', onWheel, { passive: false });

    // 双指缩放
    let initialPinchDistance = 0;
    canvas.addEventListener('touchstart', (e) => {
      if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        initialPinchDistance = Math.sqrt(dx * dx + dy * dy);
      }
    }, { passive: true });

    canvas.addEventListener('touchmove', (e) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const distance = Math.sqrt(dx * dx + dy * dy);
        const delta = initialPinchDistance - distance;
        camera.position.z += delta * 0.01;
        camera.position.z = Math.max(1.5, Math.min(6, camera.position.z));
        initialPinchDistance = distance;
      }
    }, { passive: false });

    // 自动旋转 + 惯性
    function animate() {
      requestAnimationFrame(animate);

      if (!isDragging) {
        earth.rotation.y += 0.001 + rotationVelocity.y * 0.95;
        earth.rotation.x += rotationVelocity.x * 0.95;
        rotationVelocity.x *= 0.95;
        rotationVelocity.y *= 0.95;
      }
      clouds.rotation.y = earth.rotation.y;
      clouds.rotation.x = earth.rotation.x;

      renderer.render(scene, camera);
    }
    animate();

    // 响应式
    window.addEventListener('resize', () => {
      const w = globeWrap.clientWidth;
      const h = globeWrap.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
  }

  // 启动：先加载 three.js，再初始化
  loadScript(THREE_SOURCES)
    .then(init)
    .catch((err) => {
      console.error(err);
      if (note) note.textContent = '3D 引擎加载失败，请检查网络后刷新';
    });
})();
