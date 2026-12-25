/*
 * Runs before first paint (inlined into index.html at build and allowed by its CSP hash) so the page never
 * flashes the wrong theme. Order of precedence: a choice made with the toggle during the current season, then
 * the seasonal theme, if one is running (src/lib/seasons.ts); outside the seasons, the last light or dark the
 * visitor picked, then the device setting, then dark.
 * vite.config.ts replaces __SEASONS__ with the table in src/lib/seasons.ts.
 * Keep the logic in sync with src/lib/seasons.ts and src/state/ThemeProvider.tsx.
 */
(function () {
  var seasons = __SEASONS__;
  var now = new Date();
  var day = (now.getMonth() + 1) * 100 + now.getDate();
  var season = null;
  var key = '';
  for (var i = 0; i < seasons.length; i++) {
    var s = seasons[i];
    var start = s.start[0] * 100 + s.start[1];
    var end = s.end[0] * 100 + s.end[1];
    var wraps = end < start;
    if (wraps ? day >= start || day <= end : day >= start && day <= end) {
      season = s;
      key = s.tag + ((now.getFullYear() - (wraps && day <= end ? 1 : 0)) % 100);
      break;
    }
  }

  // Saved as "<theme>@<season key>@<last light or dark>".
  var stored = [];
  try {
    stored = (localStorage.getItem('rc:theme') || '').split('@');
  } catch (e) {
    /* storage unavailable: the defaults */
  }
  var plain = function (t) {
    return t === 'light' || t === 'dark';
  };

  var theme;
  if (season) {
    theme = stored[1] === key && (plain(stored[0]) || stored[0] === season.id) ? stored[0] : season.id;
  } else if (plain(stored[0])) theme = stored[0];
  else if (plain(stored[2])) theme = stored[2];
  else theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';

  document.documentElement.setAttribute('data-theme', theme);
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'light' ? '#EBDEB6' : theme === 'dark' ? '#0B0B0D' : season.color);
})();
