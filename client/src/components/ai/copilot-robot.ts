import * as THREE from "three";
import bodyUrl from "@/assets/copilot/astra/body.json?url";
import headUrl from "@/assets/copilot/astra/head.bin?url";
import frontUrl from "@/assets/copilot/astra/front.webp";
import backUrl from "@/assets/copilot/astra/back.webp";
import sideArmUrl from "@/assets/copilot/astra/side-arm.webp";
import sideLegUrl from "@/assets/copilot/astra/side-leg.webp";
import platesFrontUrl from "@/assets/copilot/astra/plates-front.webp";
import platesBackUrl from "@/assets/copilot/astra/plates-back.webp";
import platesSideUrl from "@/assets/copilot/astra/plates-side.webp";
import headColorUrl from "@/assets/copilot/astra/head-color.webp";
import headNormalUrl from "@/assets/copilot/astra/head-normal.webp";
import headSurfaceUrl from "@/assets/copilot/astra/head-surface.webp";
import headGlowUrl from "@/assets/copilot/astra/head-glow.webp";

/** What the robot is doing: waiting, listening while the chat is open, or reading for an answer. */
export type RobotMood = "idle" | "open" | "thinking";

/** How much of the robot is shown. */
export type RobotForm = "head" | "bust" | "stage";

/*
 * Astra is measured from five pictures of one design. Units are picture pixels: x from the middle
 * line, y downwards from the top, z from the side picture. Each body part is a stack of rounded
 * cross-sections; its surface is painted from the front, back and side pictures.
 */
type Row = [y: number, left: number, right: number];
type Depth = [y: number, front: number, back: number][];
type PartName = "torso" | "armL" | "armR" | "legL" | "legR";

const MIDDLE_X = 512;
const MIDDLE_Z = 520;
const NECK_Y = 185;
const HEAD_ROWS = 150;
const HEAD_COLUMNS = 181;

const TORSO: Depth = [[178, 500, 556], [205, 496, 574], [230, 478, 606], [260, 442, 630], [300, 414, 642], [340, 401, 645], [380, 403, 640], [410, 418, 632], [440, 425, 620], [480, 431, 592], [520, 433, 566], [560, 432, 566], [600, 430, 590], [640, 431, 603], [680, 438, 602], [715, 462, 588], [727, 486, 562]];
const ARM: Depth = [[256, 514, 604], [264, 502, 616], [300, 497, 620], [335, 506, 616], [352, 522, 612], [372, 525, 615], [420, 525, 620], [455, 536, 612], [475, 552, 604], [495, 560, 603], [510, 552, 611], [540, 534, 614], [600, 530, 606], [650, 524, 586], [690, 516, 570], [708, 512, 558], [735, 492, 564], [780, 484, 565], [815, 490, 562], [826, 500, 550]];
const LEG: Depth = [[606, 450, 575], [640, 441, 590], [700, 433, 584], [760, 432, 584], [820, 436, 584], [880, 449, 577], [920, 456, 570], [960, 459, 560], [1000, 459, 562], [1040, 470, 590], [1080, 482, 615], [1120, 492, 620], [1180, 508, 612], [1240, 514, 603], [1300, 514, 598], [1340, 514, 600], [1368, 500, 604], [1395, 482, 612], [1425, 440, 628], [1450, 402, 634], [1470, 389, 636], [1497, 389, 636]];

/** What each form shows: middle height, height and width, and how far Astra stands turned. */
const FRAME: Record<RobotForm, [middle: number, height: number, width: number, turn: number]> = {
  head: [-150, 290, 215, -0.22],
  bust: [-196, 390, 440, -0.3],
  stage: [-288, 690, 470, -0.34],
};

/**
 * Shares one surface between the front, back and side pictures, by the way it faces. Next to each
 * picture there is a plate map with four squares: lean to the side, lean up, height, and metal.
 */
