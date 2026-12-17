"use client";

import dynamic from "next/dynamic";

/** WebGL only runs in the browser, so the shelf is never server-rendered. */
const Bookshelf = dynamic(() => import("./Bookshelf"), { ssr: false });

export default Bookshelf;
