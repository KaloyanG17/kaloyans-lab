import { create } from "zustand";
import { books, orderFor, type SortKey } from "./books";

interface ShelfState {
  sort: SortKey;
  order: number[];
  /** Book index under the pointer or keyboard cursor. */
  hovered: number | null;
  /** Book pulled off the shelf. */
  selected: number | null;
  /** Whether the picked book's cover is swung open. */
  open: boolean;
  setSort: (k: SortKey) => void;
  hover: (i: number | null) => void;
  pick: (i: number | null) => void;
  toggleOpen: () => void;
  /** Move the cursor (or the picked book) left or right along the shelf. */
  step: (dir: -1 | 1) => void;
}

export const useShelf = create<ShelfState>((set, get) => ({
  sort: "shelf",
  order: orderFor("shelf"),
  hovered: null,
  selected: null,
  open: false,
  setSort: (sort) => set({ sort, order: orderFor(sort) }),
  hover: (hovered) => set({ hovered }),
  pick: (i) => {
    const { selected } = get();
    if (i === null || i === selected) set({ selected: null, open: false });
    else set({ selected: i, hovered: i, open: false });
  },
  toggleOpen: () => {
    if (get().selected !== null) set((s) => ({ open: !s.open }));
  },
  step: (dir) => {
    const { order, selected, hovered } = get();
    const cur = selected ?? hovered;
    const at = cur === null ? (dir > 0 ? -1 : order.length) : order.indexOf(cur);
    const next = order[(at + dir + order.length) % order.length];
    if (selected !== null) set({ selected: next, hovered: next, open: false });
    else set({ hovered: next });
  },
}));

export const totalPages = books.reduce((a, b) => a + b.pages, 0);
