"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { body, cameraPosition, panelAnchor, type Body } from "@/lib/geometry";
import { cameraLabel, titleCase } from "@/lib/format";
import type { BodyType, Dims, Finding } from "@/lib/types";
import { Icon } from "./icons";

const SEV: Record<string, number> = { minor: 0xf2a600, moderate: 0xf47230, severe: 0xec4647, unrated: 0x9aa3b2 };
type Props = {
  dims: Dims; bodyType: BodyType; paint: string; findings: Finding[]; cameras: string[];
  selected?: string | null; onSelect?: (id: string) => void; onCamera?: (code: string) => void;
};
type Hit = { kind: "finding" | "camera"; id: string; label: string };

/** Realistic CC0 body-type models (public/models/cars/LICENSE.md); generic shapes, not the exact make. */
const MODEL: Record<BodyType, string> = { suv: "suv", sedan: "sedan", hatchback: "hatchback", mpv: "mpv", pickup: "pickup", coupe: "coupe" };

/** The paint is baked into each model's colour texture. Recolour its saturated (painted) pixels to this car's
 *  colour, keeping their shading; glass, tyres, chrome and lamps are near-grey and stay as they are. */
const painted = new Map<string, THREE.Texture>();
function repaint(root: THREE.Object3D, paint: string, key: string) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = (m.material as THREE.MeshStandardMaterial).clone();
    const src = mat.map?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
    if (!src) return;
    const id = `${key}|${paint}`;
    if (!painted.has(id)) {
      const cv = document.createElement("canvas");
      cv.width = src.width; cv.height = src.height;
      const ctx = cv.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(src, 0, 0);
      const px = ctx.getImageData(0, 0, cv.width, cv.height), d = px.data;
      const c = new THREE.Color(paint), tl = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
      let sum = 0, n = 0;
      const sat = (i: number) => { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); return mx ? (mx - mn) / mx : 0; };
      for (let i = 0; i < d.length; i += 4) if (sat(i) > 0.35) { sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; n++; }
      const mean = Math.max(1, sum / Math.max(1, n));
      for (let i = 0; i < d.length; i += 4) {
        const s = sat(i);
        if (s <= 0.2) continue;
        const k = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / mean; // shading relative to the paint's average
        const w = Math.min(1, (s - 0.2) / 0.15); // feather the paint edge
        const r = Math.min(255, (c.r * k + (k - 1) * 0.15 * (1 - tl)) * 255), g = Math.min(255, (c.g * k + (k - 1) * 0.15 * (1 - tl)) * 255), bl = Math.min(255, (c.b * k + (k - 1) * 0.15 * (1 - tl)) * 255);
        d[i] = d[i] * (1 - w) + r * w; d[i + 1] = d[i + 1] * (1 - w) + g * w; d[i + 2] = d[i + 2] * (1 - w) + bl * w;
      }
      ctx.putImageData(px, 0, 0);
      const tex = new THREE.CanvasTexture(cv);
      tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      painted.set(id, tex);
    }
    mat.map = painted.get(id)!;
    m.material = mat;
  });
}

/** glTF models face +Z; turn the front to +X, stretch to this car's length/height/width, sit it on the ground. */
function fitModel(root: THREE.Object3D, b: Body, paint: string, key: string): THREE.Group {
  const yaw = new THREE.Group();
  yaw.add(root);
  yaw.rotation.y = Math.PI / 2;
  repaint(root, paint, key);
  const out = new THREE.Group();
  out.add(yaw);
  const size = new THREE.Box3().setFromObject(out).getSize(new THREE.Vector3());
  out.scale.set(b.L / size.x, b.H / size.y, b.W / size.z);
  const box = new THREE.Box3().setFromObject(out);
  out.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
  out.traverse((o) => { o.userData.shared = true; });
  return out;
}

function groundShadow(b: Body) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 256;
  const ctx = cv.getContext("2d")!;
  const grd = ctx.createRadialGradient(128, 128, 10, 128, 128, 128);
  grd.addColorStop(0, "rgba(0,0,0,.6)"); grd.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grd; ctx.fillRect(0, 0, 256, 256);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(b.L * 1.4, b.W * 1.9), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.002;
  return m;
}

