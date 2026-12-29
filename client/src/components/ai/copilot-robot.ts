import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

/** What the robot is doing: waiting, listening while the chat is open, or reading for an answer. */
export type RobotMood = "idle" | "open" | "thinking";

/** How much of the robot is shown. */
export type RobotForm = "head" | "bust" | "full";

const EMERALD = "#4fe0a0";

function buildRobot(form: RobotForm) {
  const head = new THREE.Group();
  const shell = new THREE.MeshPhysicalMaterial({ color: "#c9c9d6", metalness: 0.55, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.2 });
  const dark = new THREE.MeshPhysicalMaterial({ color: "#23222e", metalness: 0.7, roughness: 0.35 });
  const glass = new THREE.MeshPhysicalMaterial({ color: "#060609", roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05 });
  const light = new THREE.MeshBasicMaterial({ color: EMERALD, toneMapped: false });
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = head) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  add(new RoundedBoxGeometry(2.3, 1.62, 1.6, 12, 0.6), shell);
  add(new RoundedBoxGeometry(1.9, 1.0, 0.5, 12, 0.24), dark, 0, 0.02, 0.585); // bezel
  add(new RoundedBoxGeometry(1.78, 0.88, 0.5, 12, 0.24), glass, 0, 0.02, 0.63);
  for (const side of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.36, 0.36, 0.2, 48), dark, side * 1.17, 0, 0).rotation.z = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.25, 0.27, 0.1, 48), shell, side * 1.3, 0, 0).rotation.z = Math.PI / 2;
    add(new THREE.TorusGeometry(0.31, 0.022, 12, 48), light, side * 1.275, 0, 0).rotation.y = Math.PI / 2;
  }

  const eyes = new THREE.Group();
  eyes.position.set(0, 0.02, 0.895);
  head.add(eyes);
  const pair = [-1, 1].map((side) => {
    const eye = add(new THREE.CapsuleGeometry(0.105, 0.24, 8, 20), light, side * 0.36, 0, 0, eyes);
    eye.scale.z = 0.25;
    return eye;
  });

  const robot = new THREE.Group();
  robot.add(head);
  const arms: THREE.Group[] = [];
  if (form !== "head") {
    const body = new THREE.Group();
    body.position.y = -0.95;
    robot.add(body);
    add(new THREE.CylinderGeometry(0.34, 0.4, 0.4, 40), dark, 0, 0.05, 0, body);
    // Chest, narrower at the waist
    const chest = new RoundedBoxGeometry(2.05, 1.75, 1.15, 14, 0.42);
    const at = chest.attributes.position;
    for (let i = 0; i < at.count; i++) at.setX(i, at.getX(i) * (0.84 + 0.18 * (at.getY(i) / 0.875)));
    chest.computeVertexNormals();
    add(chest, shell, 0, -0.98, 0, body);
    add(new RoundedBoxGeometry(0.62, 0.075, 0.08, 6, 0.035), light, 0, -0.62, 0.585, body);
    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(side * 1.2, -0.48, 0);
      arm.rotation.z = side * 0.13;
      body.add(arm);
      add(new THREE.SphereGeometry(0.3, 32, 32), dark, 0, 0, 0, arm);
      add(new THREE.CapsuleGeometry(0.2, 0.42, 10, 28), shell, side * 0.05, -0.5, 0, arm);
      add(new THREE.SphereGeometry(0.17, 24, 24), dark, side * 0.05, -0.92, 0, arm);
      add(new THREE.CapsuleGeometry(0.21, 0.4, 10, 28), shell, side * 0.05, -1.3, 0.06, arm);
      arms.push(arm);
    }
    if (form === "full") {
      add(new RoundedBoxGeometry(1.25, 0.42, 0.85, 10, 0.18), dark, 0, -1.98, 0, body);
      for (const side of [-1, 1]) {
        add(new THREE.CapsuleGeometry(0.25, 0.4, 10, 28), shell, side * 0.36, -2.48, 0, body);
        add(new THREE.SphereGeometry(0.2, 24, 24), dark, side * 0.36, -2.92, 0, body);
        add(new THREE.CapsuleGeometry(0.26, 0.4, 10, 28), shell, side * 0.36, -3.36, 0, body);
        add(new RoundedBoxGeometry(0.6, 0.32, 0.95, 10, 0.15), dark, side * 0.38, -3.86, 0.14, body);
      }
    }
  }
  return { robot, head, eyes, pair, arms };
}

