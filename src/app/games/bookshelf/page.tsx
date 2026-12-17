import type { Metadata } from "next";
import Bookshelf from "@/games/bookshelf";
import "@/games/shell-game/shell-game.css";
import "@/games/bookshelf/bookshelf.css";

export const metadata: Metadata = {
  title: "Bookshelf",
  description: "The books that shaped how I work, as a 3D shelf on a technical drawing. Sort it, pull a book, open it.",
};

export default function BookshelfPage() {
  return <Bookshelf />;
}
