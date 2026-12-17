"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import { easing } from "maath";
import * as THREE from "three";
import { books, coverUrl, type Book } from "./books";
import { useShelf, totalPages } from "./store";

/* ---------- Constants ---------- */

const INK = "#2f5bd3"; // drawing ink on the white sheet
const BASE_H = 1.5; // tallest book
const BOARD = 0.022; // cover board thickness
export const FOV = 18; // long lens: close to a flat elevation drawing
const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const OPEN_ANGLE = -2.7; // how far the cover swings open (radians)

/** Shared, frame-to-frame state that should not re-render React. */
export const rig = {
  dist: 9,
  aspect: 1.6,
  narrow: false,
  spin: 0, // extra turn from dragging the picked book
  dragging: false,
  dragged: false, // the last press moved: don't treat its click as "close"
  reduced: false,
};

const thicknessFor = (pages: number) => THREE.MathUtils.clamp(0.08 + pages * 0.00045, 0.16, 0.32);

/** Slight height variation per title, stable between visits. */
const heightFor = (title: string) => {
  let h = 0;
  for (const ch of title) h = (h * 31 + ch.charCodeAt(0)) % 997;
  return BASE_H * (0.88 + ((h % 100) / 100) * 0.12);
};

/* ---------- Canvas textures ---------- */

const cssFont = (v: string, fallback: string) => {
  const f = getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  return f ? `${f}, ${fallback}` : fallback;
};
const SANS = () => cssFont("--font-sans", "Helvetica, Arial, sans-serif");
const MONO = () => cssFont("--font-mono", "ui-monospace, monospace");

/** Draws now and again once web fonts are ready, re-uploading the texture. */
function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D, c: HTMLCanvasElement) => void) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const paint = () => {
    const ctx = c.getContext("2d")!;
    ctx.save();
    ctx.clearRect(0, 0, width, height);
    draw(ctx, c);
    ctx.restore();
  };
  paint();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  document.fonts?.ready.then(() => {
    paint();
    t.needsUpdate = true;
  });
  return t;
}

/** One line of mono text on a transparent plane. */
function label(text: string, size = 34, weight = 500) {
  const h = Math.round(size * 1.6);
  const w = Math.max(64, Math.round(text.length * size * 0.64 + size));
  const tex = canvasTexture(w, h, (ctx) => {
    ctx.fillStyle = INK;
    ctx.font = `${weight} ${size}px ${MONO()}`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.fillText(text, w / 2, h / 2);
  });
  return { tex, aspect: w / h };
}

/** Average colour of the cover's left edge: the spine is printed in it. */
function edgeColor(image: HTMLImageElement) {
  const c = document.createElement("canvas");
  c.width = 8;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(image, 0, 0, Math.max(2, image.width * 0.05), image.height, 0, 0, 8, 64);
  const d = ctx.getImageData(0, 0, 8, 64).data;
  let r = 0,
    g = 0,
    b = 0;
  for (let i = 0; i < d.length; i += 4) {
    r += d[i];
    g += d[i + 1];
    b += d[i + 2];
  }
  const n = d.length / 4;
  return new THREE.Color(r / n / 255, g / n / 255, b / n / 255);
}

const isLight = (c: THREE.Color) => c.r * 0.299 + c.g * 0.587 + c.b * 0.114 > 0.6;

