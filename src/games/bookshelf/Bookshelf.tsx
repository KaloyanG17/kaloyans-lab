"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { Canvas } from "@react-three/fiber";
import { useProgress } from "@react-three/drei";
import InkText from "@/components/ink/InkText";
import WipeOut from "@/components/WipeOut";
import Scene, { FOV, rig } from "./Scene";
import { books, SORTS } from "./books";
import { totalPages, useShelf } from "./store";

const pad = (n: number) => String(n).padStart(2, "0");

function Loader() {
  const { progress, active } = useProgress();
  if (!active && progress === 100) return null;
  return (
    <div className="bs-loader" aria-live="polite">
      <p>Drawing the shelf… {Math.round(progress)}%</p>
    </div>
  );
}

function useKeyboard() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const s = useShelf.getState();
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        s.step(e.key === "ArrowRight" ? 1 : -1);
      } else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement)) {
        if (s.selected === null && s.hovered !== null) s.pick(s.hovered);
        else s.toggleOpen();
      } else if (e.key === "o" || e.key === "O") s.toggleOpen();
      else if (e.key === "Escape") {
        if (s.open) s.toggleOpen();
        else s.pick(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

function Head() {
  const sort = useShelf((s) => s.sort);
  const setSort = useShelf((s) => s.setSort);
  const authors = new Set(books.map((b) => b.author)).size;
  const stats = [
    { label: "Volumes", value: pad(books.length) },
    { label: "Pages", value: totalPages.toLocaleString("en") },
    { label: "Authors", value: pad(authors) },
    { label: "Avg. pp", value: String(Math.round(totalPages / books.length)) },
  ];

  return (
    <header className="sg-head">
      <div className="grid sg-meta">
        <Link href="/" className="meta sg-back">
          ← Index
        </Link>
        <span className="meta sg-crumb">Keys ← → / Enter / O / Esc</span>
        <div className="bs-sort" role="group" aria-label="Sort the shelf">
          <span className="meta">Sort</span>
          {SORTS.map((s) => (
            <button key={s.key} className={`meta ${sort === s.key ? "is-now" : ""}`} aria-pressed={sort === s.key} onClick={() => setSort(s.key)}>
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid sg-titlebar">
        <h1 className="sg-title">
          <InkText text="Bookshelf" brush intro introDelay={500} />
        </h1>
        <dl className="sg-stats" aria-label="The shelf in numbers">
          {stats.map((s) => (
            <div key={s.label}>
              <dt>{s.label}</dt>
              <dd>{s.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </header>
  );
}

function Foot() {
  const selected = useShelf((s) => s.selected);
  const open = useShelf((s) => s.open);
  const toggleOpen = useShelf((s) => s.toggleOpen);
  const pick = useShelf((s) => s.pick);
  const book = selected !== null ? books[selected] : null;

  return (
    <footer className="sg-foot bs-foot">
      <div className="sg-rule" aria-hidden />
      <div className="grid sg-foot-row">
        <div className="sg-status bs-status" aria-live="polite">
          {book ? (
            <>
              <p className="meta bs-kicker">
                {pad(selected! + 1)} / {book.year} · {book.pages} pp
              </p>
              <h2 key={book.slug}>
                <InkText text={book.title} intro />
              </h2>
              <p>
                {book.author}
                {" · "}
                <a href={book.link} target="_blank" rel="noreferrer" className="bs-link">
                  Open Library ↗
                </a>
              </p>
            </>
          ) : (
            <>
              <h2 key="idle">
                <InkText text="Pick a book" intro />
              </h2>
              <p>Hover a spine and click to pull it off the shelf. Open it to read my notes; drag to turn it.</p>
            </>
          )}
        </div>
        {book ? (
          <>
            <ol className="bs-notes">
              {book.notes.map((n, i) => (
                <li key={n}>
                  <span className="meta">{pad(i + 1)}</span>
                  {n}
                </li>
              ))}
            </ol>
            <div className="bs-actions">
              <button className="sg-cta" onClick={toggleOpen} data-visible>
                <span>{open ? "Close book" : "Open book"}</span>
                <kbd>O</kbd>
              </button>
              <button className="meta bs-back" onClick={() => pick(null)}>
                Back on the shelf · Esc
              </button>
            </div>
          </>
        ) : null}
      </div>
    </footer>
  );
}

/** Registration marks and a figure caption around the stage. */
function StageFrame() {
  return (
    <div className="sg-frame" aria-hidden>
      <span className="mark tl" />
      <span className="mark tr" />
      <span className="mark bl" />
      <span className="mark br" />
      <span className="meta sg-fig bs-fig">Fig. 02 — Reading list, spine elevation</span>
      <div className="bs-block meta">
        <span>Dwg KG-Shelf-02</span>
        <span>Rev D</span>
        <span>Scale NTS</span>
        <span>Sheet 1/1</span>
      </div>
    </div>
  );
}

export default function Bookshelf() {
  useKeyboard();
  const hovered = useShelf((s) => s.hovered);
  const selected = useShelf((s) => s.selected);
  const pick = useShelf((s) => s.pick);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    rig.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setReady(true);
  }, []);

  return (
    <div className="bs-root">
      <Head />
      <div className="sg-stage bs-stage">
        {ready && (
          <Canvas
            flat
            dpr={[1, 2]}
            camera={{ fov: FOV, near: 0.1, far: 60, position: [0, 0.05, 9] }}
            gl={{ antialias: true, alpha: true }}
            onPointerMissed={() => !rig.dragged && pick(null)}
            style={{ cursor: hovered !== null && selected === null ? "pointer" : selected !== null ? "grab" : "auto" }}
          >
            <Suspense fallback={null}>
              <Scene />
            </Suspense>
          </Canvas>
        )}
        <StageFrame />
        <Loader />
      </div>
      {/* the same books as buttons, for keyboards and screen readers */}
      <ul className="bs-list" aria-label="Books">
        {books.map((b, i) => (
          <li key={b.slug}>
            <button aria-pressed={selected === i} onClick={() => pick(i)} className={selected === i ? "is-now" : ""}>
              <span>{pad(i + 1)}</span> {b.title}
            </button>
          </li>
        ))}
      </ul>
      <Foot />
      <WipeOut />
    </div>
  );
}