const PLACES = `
uniform sampler2D platesFront, platesBack, platesSide;
uniform float sideReach;
varying vec3 vPlace, vFacing;
const vec4 WIDE = vec4(200., 824., 170., 690.), NARROW = vec4(360., 680., 170., 690.);
vec3 shares(vec3 place, vec3 facing) {
  float y = -place.y;
  // The arm covers part of the torso in the side picture, so the torso uses only what lies in front of it.
  float covered = y < 236. ? 700. : y < 395. ? 488. : y < 610. ? 522. : 506.;
  float fromSide = abs(facing.x) * (sideReach > .5 ? 1. : smoothstep(0., 10., covered - 520. + place.z));
  vec3 share = pow(vec3(max(facing.z, 0.), max(-facing.z, 0.), fromSide), vec3(7.));
  share /= share.x + share.y + share.z + 1e-5;
  return share.x + share.y + share.z < .5 ? vec3(step(0., facing.z), 1. - step(0., facing.z), 0.) : share;
}
vec2 square(vec4 area, vec2 p, vec2 which) {
  vec2 at = (clamp((p - area.xz) / (area.yw - area.xz), .012, .988) + which) * .5;
  return vec2(at.x, 1. - at.y);
}
float plates(sampler2D from, vec4 area, vec2 p, vec2 which) {
  return texture2D(from, square(area, p, which)).r;
}
/** Height of the plates; a softer one moves the points, so edges never turn into steps. */
float heightAt(vec3 place, vec3 share, float soft) {
  float y = -place.y;
  float h = textureLod(platesFront, square(WIDE, vec2(place.x + 512., y), vec2(0., 1.)), soft).r * share.x
    + textureLod(platesBack, square(WIDE, vec2(512. - place.x, y), vec2(0., 1.)), max(soft - 1., 0.)).r * share.y
    + textureLod(platesSide, square(NARROW, vec2(520. - place.z, y), vec2(0., 1.)), soft).r * share.z;
  return (h * 6. - 1.) * smoothstep(688., 655., y);
}`;

const PAINT = `
uniform sampler2D front, back, side;
uniform mat3 normalMatrix;
uniform float glow;
vec3 picture(sampler2D from, vec2 p) { return texture2D(from, vec2(p.x / 1024., 1. - p.y / 1536.)).rgb; }`;

