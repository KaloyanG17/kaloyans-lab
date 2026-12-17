const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export interface Book {
  slug: string;
  title: string;
  author: string;
  year: number;
  pages: number;
  /** Open Library work page. */
  link: string;
  /** What I took from it, in my own words. Shown on the book's title page and below the shelf. */
  notes: string[];
}

/**
 * The shelf. To add a book: add an entry here and drop its cover at
 * public/books/<slug>.jpg (covers, page counts and years come from Open Library).
 */
export const books: Book[] = [
  {
    slug: "atomic-habits",
    title: "Atomic Habits",
    author: "James Clear",
    year: 2016,
    pages: 322,
    link: "https://openlibrary.org/works/OL17930368W",
    notes: [
      "Small improvements compound: 1% a day is the whole game.",
      "Change who you think you are, and the habits follow.",
      "Design the environment so the good choice is the easy one.",
    ],
  },
  {
    slug: "the-48-laws-of-power",
    title: "The 48 Laws of Power",
    author: "Robert Greene",
    year: 1998,
    pages: 452,
    link: "https://openlibrary.org/works/OL1968368W",
    notes: [
      "Read people and rooms before you act in them.",
      "Say less than you know; let the work speak.",
      "Useful as a map of how others play, not a script to follow.",
    ],
  },
  {
    slug: "protocols",
    title: "Protocols",
    author: "Andrew Huberman",
    year: 2025,
    pages: 352,
    link: "https://openlibrary.org/works/OL37577832W",
    notes: [
      "Morning light sets the clock for the whole day.",
      "Sleep is the foundation everything else stands on.",
      "Treat focus, training and recovery as tools you can tune.",
    ],
  },
  {
    slug: "the-almanack-of-naval-ravikant",
    title: "The Almanack of Naval Ravikant",
    author: "Eric Jorgenson",
    year: 2020,
    pages: 242,
    link: "https://openlibrary.org/works/OL22255847W",
    notes: [
      "Build specific knowledge that can't be taught in a course.",
      "Code and media are leverage that work while you sleep.",
      "Happiness is a skill you practise, not a prize you win.",
    ],
  },
  {
    slug: "mastery",
    title: "Mastery",
    author: "Robert Greene",
    year: 2012,
    pages: 344,
    link: "https://openlibrary.org/works/OL17429337W",
    notes: [
      "Find the work that pulls at you and commit to it early.",
      "A long apprenticeship beats a short cut.",
      "Thousands of hours turn rules into intuition.",
    ],
  },
  {
    slug: "the-diary-of-a-ceo",
    title: "The Diary of a CEO",
    author: "Steven Bartlett",
    year: 2023,
    pages: 333,
    link: "https://openlibrary.org/works/OL35721219W",
    notes: [
      "Keep filling the buckets: knowledge, skills, network, resources, reputation.",
      "Out-fail the competition: more attempts, faster lessons.",
      "Small details are what people remember.",
    ],
  },
];

export const coverUrl = (slug: string) => `${BASE}/books/${slug}.jpg`;

export type SortKey = "shelf" | "title" | "author" | "year" | "pages";

export const SORTS: { key: SortKey; label: string }[] = [
  { key: "shelf", label: "Shelf" },
  { key: "title", label: "Title" },
  { key: "author", label: "Author" },
  { key: "year", label: "Year" },
  { key: "pages", label: "Pages" },
];

/** Book indices in display order for a sort. */
export function orderFor(key: SortKey): number[] {
  const idx = books.map((_, i) => i);
  const by: Record<SortKey, (a: number, b: number) => number> = {
    shelf: (a, b) => a - b,
    title: (a, b) => books[a].title.replace(/^The /, "").localeCompare(books[b].title.replace(/^The /, "")),
    author: (a, b) =>
      books[a].author.split(" ").at(-1)!.localeCompare(books[b].author.split(" ").at(-1)!) || a - b,
    year: (a, b) => books[a].year - books[b].year,
    pages: (a, b) => books[a].pages - books[b].pages,
  };
  return idx.sort(by[key]);
}