/** Draws the robot into `host`. Throws when the browser has no WebGL. */
export function startRobot(host: HTMLElement, size: number, calm: boolean, form: RobotForm = "head") {
  const height = form === "full" ? Math.round(size * 1.55) : size;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(size, height);
  renderer.toneMapping = THREE.NeutralToneMapping;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  scene.environment = env.texture;
  scene.environmentIntensity = 0.6;
  const key = new THREE.DirectionalLight("#ffffff", 1.9);
  key.position.set(-2.5, 4, 4);
  const rim = new THREE.DirectionalLight("#8d7dff", 3);
  rim.position.set(4, 0.5, -2.5);
  scene.add(key, rim);

  const { robot, head, eyes, pair, arms } = buildRobot(form);
  scene.add(robot);
  const camera = new THREE.PerspectiveCamera(24, size / height, 0.1, 60);
  const [y0, far] = { head: [0, 7.4], bust: [-0.8, 8.9], full: [-2.05, 15.2] }[form];
  camera.position.set(0, y0 + 0.1, far);

  let mood: RobotMood = "idle";
  let nod = -1; // seconds since an answer arrived; below 0 = not nodding
  let blinkAt = 2.5;
  let blink = -1;
  let frame = 0;
  let last = 0;
  let clock = 0;
  let spin = calm ? 1 : 0; // the hello turn when it first appears
  const look = { x: 0, y: 0 };
  const pointer = { x: 0, y: 0, moved: -10 };

  const onMove = (e: PointerEvent) => {
    const box = host.getBoundingClientRect();
    pointer.x = THREE.MathUtils.clamp((e.clientX - box.left - box.width / 2) / 500, -1, 1);
    pointer.y = THREE.MathUtils.clamp((e.clientY - box.top - box.height / 2) / 420, -1, 1);
    pointer.moved = clock;
  };

  const draw = (dt: number) => {
    clock += dt;
    let x = 0;
    let y = 0;
    if (mood === "thinking") {
      // Reads line by line along the chat below it.
      const line = (clock * 0.7) % 1;
      x = -0.55 + line * 1.1;
      y = 0.55;
    } else if (clock - pointer.moved < 4) {
      x = pointer.x;
      y = pointer.y;
    } else if (mood === "idle") {
      x = Math.sin(clock * 0.45) * 0.35; // nothing going on: a slow look around
    }
    const ease = 1 - Math.exp(-dt * (mood === "thinking" ? 9 : 5));
    look.x += (x - look.x) * ease;
    look.y += (y - look.y) * ease;

    if (spin < 1) spin = Math.min(1, spin + dt / 1.1);
    const turn = (1 - spin) ** 3 * -Math.PI * 2;
    if (nod >= 0 && (nod += dt) > 0.7) nod = -1;
    head.rotation.y = look.x * 0.55 + turn;
    head.rotation.x = look.y * 0.32 + (nod >= 0 ? Math.sin((nod / 0.7) * Math.PI * 2) * 0.16 : 0);
    robot.position.y = calm ? 0 : Math.sin(clock * 1.2) * 0.035;
    if (form !== "head") robot.rotation.y = look.x * 0.18;
    arms.forEach((arm, i) => (arm.rotation.x = Math.sin(clock * 1.2 + i) * 0.05));
    eyes.position.x = look.x * 0.2;
    eyes.position.y = 0.02 - look.y * 0.1;

    if (blink < 0 && clock > blinkAt) blink = 0;
    let lid = 1;
    if (blink >= 0) {
      blink += dt;
      lid = Math.max(0.08, Math.abs(blink - 0.08) / 0.08);
      if (blink > 0.16) {
        blink = -1;
        lid = 1;
        blinkAt = clock + 2.5 + Math.random() * 3.5;
      }
    }
    for (const eye of pair) eye.scale.y = Math.min(lid, 1) * (mood === "thinking" ? 0.62 : 1);
    renderer.render(scene, camera);
  };

  const tick = (stamp: number) => {
    frame = requestAnimationFrame(tick);
    if (stamp - last < 30) return; // about 30 frames a second is plenty at this size
    const dt = Math.min((stamp - last) / 1000, 0.1);
    last = stamp;
    draw(dt);
  };

  if (calm) draw(0);
  else {
    window.addEventListener("pointermove", onMove, { passive: true });
    frame = requestAnimationFrame(tick);
  }

  return {
    setMood(next: RobotMood) {
      if (mood === "thinking" && next !== "thinking") nod = 0;
      mood = next;
    },
    stop() {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      scene.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      });
      env.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