export function Car3D({ dims, bodyType, paint, findings, cameras, selected, onSelect, onCamera }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const tag = useRef<HTMLDivElement>(null);
  const api = useRef<{ setView: (v: string) => void; rebuild: (p: Props) => void } | null>(null);
  const propsRef = useRef<Props>({ dims, bodyType, paint, findings, cameras, selected, onSelect, onCamera });
  propsRef.current = { dims, bodyType, paint, findings, cameras, selected, onSelect, onCamera };
  const [webgl, setWebgl] = useState(true);
  const [auto, setAuto] = useState(true);
  const [modelFailed, setModelFailed] = useState(false);

  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch { setWebgl(false); return; }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.prepend(renderer.domElement);
    renderer.domElement.tabIndex = 0;
    renderer.domElement.setAttribute("aria-label", "3D vehicle. Drag or use arrow keys to rotate, plus and minus to zoom.");
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.add(new THREE.HemisphereLight(0xfff4e6, 0x2a2018, 0.7));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(4, 6, 3);
    scene.add(key);
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(6.2, 2.6, 5.4);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.minDistance = 3; controls.maxDistance = 14; controls.maxPolarAngle = Math.PI * 0.49;
    controls.target.set(0, 0.7, 0);
    controls.autoRotate = true; controls.autoRotateSpeed = 0.7;
    controls.addEventListener("start", () => { controls.autoRotate = false; setAuto(false); });

    let carGroup = new THREE.Group(), pinGroup = new THREE.Group(), camGroup = new THREE.Group();
    scene.add(carGroup, pinGroup, camGroup);
    const hits: { obj: THREE.Object3D; hit: Hit }[] = [];
    const halos: THREE.Mesh[] = [];
    const models = new Map<string, Promise<THREE.Group>>(); // parsed GLBs; clones share their geometry
    const disposeGroup = (g: THREE.Group) => g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.userData.shared) m.geometry?.dispose();
      (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []).forEach((x) => x.dispose());
    });

    // Panel anchors come from the dimension body; move each pin along its panel normal onto the model's surface.
    const snapPins = (mesh: THREE.Object3D) => {
      mesh.updateMatrixWorld(true);
      const rc = new THREE.Raycaster();
      const centre = new THREE.Box3().setFromObject(mesh).getCenter(new THREE.Vector3());
      for (const pin of pinGroup.children) {
        const { base, n } = pin.userData as { base: THREE.Vector3; n: THREE.Vector3 };
        const from = base.clone().addScaledVector(n, 3);
        rc.set(from, n.clone().negate());
        let hit = rc.intersectObject(mesh, true)[0];
        if (!hit) { rc.set(from, centre.clone().sub(from).normalize()); hit = rc.intersectObject(mesh, true)[0]; } // mesh narrower than the dimension body here
        if (hit) pin.position.copy(hit.point.sub(base));
      }
    };

    const rebuild = (p: Props) => {
      [carGroup, pinGroup, camGroup].forEach((g) => { scene.remove(g); disposeGroup(g); });
      hits.length = 0; halos.length = 0;
      const b = body(p.dims, p.bodyType);
      carGroup = new THREE.Group();
      const url = `/models/cars/${MODEL[p.bodyType] ?? "suv"}.glb`;
      const g = carGroup;
      if (!models.has(url)) models.set(url, new GLTFLoader().loadAsync(url).then((x) => x.scene));
      models.get(url)!.then((scene) => {
        if (g !== carGroup) return; // a newer rebuild replaced this one
        const car = fitModel(scene.clone(), b, p.paint, url);
        g.add(car);
        snapPins(car);
      }, () => { models.delete(url); setModelFailed(true); });
      carGroup.add(groundShadow(b));
      pinGroup = new THREE.Group();
      const perPanel: Record<string, number> = {};
      for (const f of p.findings.filter((x) => x.status !== "rejected" && x.panel !== "unspecified")) {
        const k = (perPanel[f.panel] = (perPanel[f.panel] ?? -1) + 1);
        const a = panelAnchor(b, f.panel);
        const n = new THREE.Vector3(...a.normal);
        if (n.lengthSq() === 0) n.set(0, 1, 0);
        n.normalize();
        const tangent = Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0).cross(n).normalize();
        const base = new THREE.Vector3(...a.pos).addScaledVector(tangent, (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 0.16);
        const head = base.clone().addScaledVector(n, 0.12);
        const col = SEV[f.severity] ?? 0xffffff;
        const proposed = f.status === "proposed";
        const stem = new THREE.Line(new THREE.BufferGeometry().setFromPoints([base, head]), new THREE.LineBasicMaterial({ color: col }));
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.055, 20, 16), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.5, wireframe: proposed }));
        ball.position.copy(head);
        const halo = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.095, 32), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
        halo.position.copy(head);
        halo.userData.id = f.id;
        halos.push(halo);
        const pin = new THREE.Group();
        pin.add(stem, ball, halo);
        pin.userData = { base, n };
        pinGroup.add(pin);
        hits.push({ obj: ball, hit: { kind: "finding", id: f.id, label: `${titleCase(f.kind)} · ${titleCase(f.severity)} · ${titleCase(f.panel)}${proposed ? " (proposal)" : ""}` } });
      }
      camGroup = new THREE.Group();
      for (const code of p.cameras) {
        const pos = cameraPosition(b, code);
        if (!pos) continue;
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 4), new THREE.MeshStandardMaterial({ color: 0xf2c26b, emissive: 0xf2862b, emissiveIntensity: 0.4 }));
        cone.position.set(...pos);
        cone.lookAt(0, 0.6, 0);
        cone.rotateX(Math.PI / 2);
        camGroup.add(cone);
        hits.push({ obj: cone, hit: { kind: "camera", id: code, label: `${cameraLabel(code)} camera · open photos` } });
      }
      scene.add(carGroup, pinGroup, camGroup);
    };
    rebuild(propsRef.current);

    const views: Record<string, [number, number, number]> = { iso: [6.2, 2.6, 5.4], front: [7.5, 1.4, 0], left: [0, 1.6, -7.5], rear: [-7.5, 1.4, 0], right: [0, 1.6, 7.5], top: [0.01, 9, 0] };
    let flight: { from: THREE.Vector3; to: THREE.Vector3; t: number } | null = null;
    api.current = {
      setView: (v) => { controls.autoRotate = false; setAuto(v === "auto"); if (v === "auto") { controls.autoRotate = true; return; } flight = { from: camera.position.clone(), to: new THREE.Vector3(...views[v]), t: 0 }; },
      rebuild,
    };

    const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
    let hover: Hit | null = null, hoverObj: THREE.Object3D | null = null;
    const pick = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ptr, camera);
      const hit = ray.intersectObjects(hits.map((h) => h.obj), false)[0];
      const found = hit ? hits.find((h) => h.obj === hit.object) : undefined;
      hover = found?.hit ?? null; hoverObj = found?.obj ?? null;
      renderer.domElement.style.cursor = hover ? "pointer" : "grab";
    };
    const click = () => {
      if (!hover) return;
      if (hover.kind === "finding") propsRef.current.onSelect?.(hover.id);
      else propsRef.current.onCamera?.(hover.id);
    };
    const keys = (e: KeyboardEvent) => {
      const sph = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      if (e.key === "ArrowLeft") sph.theta -= 0.15; else if (e.key === "ArrowRight") sph.theta += 0.15;
      else if (e.key === "ArrowUp") sph.phi = Math.max(0.2, sph.phi - 0.1); else if (e.key === "ArrowDown") sph.phi = Math.min(Math.PI * 0.49, sph.phi + 0.1);
      else if (e.key === "+" || e.key === "=") sph.radius = Math.max(3, sph.radius - 0.5); else if (e.key === "-") sph.radius = Math.min(14, sph.radius + 0.5);
      else return;
      e.preventDefault();
      controls.autoRotate = false; setAuto(false);
      camera.position.copy(new THREE.Vector3().setFromSpherical(sph).add(controls.target));
    };
    renderer.domElement.addEventListener("pointermove", pick);
    renderer.domElement.addEventListener("click", click);
    renderer.domElement.addEventListener("keydown", keys);

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = el;
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) controls.autoRotate = false;
    const clock = new THREE.Clock();
    renderer.setAnimationLoop(() => {
      const t = clock.getElapsedTime();
      if (flight) {
        flight.t = Math.min(1, flight.t + 0.04);
        const e = 1 - Math.pow(1 - flight.t, 3);
        camera.position.lerpVectors(flight.from, flight.to, e);
        if (flight.t >= 1) flight = null;
      }
      controls.update();
      const sel = propsRef.current.selected;
      for (const h of halos) {
        h.lookAt(camera.position);
        const k = reduce ? 1 : 1 + 0.35 * Math.sin(t * 3 + h.id);
        h.scale.setScalar(h.userData.id === sel ? 1.8 : k);
      }
      // Floating label for hovered (or selected) pin.
      const target = hoverObj ?? hits.find((x) => x.hit.id === sel)?.obj ?? null;
      const label = hover?.label ?? hits.find((x) => x.hit.id === sel)?.hit.label;
      if (tag.current) {
        if (target && label) {
          const v = target.getWorldPosition(new THREE.Vector3()).project(camera);
          tag.current.style.display = "block";
          tag.current.style.left = `${((v.x + 1) / 2) * el.clientWidth}px`;
          tag.current.style.top = `${((1 - v.y) / 2) * el.clientHeight}px`;
          tag.current.textContent = label;
        } else tag.current.style.display = "none";
      }
      renderer.render(scene, camera);
    });

    return () => {
      renderer.setAnimationLoop(null);
      ro.disconnect();
      controls.dispose();
      [carGroup, pinGroup, camGroup].forEach(disposeGroup);
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  useEffect(() => { setModelFailed(false); api.current?.rebuild({ dims, bodyType, paint, findings, cameras }); }, [dims, bodyType, paint, findings, cameras]);

  if (!webgl) return <div className="viewer state"><Icon name="alert" />3D needs WebGL, which this browser has disabled. Findings remain listed alongside.</div>;
  return (
    <div data-testid="car3d-viewer" className="viewer" ref={host}>
      <div className="hud">
        {(["iso", "front", "left", "rear", "right", "top"] as const).map((v) => <button key={v} data-testid={`car3d-view-${v}`} className="pill sm" onClick={() => api.current?.setView(v)}>{v === "iso" ? "3/4" : titleCase(v)}</button>)}
        <button data-testid="car3d-spin-btn" className={`pill sm ${auto ? "active" : ""}`} onClick={() => api.current?.setView(auto ? "iso" : "auto")} aria-pressed={auto}><Icon name="rotate" size={15} />Spin</button>
      </div>
      <div className="legend">
        {(["minor", "moderate", "severe", "unrated"] as const).map((s) => <span key={s} className="chip" style={{ background: "rgba(0,0,0,.45)", color: "#fff" }}><i className="swatch" style={{ background: `#${SEV[s].toString(16).padStart(6, "0")}`, borderColor: "transparent" }} />{titleCase(s)}</span>)}
        <span className="chip" style={{ background: "rgba(0,0,0,.45)", color: "#fff" }}>wireframe = proposal</span>
        <span className="chip" style={{ background: "rgba(0,0,0,.45)", color: "#fff" }}><i className="swatch" style={{ background: "#f2c26b", borderRadius: 3 }} />camera</span>
      </div>
      {modelFailed && <div className="banner critical small" style={{ position: "absolute", top: 54, left: 12, right: 12 }}><Icon name="alert" size={16} />The 3D body model could not be loaded. Findings remain listed alongside.</div>}
      <div className="tag" ref={tag} style={{ display: "none" }} />
    </div>
  );
}