/** The body as metal: every plate has its own height, lean and material, and only the studio lights it. */
function buildSkin(uniforms: Record<string, { value: unknown }>) {
  const skin = new THREE.MeshPhysicalMaterial({ metalness: 1, roughness: 1, side: THREE.DoubleSide, specularIntensity: 0.5, clearcoat: 0.2, clearcoatRoughness: 0.25 });
  skin.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${PLACES}`)
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vPlace = position;
        vFacing = normal;
        transformed += normal * heightAt(position, shares(position, normal), 3.6) * 1.7; // plates really stand out`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${PLACES}\n${PAINT}`)
      .replace(
        "#include <map_fragment>",
        `float y = -vPlace.y;
        vec3 facing = normalize(vFacing);
        vec3 share = shares(vPlace, facing);
        vec2 pf = vec2(vPlace.x + 512., y), pb = vec2(512. - vPlace.x, y), ps = vec2(520. - vPlace.z, y);
        vec3 painted = picture(front, pf) * share.x + picture(back, pb) * share.y + picture(side, ps) * share.z;
        float bright = dot(painted, vec3(.299, .587, .114));
        float metal = plates(platesFront, WIDE, pf, vec2(1.)) * share.x + plates(platesBack, WIDE, pb, vec2(1.)) * share.y + plates(platesSide, NARROW, ps, vec2(1.)) * share.z;
        // Under the arms the pictures show the arm, not the torso: that stays plain black.
        float hidden = sideReach > .5 ? 0. : smoothstep(.5, .78, abs(facing.x)) * smoothstep(405., 440., y) * smoothstep(605., 570., y);
        metal = mix(metal, .35, hidden);
        float mapped = smoothstep(688., 655., y); // the maps end at the thighs; the picture goes on below
        float steel = mix(smoothstep(.16, .42, bright), smoothstep(.6, .95, metal), mapped);
        float gun = smoothstep(.36, .55, metal) * (1. - steel) * mapped;
        float red = mix(smoothstep(.1, .3, painted.r - max(painted.g, painted.b)), smoothstep(.24, .06, metal), mapped);
        float raised = heightAt(vPlace, share, 0.) * (1. - hidden);
        float groove = mix(1., mix(.3, 1., smoothstep(-.9, .5, raised)), mapped);
        vec3 plain = pow(painted, vec3(2.2));
        vec3 flatColor = mix(mix(vec3(.022, .023, .027), vec3(.1, .102, .112), gun), vec3(.4, .41, .435), steel);
        flatColor = mix(flatColor, vec3(.36, .012, .02), red) * groove;
        flatColor *= mix(1., .3, red * smoothstep(40., 26., length((pf - vec2(511., 338.)) * vec2(1., .8))) * step(0., vFacing.z)); // the glass of the chest light
        diffuseColor.rgb = mix(mix(plain * .55, mix(vec3(.2), plain, .62) * 1.15, steel), flatColor, mapped);`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(mix(.5, .31, max(steel, gun * .6)), .34, red);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = mix(mix(.3, .95, max(steel, gun)), .6, red);")
      .replace(
        "#include <normal_fragment_maps>",
        `{ // the lean of each plate and its rounded edges
          vec2 f = vec2(plates(platesFront, WIDE, pf, vec2(0.)), plates(platesFront, WIDE, pf, vec2(1., 0.))) * 2.8 - 1.4;
          vec2 b = vec2(plates(platesBack, WIDE, pb, vec2(0.)), plates(platesBack, WIDE, pb, vec2(1., 0.))) * 2.8 - 1.4;
          vec2 s = vec2(plates(platesSide, NARROW, ps, vec2(0.)), plates(platesSide, NARROW, ps, vec2(1., 0.))) * 2.8 - 1.4;
          vec3 lean = vec3(f.x, f.y, 0.) * share.x + vec3(-b.x, b.y, 0.) * share.y + vec3(0., s.y, -s.x) * share.z;
          normal = normalize(normalMatrix * (facing + lean * mapped * (1. - hidden)));
        }`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `if (vFacing.z > 0.) { // the light in the chest
          float d = length((pf - vec2(511., 338.)) * vec2(1., .7));
          vec2 slit = abs(pf - vec2(511.5, 335.)) - vec2(2.2, 13.);
          totalEmissiveRadiance += vec3(1., .05, .03) * glow * exp(-d * d / 420.) * .55;
          totalEmissiveRadiance += vec3(1., .2, .16) * (glow + .6) * smoothstep(1.2, -.6, max(slit.x, slit.y)) * 2.4;
        }`,
      )
      .replace(
        "#include <opaque_fragment>",
        `{ // parts shade each other: the helmet over the neck, the arms and the sides of the chest
          float shade = sideReach > .5 && y < 560.
            ? 1. - .78 * smoothstep(-.1, .75, -facing.x * sign(vPlace.x)) * smoothstep(560., 440., y)
            : mix(.22, 1., smoothstep(188., 262., y)) * (1. - .72 * smoothstep(.5, .96, abs(facing.x)) * smoothstep(255., 300., y) * smoothstep(640., 520., y));
          outgoingLight *= shade;
        }
        #include <opaque_fragment>`,
      );
  };
  return skin;
}

const depthAt = (rows: Depth, y: number) => {
  let i = 0;
  while (i < rows.length - 2 && y > rows[i + 1][0]) i++;
  const [a, b] = [rows[i], rows[i + 1]];
  const t = THREE.MathUtils.clamp((y - a[0]) / (b[0] - a[0]), 0, 1);
  return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
};

