/*
 * Runs before first paint (inlined into index.html at build and allowed by its CSP hash) so the page never
 * flashes the wrong theme. Order of precedence: a choice the visitor made with the toggle (kept for
 * later visits, so someone who switched away from the holiday theme isn't switched back), then the
 * holiday theme as the default.
 * Keep the logic in sync with src/state/ThemeProvider.tsx.
 */
(function () {
  var theme = 'christmas';
  try {
    // Saved as "<theme>@<tag>". A choice without the current tag (made before it, or under an older tag)
    // is ignored, so everyone sees the default once. Bump the tag to do it again. Keep it in sync with
    // CHOICE_TAG in src/state/ThemeProvider.tsx.
    var stored = (localStorage.getItem('rc:theme') || '').split('@');
    if (stored[1] === 'xmas26' && (stored[0] === 'light' || stored[0] === 'dark' || stored[0] === 'christmas')) theme = stored[0];
  } catch (e) {
    /* storage unavailable: the default holiday theme */
  }
  document.documentElement.setAttribute('data-theme', theme);
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'light' ? '#EBDEB6' : theme === 'christmas' ? '#0B1F15' : '#0B0B0D');
})();
