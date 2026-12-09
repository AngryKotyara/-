import * as THREE from "./three.js";
import { GLTFLoader } from "./GLTFLoader.js";
import { OrbitControls } from "./OrbitControls.js";

export async function createViewer(host, atlas, setPins, onContextLost) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2", { antialias: true, alpha: true });
  if (!context) {
    throw Object.assign(new Error("WebGL 2 not available"), { name: "WebGLUnavailable" });
  }

  const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.24;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  canvas.setAttribute("aria-label", "Вращаемая модель дома");
  host.replaceChildren(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 100);
  const controls = new OrbitControls(camera, canvas);
  controls.enabled = false;
  controls.enablePan = false;
  controls.minZoom = .72;
  controls.maxZoom = 2;
  controls.minPolarAngle = .29;
  controls.maxPolarAngle = Math.PI / 2 - .065;
  controls.target.fromArray(atlas.target);

  scene.add(new THREE.HemisphereLight(0xdbe9ff, 0x6b5948, 2.2));
  const sun = new THREE.DirectionalLight(0xffe4bb, 3.25);
  sun.position.set(-7, 14, 11);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: .2, far: 39 });
  sun.shadow.normalBias = .02;
  sun.shadow.bias = -.0004;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0xbddaff, 1.8);
  rim.position.set(9, 9, -8);
  scene.add(rim);

  try {
    const { scene: house } = await new GLTFLoader().loadAsync("assets/atlas/house.glb");
    house.traverse(object => {
      if (!object.isMesh) return;
      object.receiveShadow = true;
      object.castShadow = !object.material.transparent;
    });
    scene.add(house);
  } catch (error) {
    controls.dispose();
    renderer.dispose();
    canvas.remove();
    throw error;
  }

  const points = atlas.views.map(view => Object.fromEntries(Object.entries(view.anchors)
    .map(([key, anchor]) => [key, new THREE.Vector3(...anchor.point)])));
  const direction = new THREE.Vector3();
  const projected = new THREE.Vector3();
  let active = false;

  function draw() {
    if (!active) return;
    renderer.render(scene, camera);
    camera.getWorldDirection(direction);
    const anchors = points[direction.x < 0 ? 0 : 1];
    const result = {};
    for (const [key, point] of Object.entries(anchors)) {
      projected.copy(point).project(camera);
      result[key] = { uv: [(projected.x + 1) / 2, (1 - projected.y) / 2] };
    }
    setPins(result);
  }

  function resize() {
    if (!active || !host.clientWidth || !host.clientHeight) return;
    const halfWidth = atlas.span / 2;
    const halfHeight = halfWidth * host.clientHeight / host.clientWidth;
    Object.assign(camera, { left: -halfWidth, right: halfWidth, top: halfHeight, bottom: -halfHeight });
    camera.updateProjectionMatrix();
    renderer.setSize(host.clientWidth, host.clientHeight, false);
    draw();
  }

  controls.addEventListener("change", draw);
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    active = false;
    onContextLost();
  });

  return {
    show(view) {
      active = false;
      camera.position.fromArray(view.camera);
      camera.zoom = 1;
      controls.target.fromArray(atlas.target);
      controls.enabled = true;
      controls.update();
      active = true;
      resize();
    },
    pause() {
      active = false;
      controls.enabled = false;
    },
    resize,
  };
}