function spineTexture(color: THREE.Color, book: Book) {
  const light = isLight(color);
  return canvasTexture(128, 1024, (ctx, c) => {
    ctx.fillStyle = `#${color.getHexString()}`;
    ctx.fillRect(0, 0, c.width, c.height);
    const shade = ctx.createLinearGradient(0, 0, c.width, 0);
    shade.addColorStop(0, "rgba(0,0,0,0.28)");
    shade.addColorStop(0.18, "rgba(0,0,0,0)");
    shade.addColorStop(0.55, "rgba(255,255,255,0.06)");
    shade.addColorStop(0.82, "rgba(0,0,0,0)");
    shade.addColorStop(1, "rgba(0,0,0,0.3)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = light ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.14)";
    ctx.fillRect(0, 36, c.width, 4);
    ctx.fillRect(0, c.height - 40, c.width, 4);
    ctx.fillStyle = light ? "#141018" : "#f5f1e8";
    ctx.translate(c.width / 2, 70);
    ctx.rotate(Math.PI / 2);
    ctx.textBaseline = "middle";
    ctx.font = `800 46px ${SANS()}`;
    ctx.fillText(book.title.toUpperCase(), 0, 0, 590);
    ctx.globalAlpha = 0.7;
    ctx.font = `500 30px ${SANS()}`;
    ctx.textAlign = "right";
    ctx.fillText(book.author, 880, 0, 220);
  });
}

/** Wraps text to a width; returns the lines. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > width && line) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

/** The first page you see when the cover swings open: title page plus my notes. */
function titlePageTexture(book: Book, index: number, aspect: number) {
  const w = 640;
  const h = Math.round(w / aspect);
  return canvasTexture(w, h, (ctx) => {
    ctx.fillStyle = "#f7f3ea";
    ctx.fillRect(0, 0, w, h);
    // gutter shadow on the spine side
    const g = ctx.createLinearGradient(0, 0, 60, 0);
    g.addColorStop(0, "rgba(0,0,0,0.16)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 60, h);

    const x = 64;
    const max = w - x * 2;
    ctx.fillStyle = INK;
    ctx.font = `500 20px ${MONO()}`;
    ctx.fillText(`NO. ${String(index + 1).padStart(2, "0")} — FROM THE SHELF`, x, 84);
    ctx.fillRect(x, 104, max, 2);

    ctx.fillStyle = "#121212";
    ctx.font = `800 58px ${SANS()}`;
    let y = 178;
    for (const l of wrap(ctx, book.title, max)) {
      ctx.fillText(l, x, y);
      y += 60;
    }
    ctx.fillStyle = "rgba(18,18,18,0.6)";
    ctx.font = `500 28px ${SANS()}`;
    ctx.fillText(book.author, x, y + 6);

    y += 76;
    ctx.fillStyle = INK;
    ctx.font = `500 20px ${MONO()}`;
    ctx.fillText("NOTES", x, y);
    y += 18;
    ctx.fillRect(x, y, 64, 2);
    y += 46;
    ctx.fillStyle = "#121212";
    ctx.font = `400 27px ${SANS()}`;
    book.notes.forEach((n, i) => {
      ctx.fillStyle = INK;
      ctx.font = `500 22px ${MONO()}`;
      ctx.fillText(String(i + 1).padStart(2, "0"), x, y);
      ctx.fillStyle = "#121212";
      ctx.font = `400 27px ${SANS()}`;
      for (const l of wrap(ctx, n, max - 56)) {
        ctx.fillText(l, x + 56, y);
        y += 36;
      }
      y += 18;
    });

    ctx.fillStyle = "rgba(18,18,18,0.45)";
    ctx.font = `400 19px ${MONO()}`;
    ctx.fillText(`${book.year} · ${book.pages} PP`, x, h - 56);
  });
}

/** Inside of the front cover: the jacket colour with a small ex libris. */
function insideCoverTexture(color: THREE.Color) {
  return canvasTexture(256, 384, (ctx, c) => {
    ctx.fillStyle = `#${color.clone().lerp(new THREE.Color("#f7f3ea"), 0.55).getHexString()}`;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = "rgba(0,0,0,0.25)";
    ctx.lineWidth = 2;
    ctx.strokeRect(68, 150, 120, 80);
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.font = `500 13px ${MONO()}`;
    ctx.textAlign = "center";
    ctx.fillText("EX LIBRIS", 128, 182);
    ctx.font = `700 18px ${SANS()}`;
    ctx.fillText("Kaloyan", 128, 208);
  });
}

let pageEdge: THREE.CanvasTexture | null = null;
function pageEdgeTexture() {
  if (pageEdge) return pageEdge;
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ece6d8";
  ctx.fillRect(0, 0, 4, 256);
  for (let y = 0; y < 256; y += 3) {
    ctx.fillStyle = y % 6 ? "rgba(120,110,95,0.10)" : "rgba(120,110,95,0.18)";
    ctx.fillRect(0, y, 4, 1);
  }
  pageEdge = new THREE.CanvasTexture(c);
  pageEdge.wrapS = pageEdge.wrapT = THREE.RepeatWrapping;
  return pageEdge;
}

let shadowTex: THREE.CanvasTexture | null = null;
function shadowTexture() {
  if (shadowTex) return shadowTex;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  ctx.filter = "blur(14px)";
  ctx.fillStyle = "rgba(11,21,48,0.55)";
  ctx.fillRect(30, 30, 68, 452);
  shadowTex = new THREE.CanvasTexture(c);
  return shadowTex;
}

function segments(points: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  return g;
}

/* ---------- Book ---------- */

interface Size {
  cover: THREE.Texture;
  W: number;
  H: number;
  T: number;
}

function BookMesh({ book, index, size, home, labelW }: { book: Book; index: number; size: Size; home: number; labelW: number }) {
  const { cover, W, H, T } = size;
  const pick = useShelf((s) => s.pick);
  const hover = useShelf((s) => s.hover);

  const look = useMemo(() => {
    const color = edgeColor(cover.image as HTMLImageElement);
    const edge = pageEdgeTexture().clone();
    edge.needsUpdate = true;
    edge.repeat.set(1, 5);
    const edgeMat = new THREE.MeshStandardMaterial({ map: edge, roughness: 0.95 });
    const pageMat = new THREE.MeshStandardMaterial({ map: titlePageTexture(book, index, W / H), roughness: 0.9 });
    return {
      color,
      spine: spineTexture(color, book),
      inside: insideCoverTexture(color),
      // page block faces: +x, -x, +y, -y, +z (title page), -z
      pageMats: [edgeMat, edgeMat, edgeMat, edgeMat, pageMat, edgeMat],
    };
  }, [cover, book, index, W, H]);

  const tags = useMemo(() => {
    const wide = labelW > 0.7;
    const max = Math.floor((labelW * 0.92) / 0.04);
    const t = book.title.toUpperCase();
    return {
      num: label(String(index + 1).padStart(2, "0"), 34, 600),
      title: wide ? label(t.length > max ? `${t.slice(0, max - 1)}…` : t, 28) : null,
      meta: wide ? label(`${book.pages} PP · ${book.year}`, 28) : null,
    };
  }, [book, index, labelW]);

  const root = useRef<THREE.Group>(null);
  const hinge = useRef<THREE.Group>(null);
  const slot = useRef<THREE.Group>(null);
  const shadow = useRef<THREE.MeshBasicMaterial>(null);

  useFrame((_, dt) => {
    const g = root.current;
    if (!g || !hinge.current || !slot.current || !shadow.current) return;
    const s = useShelf.getState();
    const selected = s.selected === index;
    const hovered = s.hovered === index && s.selected === null;
    const open = selected && s.open;
    const k = rig.reduced ? 0.04 : 1;

    if (selected) {
      // forward and centred; open, it backs off a little so the whole spread fits
      const need = open ? Math.max(H / 0.74, (2.15 * W) / rig.aspect) : H / 0.72;
      const z = Math.max(0.4, rig.dist - need / (2 * TAN));
      easing.damp3(g.position, [open ? W / 2 : 0, 0.02, z], 0.32 * k, dt);
      easing.dampE(g.rotation, [open ? -0.02 : -0.05, (open ? 0 : 0.3) + rig.spin, 0], 0.36 * k, dt);
    } else {
      easing.damp3(g.position, [home, -BASE_H / 2 + H / 2 + (hovered ? 0.04 : 0), hovered ? 0.3 : 0], 0.24 * k, dt);
      easing.dampE(g.rotation, [0, Math.PI / 2, 0], 0.28 * k, dt);
    }
    easing.damp(hinge.current.rotation, "y", open ? OPEN_ANGLE : 0, 0.45 * k, dt);
    easing.damp(slot.current.position, "x", home, 0.24 * k, dt);
    easing.damp(shadow.current, "opacity", selected ? 0 : hovered ? 0.6 : 1, 0.2, dt);
  });

  const onPick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (rig.dragged) return;
    pick(index);
  };

  return (
    <>
      <group
        ref={root}
        position={[home, -BASE_H / 2 + H / 2, 0]}
        rotation={[0, Math.PI / 2, 0]}
        onPointerOver={(e) => {
          e.stopPropagation();
          hover(index);
        }}
        onPointerOut={() => useShelf.getState().hovered === index && hover(null)}
        onClick={onPick}
      >
        {/* back board */}
        <mesh position={[0, 0, -T / 2 + BOARD / 2]}>
          <boxGeometry args={[W, H, BOARD]} />
          <meshStandardMaterial color={look.color} roughness={0.7} />
        </mesh>
        {/* page block, title page on its front */}
        <mesh position={[0.012, 0, 0]} material={look.pageMats}>
          <boxGeometry args={[W - 0.04, H - 0.05, T - BOARD * 2]} />
        </mesh>
        {/* spine */}
        <mesh position={[-W / 2 - 0.001, 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[T, H]} />
          <meshStandardMaterial map={look.spine} roughness={0.55} />
        </mesh>
        {/* front cover, hinged at the spine */}
        <group ref={hinge} position={[-W / 2, 0, T / 2 - BOARD / 2]}>
          <mesh position={[W / 2, 0, 0]}>
            <boxGeometry args={[W, H, BOARD]} />
            <meshStandardMaterial attach="material-0" color={look.color} />
            <meshStandardMaterial attach="material-1" color={look.color} />
            <meshStandardMaterial attach="material-2" color={look.color} />
            <meshStandardMaterial attach="material-3" color={look.color} />
            <meshStandardMaterial attach="material-4" map={cover} roughness={0.5} />
            <meshStandardMaterial attach="material-5" map={look.inside} roughness={0.85} />
          </mesh>
        </group>
      </group>

      {/* follows the book's place on the shelf: drop shadow and callout */}
      <group ref={slot} position={[home, 0, 0]}>
        <mesh position={[0.05, -BASE_H / 2 + H / 2 - 0.03, -W / 2 - 0.05]} renderOrder={-1}>
          <planeGeometry args={[(T + 0.2) * 1.15, H * 1.12]} />
          <meshBasicMaterial ref={shadow} map={shadowTexture()} transparent depthWrite={false} />
        </mesh>
        <group position={[0, -BASE_H / 2 - 0.12, 0]} onClick={onPick}>
          <lineSegments geometry={useMemo(() => segments([0, 0.1, 0, 0, -0.06, 0]), [])}>
            <lineBasicMaterial color={INK} transparent opacity={0.5} />
          </lineSegments>
          <mesh position={[0, -0.14, 0]}>
            <planeGeometry args={[0.14 * tags.num.aspect, 0.14]} />
            <meshBasicMaterial map={tags.num.tex} transparent toneMapped={false} />
          </mesh>
          {tags.title && (
            <mesh position={[0, -0.27, 0]}>
              <planeGeometry args={[0.1 * tags.title.aspect, 0.1]} />
              <meshBasicMaterial map={tags.title.tex} transparent opacity={0.85} toneMapped={false} />
            </mesh>
          )}
          {tags.meta && (
            <mesh position={[0, -0.37, 0]}>
              <planeGeometry args={[0.09 * tags.meta.aspect, 0.09]} />
              <meshBasicMaterial map={tags.meta.tex} transparent opacity={0.5} toneMapped={false} />
            </mesh>
          )}
        </group>
      </group>
    </>
  );
}

/* ---------- Drawing furniture ---------- */

/** Shelf line across the whole sheet, with section hatching under it. */
function ShelfLine({ span }: { span: number }) {
  const geo = useMemo(() => {
    const y = -BASE_H / 2;
    const d = 0.07;
    const p = [-span, y, 0, span, y, 0, -span, y - d, 0, span, y - d, 0];
    for (let x = -span; x < span; x += 0.06) p.push(x, y - d, 0, x + d, y, 0);
    return segments(p);
  }, [span]);
  return (
    <lineSegments geometry={geo} position={[0, 0, 0.2]}>
      <lineBasicMaterial color={INK} transparent opacity={0.45} />
    </lineSegments>
  );
}

/** Overall dimension above the books: |<— 6 VOLUMES · 2,045 PP —>| */
function Dimension({ from, to, text }: { from: number; to: number; text: string }) {
  const y = BASE_H / 2 + 0.16;
  const t = useMemo(() => label(text, 30), [text]);
  const w = 0.12 * t.aspect;
  const geo = useMemo(() => {
    const gap = w / 2 + 0.04;
    const mid = (from + to) / 2;
    const a = 0.04;
    // prettier-ignore
    return segments([
      from, y - 0.07, 0, from, y + 0.07, 0,
      to, y - 0.07, 0, to, y + 0.07, 0,
      from, y, 0, mid - gap, y, 0,
      mid + gap, y, 0, to, y, 0,
      from, y, 0, from + a, y + a * 0.6, 0,
      from, y, 0, from + a, y - a * 0.6, 0,
      to, y, 0, to - a, y + a * 0.6, 0,
      to, y, 0, to - a, y - a * 0.6, 0,
    ]);
  }, [from, to, y, w]);
  return (
    <group>
      <lineSegments geometry={geo}>
        <lineBasicMaterial color={INK} transparent opacity={0.5} />
      </lineSegments>
      <mesh position={[(from + to) / 2, y, 0]}>
        <planeGeometry args={[w, 0.12]} />
        <meshBasicMaterial map={t.tex} transparent opacity={0.75} toneMapped={false} />
      </mesh>
    </group>
  );
}

/** Drag sideways on the picked book to turn it; it springs back when let go. */
function useDragSpin() {
  const { gl } = useThree();
  useEffect(() => {
    const el = gl.domElement;
    let x0 = 0;
    let base = 0;
    const down = (e: PointerEvent) => {
      rig.dragged = false;
      if (useShelf.getState().selected === null) return;
      rig.dragging = true;
      x0 = e.clientX;
      base = rig.spin;
    };
    const move = (e: PointerEvent) => {
      if (!rig.dragging) return;
      const dx = e.clientX - x0;
      if (Math.abs(dx) > 4) rig.dragged = true;
      rig.spin = base + dx * 0.012;
    };
    const up = () => {
      rig.dragging = false;
      // clear after the click that follows this release has been handled
      setTimeout(() => (rig.dragged = false), 0);
    };
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [gl]);
}

/* ---------- Scene ---------- */

export default function Scene() {
  const covers = useTexture(books.map((b) => coverUrl(b.slug)));
  const order = useShelf((s) => s.order);
  const { size, camera } = useThree();
  useDragSpin();

  const sizes: Size[] = useMemo(
    () =>
      books.map((b, i) => {
        const tex = covers[i];
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        const img = tex.image as HTMLImageElement;
        const H = heightFor(b.title);
        return { cover: tex, H, W: H * (img.width / img.height), T: thicknessFor(b.pages) };
      }),
    [covers],
  );

  const narrow = size.width < 640;
  const aspect = size.width / size.height;

  // Fit the drawing's height, then spread the books across the width.
  const layout = useMemo(() => {
    const thick = sizes.reduce((a, s) => a + s.T, 0);
    let dist = (BASE_H + 1.3) / (2 * TAN);
    dist = Math.max(dist, ((thick + sizes.length * 0.16) * 1.12) / (2 * TAN * aspect));
    const visW = 2 * TAN * dist * aspect;
    const step = THREE.MathUtils.clamp((visW * (narrow ? 0.86 : 0.7)) / sizes.length, 0.36, 1.45);
    const slotX = order.map((_, k) => (k - (order.length - 1) / 2) * step);
    const homes: number[] = [];
    order.forEach((bookIndex, k) => (homes[bookIndex] = slotX[k]));
    return { dist, visW, step, homes, first: slotX[0], last: slotX[slotX.length - 1] };
  }, [sizes, aspect, narrow, order]);

  rig.dist = layout.dist;
  rig.aspect = aspect;
  rig.narrow = narrow;

  useFrame((_, dt) => {
    if (!rig.dragging) easing.damp(rig, "spin", 0, 0.35, dt);
    easing.damp3(camera.position, [0, 0.05, layout.dist], 0.4, dt);
    camera.lookAt(0, -0.02, 0);
  });

  const a = order[0];
  const b = order[order.length - 1];

  return (
    <>
      <ambientLight intensity={1.6} />
      <directionalLight position={[2.5, 4, 6]} intensity={1.5} />
      <directionalLight position={[-3, 1, 4]} intensity={0.5} />
      <ShelfLine span={layout.visW} />
      <Dimension
        from={layout.first - sizes[a].T / 2}
        to={layout.last + sizes[b].T / 2}
        text={`${books.length} VOLUMES · ${totalPages.toLocaleString("en")} PP`}
      />
      {books.map((book, i) => (
        <BookMesh key={book.slug} book={book} index={i} size={sizes[i]} home={layout.homes[i]} labelW={layout.step} />
      ))}
    </>
  );
}
