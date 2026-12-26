import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import labelUrl from "@/assets/login/mug-name.webp";
import modelUrl from "@/assets/login/study-room.glb?url";
import propsUrl from "@/assets/login/room-props.webp";
import roomUrl from "@/assets/login/room-desk.webp";
import screenUrl from "@/assets/login/study-screen.webp";
import still from "@/assets/login/room-still.webp";
import wallUrl from "@/assets/login/room-wall.webp";

// The Blender camera, in three.js axes. The picture is composed for 16:9 and then cropped like `object-fit: cover`.
const EYE = new THREE.Vector3(1.65, 3.5, 9.9);
const LOOK = new THREE.Vector3(1.65, 2.3, -0.1);
const RATIO = 16 / 9;
const FOV = THREE.MathUtils.radToDeg(2 * Math.atan(36 / RATIO / 2 / 28));
const LIFT = 0.05; // lens shift, as a share of the full width
/**
 * Width of the picture and how much of its left is cropped. The CSS decides both (--pic and --crop on .auth-shell),
 * because the sign-in card is placed against the same picture.
 */
const framing = (frame: HTMLElement) => ({ fullW: frame.offsetWidth, left: -frame.offsetLeft });

/**
 * The study room behind the sign-in page, as a live 3D model. Its light is baked in Blender, so it costs very
 * little to draw. The view leans with the pointer, and can be dragged a little: it eases back when let go.
 */
export default function StudyRoom() {
  const host = useRef<HTMLDivElement>(null);
  const pic = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    const el = host.current;
    const frameEl = pic.current;
    if (!el || !frameEl) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      setState("failed");
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const canvas = renderer.domElement;
    el.appendChild(canvas);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0b0a16");
    const camera = new THREE.PerspectiveCamera(FOV, RATIO, 0.5, 60);
    const orbit = new THREE.Spherical().setFromVector3(EYE.clone().sub(LOOK));
    const home = orbit.clone();
    const pointer = { x: 0, y: 0 };
    const turn = { x: 0, y: 0 }; // what the user dragged
    const now = { x: 0, y: 0 };

    let alive = true, ready = false, frame = 0, last = 0, slow = 0;

    const draw = () => {
      orbit.theta = home.theta + now.x;
      orbit.phi = home.phi + now.y;
      camera.position.setFromSpherical(orbit).add(LOOK);
      camera.lookAt(LOOK);
      renderer.render(scene, camera);
    };
    const tick = (stamp: number) => {
      const gap = stamp - last;
      last = stamp;
      if (gap < 1000) slow = gap > 90 ? slow + 1 : 0;
      if (slow > 25) {
        setState("failed");
        return;
      }
      const dx = turn.x - pointer.x * 0.07 - now.x;
      const dy = turn.y - pointer.y * 0.025 - now.y;
      // Nothing is animated in the room itself, so stop drawing once the view has settled.
      if (Math.abs(dx) + Math.abs(dy) > 0.0002) {
        now.x += dx * 0.07;
        now.y += dy * 0.07;
        draw();
      }
      frame = requestAnimationFrame(tick);
    };

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = el;
      if (!w || !h) return;
      renderer.setSize(w, h);
      const { fullW, left } = framing(frameEl);
      const fullH = fullW / RATIO;
      camera.setViewOffset(fullW, fullH, left, fullH - h - fullW * LIFT, w, h);
      if (ready) draw();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(el);

    let held: { x: number; y: number } | null = null;
    const onMove = (event: PointerEvent) => {
      pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
      if (!held) return;
      turn.x = THREE.MathUtils.clamp(turn.x - (event.clientX - held.x) * 0.0006, -0.1, 0.1);
      turn.y = THREE.MathUtils.clamp(turn.y - (event.clientY - held.y) * 0.0004, -0.05, 0.02);
      held = { x: event.clientX, y: event.clientY };
      if (calm) {
        now.x = turn.x;
        now.y = turn.y;
        if (ready) draw();
      }
    };
    const onDown = (event: PointerEvent) => {
      held = { x: event.clientX, y: event.clientY };
      canvas.setPointerCapture(event.pointerId);
    };
    const onUp = () => {
      if (!held) return;
      held = null;
      turn.x = 0;
      turn.y = 0;
      if (calm) {
        now.x = 0;
        now.y = 0;
        if (ready) draw();
      }
    };
    canvas.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);

    const loader = new THREE.TextureLoader();
    const load = async (url: string) => {
      const map = await loader.loadAsync(url);
      map.flipY = false;
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = renderer.capabilities.getMaxAnisotropy();
      return map;
    };
    Promise.all([new GLTFLoader().loadAsync(modelUrl), load(propsUrl), load(roomUrl), load(wallUrl), load(screenUrl), load(labelUrl)])
      .then(([gltf, props, room, wall, screen, label]) => {
        if (!alive) return;
        const maps: Record<string, THREE.Texture> = { props, room, wall, screen, label };
        gltf.scene.traverse((node) => {
          const mesh = node as THREE.Mesh;
          if (!mesh.isMesh) return;
          const map = maps[mesh.name];
          mesh.material = map
            ? new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide })
            : new THREE.MeshBasicMaterial({ color: "#e4ff7a" });
          if (mesh.name === "label") {
            // The printed name lies right on the mug, so pull it forward a little to keep it from sinking in.
            Object.assign(mesh.material, { transparent: true, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -40 });
          }
        });
        scene.add(gltf.scene);
        ready = true;
        draw();
        setState("ready");
        if (!calm) frame = requestAnimationFrame(tick);
      })
      .catch(() => alive && setState("failed"));

    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      scene.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        const material = mesh.material as THREE.MeshBasicMaterial;
        material.map?.dispose();
        material.dispose();
      });
      renderer.dispose();
      canvas.remove();
    };
  }, []);

  return (
    <div ref={host} className={`kvl-room ${state}`} aria-hidden>
      <div ref={pic} className="kvl-pic" />
      {state === "failed" ? <img src={still} alt="" /> : null}
    </div>
  );
}
