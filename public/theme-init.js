// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

// Runs before first paint (loaded from index.html) so the theme never flashes; a file, not inline, so the CSP needs no script hash.
(function () {
  try {
    var stored = localStorage.getItem("scotri.theme");
    var dark = stored ? stored === "dark" : matchMedia("(prefers-color-scheme: light)").matches === false;
    if (dark) document.documentElement.classList.add("dark");
  } catch {}
})();