/** One body part: rounded cross-sections, closed at both ends. */
function buildPart(rows: Row[], depth: Depth, roundness: number) {
  const around = 168;
  // Rows closer together, so the raised plates have points to stand on.
  const fine = rows.slice(0, -1).flatMap(([y, left, right], i) => {
    const [y2, left2, right2] = rows[i + 1];
    const steps = Math.max(1, Math.round((y2 - y) / 2.5));
    return Array.from({ length: steps }, (_, k): Row => [y + ((y2 - y) * k) / steps, left + ((left2 - left) * k) / steps, right + ((right2 - right) * k) / steps]);
  });
  const sections = [...fine, rows[rows.length - 1]].map(([y, left, right]) => {
    const [front, back] = depthAt(depth, y);
    return { y, x: (left + right) / 2 - MIDDLE_X, w: (right - left) / 2, z: MIDDLE_Z - (front + back) / 2, d: (back - front) / 2 };
  });
  // The measured outline shakes a little from row to row; on metal that would show as stripes.
  const keys = ["x", "w", "z", "d"] as const;
  const smooth = sections.map((s, i) => {
    const reach = Math.min(5, i, sections.length - 1 - i);
    const near = sections.slice(i - reach, i + reach + 1);
    return { ...s, ...Object.fromEntries(keys.map((k) => [k, near.reduce((sum, n) => sum + n[k], 0) / near.length])) };
  });
  const shrink = (s: (typeof sections)[number], k: number) => ({ ...s, w: s.w * k, d: s.d * k });
  const first = smooth[0];
  const final = smooth[smooth.length - 1];
  const all = [shrink(first, 0.001), shrink(first, 0.7), ...smooth, shrink(final, 0.7), shrink(final, 0.001)];

  const places: number[] = [];
  const index: number[] = [];
  for (const s of all) {
    for (let i = 0; i <= around; i++) {
      const angle = (i / around) * 2 * Math.PI;
      const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
      const k = (Math.abs(sin) ** roundness + Math.abs(cos) ** roundness) ** (-1 / roundness);
      places.push(s.x + sin * k * s.w, -s.y, s.z + cos * k * s.d);
    }
  }
  const ring = around + 1;
  for (let j = 0; j < all.length - 1; j++) {
    for (let i = 0; i < around; i++) {
      const q = j * ring + i;
      index.push(q, q + ring, q + 1, q + 1, q + ring, q + ring + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(places, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  // The ring starts and ends at the same place: share one normal there, so no line shows.
  const normals = geometry.attributes.normal;
  for (let j = 0; j < all.length; j++) {
    const [a, b] = [j * ring, j * ring + around];
    const n = new THREE.Vector3(normals.getX(a) + normals.getX(b), normals.getY(a) + normals.getY(b), normals.getZ(a) + normals.getZ(b)).normalize();
    normals.setXYZ(a, n.x, n.y, n.z);
    normals.setXYZ(b, n.x, n.y, n.z);
  }
  return geometry;
}

/** The helmet: a saved grid of points, in 1/64 units. */
function buildHead(points: Int16Array) {
  const uv: number[] = [];
  const index: number[] = [];
  for (let j = 0; j < HEAD_ROWS; j++) for (let i = 0; i < HEAD_COLUMNS; i++) uv.push(i / (HEAD_COLUMNS - 1), 1 - j / (HEAD_ROWS - 1));
  for (let j = 0; j < HEAD_ROWS - 1; j++) {
    for (let i = 0; i < HEAD_COLUMNS - 1; i++) {
      const a = j * HEAD_COLUMNS + i;
      index.push(a, a + HEAD_COLUMNS, a + 1, a + 1, a + HEAD_COLUMNS, a + HEAD_COLUMNS + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(points, (v) => v / 64), 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

const read = async (url: string) => {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`Astra file missing: ${url}`);
  return answer;
};

async function loadFiles() {
  const pictures = [frontUrl, backUrl, sideArmUrl, sideLegUrl, platesFrontUrl, platesBackUrl, platesSideUrl, headColorUrl, headNormalUrl, headSurfaceUrl, headGlowUrl];
  const loader = new THREE.TextureLoader();
  const [body, points, ...maps] = await Promise.all([
    read(bodyUrl).then((r) => r.json() as Promise<Record<PartName, Row[]>>),
    read(headUrl).then(async (r) => new Int16Array(await r.arrayBuffer())),
    ...pictures.map((url) => loader.loadAsync(url)),
  ] as const);
  return { body, points, images: (maps as THREE.Texture[]).map((map) => map.image as HTMLImageElement) };
}

let files: ReturnType<typeof loadFiles> | null = null;
/** Downloads Astra once; a failed download is tried again next time. */
const getFiles = () =>
  (files ??= loadFiles().catch((error) => {
    files = null;
    throw error;
  }));

/** A dark photo studio: a soft key light, a white edge on one side and a red one on the other. */
function buildStudio(renderer: THREE.WebGLRenderer) {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color(0.085, 0.088, 0.1);
  const box = (x: number, y: number, z: number, w: number, h: number, color: [number, number, number], power: number) => {
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(...color).multiplyScalar(power), side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    studio.add(mesh);
  };
  box(-6, 5, 5, 5, 7, [1, 1, 1.04], 5); // key
  box(1, 9, 1, 9, 7, [1, 1, 1.03], 2.4); // above
  box(-8, 0, -2, 2.4, 11, [0.92, 0.96, 1.1], 6); // white edge
  box(7.5, 1, -3, 3, 11, [1, 0.1, 0.13], 4.6); // red edge
  box(6, -1, 6, 2, 6, [1, 1, 1.04], 0.9);
  box(0, -7, 4, 12, 5, [0.8, 0.84, 1], 0.35);
  const maker = new THREE.PMREMGenerator(renderer);
  const light = maker.fromScene(studio, 0.015);
  maker.dispose();
  studio.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  });
  return light;
}

/** Draws the robot into `host`. Fails when the browser has no WebGL or a file does not load. */
export async function startRobot(host: HTMLElement, calm: boolean, form: RobotForm) {
  const { body, points, images } = await getFiles();

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio * 1.5, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  const env = buildStudio(renderer);
  scene.environment = env.texture;

  const textures = images.map((image) => {
    const texture = new THREE.Texture(image);
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    return texture;
  });
  const [front, back, sideArm, sideLeg, platesFront, platesBack, platesSide, color, normal, surface, glow] = textures;
  color.colorSpace = glow.colorSpace = THREE.SRGBColorSpace;

  const robot = new THREE.Group();
  const head = new THREE.Group();
  scene.add(robot);
  const chestGlow = { value: 0 };
  const skin = (side: THREE.Texture, sideReach: number, glow = { value: 0 }) => buildSkin({ front: { value: front }, back: { value: back }, side: { value: side }, platesFront: { value: platesFront }, platesBack: { value: platesBack }, platesSide: { value: platesSide }, sideReach: { value: sideReach }, glow });
  const add = (name: PartName, depth: Depth, roundness: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(buildPart(body[name], depth, roundness), material);
    robot.add(mesh);
    return mesh;
  };
  /** An arm that swings from its shoulder. */
  const addArm = (name: "armL" | "armR", material: THREE.Material) => {
    const [, left, right] = body[name].find(([y]) => y > 285) ?? body[name][0];
    const shoulder = new THREE.Vector3((left + right) / 2 - MIDDLE_X, -285, MIDDLE_Z - 558);
    const mesh = add(name, ARM, 2.7, material);
    const joint = new THREE.Group();
    joint.position.copy(shoulder);
    mesh.position.copy(shoulder).negate();
    joint.add(mesh);
    robot.add(joint);
    return joint;
  };
  const arm = skin(sideArm, 1);
  const torso = add("torso", TORSO, 2.7, skin(sideArm, 0, chestGlow));
  const arms = [addArm("armL", arm), addArm("armR", arm)];
  if (form === "stage") {
    const leg = skin(sideLeg, 1);
    add("legL", LEG, 2.6, leg);
    add("legR", LEG, 2.6, leg);
  }

  const neck = new THREE.LatheGeometry(Array.from({ length: 15 }, (_, i) => new THREE.Vector2(33 - (i % 2) * 1.6, -i * 4)), 48);
  neck.scale(0.92, 1, 0.78);
  neck.translate(0, -140, -9);
  robot.add(new THREE.Mesh(neck, new THREE.MeshStandardMaterial({ color: "#17181b", metalness: 0.7, roughness: 0.45 })));

  const helmet = new THREE.MeshPhysicalMaterial({
    map: color,
    normalMap: normal,
    normalMapType: THREE.ObjectSpaceNormalMap,
    roughnessMap: surface,
    metalnessMap: surface,
    aoMap: surface,
    roughness: 1,
    metalness: 1,
    specularIntensity: 0.3,
    emissive: "#ffffff",
    emissiveMap: glow,
  });
  const shell = new THREE.Mesh(buildHead(points), helmet);
  shell.position.y = NECK_Y; // the head turns about the neck
  head.position.y = -NECK_Y;
  head.add(shell);
  robot.add(head);

  const [middle, tall, wide, turn] = FRAME[form];
  const camera = new THREE.PerspectiveCamera(18, 1, 50, 20000);
  const resize = () => {
    const width = Math.max(host.clientWidth, 1);
    const height = Math.max(host.clientHeight, 1);
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.position.set(0, middle + tall * 0.03, Math.max(tall, (wide * height) / width) / 2 / Math.tan(THREE.MathUtils.degToRad(9)));
    camera.lookAt(0, middle, 0);
    camera.updateProjectionMatrix();
  };
  resize();
  host.appendChild(renderer.domElement);

  let mood: RobotMood = "idle";
  let nod = -1; // seconds since an answer arrived; below 0 = not nodding
  let blinkAt = 2.5;
  let blink = -1;
  let frame = 0;
  let last = 0;
  let clock = 0;
  let hello = calm ? 1 : 0; // the turn towards you when it first appears
  const look = { x: 0, y: 0 };
  let bodyTurn = 0; // the body follows the head, later and less
  let armLag = 0; // and the arms follow the body
  const pointer = { x: 0, y: 0, moved: -10 };

  const onMove = (e: PointerEvent) => {
    const box = host.getBoundingClientRect();
    pointer.x = THREE.MathUtils.clamp((e.clientX - box.left - box.width / 2) / 500, -1, 1);
    pointer.y = THREE.MathUtils.clamp((e.clientY - box.top - box.height / 3) / 420, -1, 1);
    pointer.moved = clock;
  };

  const draw = (dt: number) => {
    clock += dt;
    let x = 0;
    let y = 0;
    if (mood === "thinking") {
      // Reads line by line along the chat below it.
      const line = (clock * 0.45) % 1;
      x = -0.55 + line * 1.1;
      y = 0.55;
    } else if (clock - pointer.moved < 4) {
      x = pointer.x;
      y = pointer.y;
    } else if (mood === "idle") {
      x = Math.sin(clock * 0.45) * 0.45; // nothing going on: a slow look around
    }
    const ease = 1 - Math.exp(-dt * (mood === "thinking" ? 4 : 2.4));
    look.x += (x - look.x) * ease;
    look.y += (y - look.y) * ease;

    if (hello < 1) hello = Math.min(1, hello + dt / 1.2);
    if (nod >= 0 && (nod += dt) > 0.7) nod = -1;
    bodyTurn += (look.x * 0.42 - bodyTurn) * (1 - Math.exp(-dt * 1.5));
    armLag += (bodyTurn - armLag) * (1 - Math.exp(-dt * 2.2));
    const breath = calm ? 0 : Math.sin(clock * 1.25);
    head.rotation.y = look.x * 0.6 - bodyTurn * 0.75;
    head.rotation.x = look.y * 0.16 + (nod >= 0 ? Math.sin((nod / 0.7) * Math.PI * 2) * 0.1 : 0);
    robot.rotation.y = turn + bodyTurn - (1 - hello) ** 3 * 0.9;
    robot.rotation.z = -bodyTurn * 0.035;
    torso.scale.set(1 + breath * 0.004, 1, 1 + breath * 0.016);
    head.position.y = -NECK_Y + breath * 0.9;
    arms.forEach((joint, i) => {
      const out = i ? 1 : -1;
      joint.position.y = -285 + breath * 1.5;
      joint.rotation.z = out * (0.022 + breath * 0.009);
      joint.rotation.x = calm ? 0 : Math.sin(clock * 0.62 + i * 1.9) * 0.032 + (armLag - bodyTurn) * out * 0.9;
    });

    if (blink < 0 && clock > blinkAt) blink = 0;
    let lid = 1;
    if (blink >= 0) {
      blink += dt;
      lid = Math.max(0.06, Math.abs(blink - 0.08) / 0.08);
      if (blink > 0.16) {
        blink = -1;
        lid = 1;
        blinkAt = clock + 2.5 + Math.random() * 3.5;
      }
    }
    helmet.emissiveIntensity = 1.6 * Math.min(lid, 1) * (mood === "thinking" ? 0.8 : 1);
    chestGlow.value = mood === "thinking" ? 0.5 + 0.4 * Math.sin(clock * 4) : 0.4 + 0.25 * Math.sin(clock * 1.5);
    renderer.render(scene, camera);
  };

  const watcher = new ResizeObserver(() => {
    resize();
    draw(0);
  });

  const tick = (stamp: number) => {
    frame = requestAnimationFrame(tick);
    if (stamp - last < 30) return; // about 30 frames a second is plenty at this size
    const dt = Math.min((stamp - last) / 1000, 0.1);
    last = stamp;
    draw(dt);
  };

  watcher.observe(host);
  if (!calm) {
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
      watcher.disconnect();
      window.removeEventListener("pointermove", onMove);
      scene.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      });
      for (const texture of textures) texture.dispose();
      env.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
