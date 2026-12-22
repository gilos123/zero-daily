// The drawing library. The agent describes a scene as data, and this file draws it.
// The site never puts SVG that came from the database into the page: names, colours and
// numbers that are not on the lists below are ignored.

const FOX = '<path d="M50 118 Q20 190 40 214 L132 214 Q150 180 122 118Z" fill="#17183B"/><path d="M130 206 Q196 214 192 150 Q176 160 160 158 Q160 186 128 188Z" fill="#EE8434"/><path d="M192 150 Q176 160 160 158 Q164 136 184 126Z" fill="#FFF"/><path d="M26 20 L60 44 Q86 36 112 44 L146 20 L142 80 L86 134 L30 80Z" fill="#EE8434"/><path d="M30 80 L62 84 L86 134Z M142 80 L110 84 L86 134Z" fill="#FFF"/><path d="M34 58 Q86 46 138 58 L138 82 Q86 72 34 82Z" fill="#17183B"/><circle cx="64" cy="69" r="7" fill="#FFF"/><circle cx="108" cy="69" r="7" fill="#FFF"/><circle cx="86" cy="130" r="8" fill="#17183B"/>';

const OWL = '<path d="M38 60 L30 18 L68 40 Q100 28 132 40 L170 18 L162 60 Q178 100 172 145 Q160 205 100 206 Q40 205 28 145 Q22 100 38 60Z" fill="#6C5BC7"/><path d="M60 128 Q100 100 140 128 Q148 188 100 192 Q52 188 60 128Z" fill="#CFC6F7"/><path d="M84 142q8 9 16 0q8 9 16 0M76 160q8 9 16 0q8 9 16 0q8 9 16 0" fill="none" stroke="#6C5BC7" stroke-width="4" stroke-linecap="round"/><circle cx="70" cy="84" r="29" fill="#FFF"/><circle cx="130" cy="84" r="29" fill="#FFF"/><circle cx="74" cy="87" r="14" fill="#17183B"/><circle cx="126" cy="87" r="14" fill="#17183B"/><circle cx="79" cy="82" r="5" fill="#FFF"/><circle cx="131" cy="82" r="5" fill="#FFF"/><path d="M90 104 L110 104 L100 122Z" fill="#FFC94A"/><path d="M28 145 Q8 120 24 88 Q46 120 44 170Z" fill="#5443AE"/><path d="M172 145 Q192 120 176 88 Q154 120 156 170Z" fill="#5443AE"/><path d="M78 204v12M88 204v12M112 204v12M122 204v12" stroke="#FFC94A" stroke-width="7" stroke-linecap="round"/>';

const HEADPHONES = '<path d="M28 84 Q28 4 100 4 Q172 4 172 84" fill="none" stroke="#FFC94A" stroke-width="10"/><rect x="14" y="66" width="24" height="44" rx="11" fill="#FFC94A"/><rect x="162" y="66" width="24" height="44" rx="11" fill="#FFC94A"/>';

const PRINTER_MOUTHS = {
  sad: '<path d="M88 108q12 -14 24 0" fill="none" stroke="#17183B" stroke-width="5" stroke-linecap="round"/>',
  bored: '<path d="M80 104h40" fill="none" stroke="#17183B" stroke-width="5" stroke-linecap="round"/>',
  happy: '<path d="M82 100q18 16 36 0" fill="none" stroke="#17183B" stroke-width="5" stroke-linecap="round"/>',
};

// Every picture the agent may use, by name. Each takes a mood, which most ignore.
const PICTURES = {
  fox: () => FOX,
  owl: () => OWL,
  owl_headphones: () => OWL + HEADPHONES,
  printer: (mood) => `<rect x="56" y="0" width="88" height="56" fill="#FFF" stroke="#17183B" stroke-width="5"/><path d="M70 18h56M70 34h40" stroke="#8790B8" stroke-width="5"/><rect x="18" y="46" width="164" height="88" rx="14" fill="#8FB4F2" stroke="#17183B" stroke-width="5"/><circle cx="74" cy="82" r="8" fill="#17183B"/><circle cx="126" cy="82" r="8" fill="#17183B"/>${PRINTER_MOUTHS[mood] || PRINTER_MOUTHS.bored}<rect x="42" y="124" width="116" height="16" rx="5" fill="#17183B"/>`,
  computer: () => '<rect x="0" y="0" width="96" height="66" rx="7" fill="#FFF" stroke="#17183B" stroke-width="5"/><path d="M48 66v16M26 84h44" stroke="#17183B" stroke-width="6" stroke-linecap="round"/><path d="M16 20h40M16 34h56" stroke="#3347D6" stroke-width="5"/>',
  lock: () => '<path d="M14 40V26a22 22 0 0 1 44 0v14" fill="none" stroke="#17183B" stroke-width="9"/><rect x="0" y="38" width="72" height="56" rx="10" fill="#FFC94A" stroke="#17183B" stroke-width="5"/><circle cx="36" cy="62" r="8" fill="#17183B"/><path d="M36 64v14" stroke="#17183B" stroke-width="6"/>',
  open_lock: () => '<path d="M14 40V20a22 22 0 0 1 43 -7" fill="none" stroke="#17183B" stroke-width="9" stroke-linecap="round"/><rect x="0" y="38" width="72" height="56" rx="10" fill="#FFC94A" stroke="#17183B" stroke-width="5"/><circle cx="36" cy="62" r="8" fill="#17183B"/><path d="M36 64v14" stroke="#17183B" stroke-width="6"/>',
  open_door: () => '<rect x="0" y="0" width="130" height="184" fill="#FFC94A"/><path d="M130 0 L190 24 V202 L130 184Z" fill="#8FB4F2" stroke="#17183B" stroke-width="5"/><circle cx="176" cy="108" r="6" fill="#17183B"/>',
  box: () => '<path d="M0 28 L90 0 L180 28 V148 H0Z" fill="#C98B4E" stroke="#17183B" stroke-width="5"/><path d="M0 28H180" stroke="#17183B" stroke-width="5"/><rect x="72" y="4" width="36" height="50" fill="#F4E3C4"/>',
  masked_box: () => '<path d="M0 28 L90 0 L180 28 V148 H0Z" fill="#C98B4E" stroke="#17183B" stroke-width="5"/><path d="M0 28H180" stroke="#17183B" stroke-width="5"/><rect x="72" y="4" width="36" height="50" fill="#F4E3C4"/><path d="M22 66 Q90 50 158 66 V96 Q90 84 22 96Z" fill="#17183B"/><circle cx="60" cy="78" r="8" fill="#FFF"/><circle cx="120" cy="78" r="8" fill="#FFF"/><path d="M66 122q24 14 48 0" stroke="#17183B" stroke-width="5" fill="none" stroke-linecap="round"/>',
  stairs: () => '<path d="M0 142V108H80V72H160V36H240V0H360V142Z" fill="#17183B"/>',
  window: () => '<rect x="0" y="0" width="110" height="130" fill="#3F4390"/><path d="M55 0v130M0 65h110" stroke="#2B2D66" stroke-width="7"/><circle cx="82" cy="32" r="15" fill="#FFC94A"/>',
  key: () => '<circle cx="28" cy="28" r="22" fill="none" stroke="#FFC94A" stroke-width="13"/><path d="M50 28H128M104 28v22M122 28v16" stroke="#FFC94A" stroke-width="13" stroke-linecap="round" fill="none"/>',
  crown: () => '<path d="M0 60 L8 8 L36 36 L60 0 L84 36 L112 8 L120 60Z" fill="#FFC94A" stroke="#17183B" stroke-width="5" stroke-linejoin="round"/>',
  badge: () => '<rect x="0" y="16" width="84" height="104" rx="10" fill="#FFF" stroke="#17183B" stroke-width="5"/><rect x="28" y="4" width="28" height="20" rx="6" fill="#17183B"/><circle cx="42" cy="56" r="16" fill="#8FB4F2" stroke="#17183B" stroke-width="5"/><path d="M18 100q24 -26 48 0" fill="#8FB4F2" stroke="#17183B" stroke-width="5"/>',
  envelope: () => '<rect x="0" y="0" width="140" height="92" rx="8" fill="#FFF" stroke="#17183B" stroke-width="5"/><path d="M4 8 L70 56 L136 8" fill="none" stroke="#17183B" stroke-width="5"/>',
  server: () => '<rect x="0" y="0" width="100" height="150" rx="10" fill="#8FB4F2" stroke="#17183B" stroke-width="5"/><path d="M0 50H100M0 100H100" stroke="#17183B" stroke-width="5"/><path d="M18 25h34M18 75h34M18 125h34" stroke="#17183B" stroke-width="6" stroke-linecap="round"/><circle cx="80" cy="25" r="6" fill="#FFC94A"/><circle cx="80" cy="75" r="6" fill="#FFC94A"/><circle cx="80" cy="125" r="6" fill="#FFC94A"/>',
  network: () => '<path d="M240 130 L78 80 M240 130 L402 80 M240 130 L78 206 M240 130 L402 206" stroke="#17183B" stroke-width="6" stroke-dasharray="4 14" stroke-linecap="round"/>',
};

const BACKDROPS = {
  night: ['#2B2D66', '#17183B'],
  day: ['#C9D6F8', '#8D9BD0'],
  mint: ['#BDE3DF', '#5E9F9A'],
  teal: ['#79C3BE', '#79C3BE'],
  sand: ['#F7B955', '#D98E22'],
  orange: ['#F2A65A', '#F2A65A'],
};

const number = (value, fallback, low, high) =>
  Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : fallback;

export const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// scene: {"backdrop": "night", "pictures": [{"name": "fox", "x": 322, "y": 70, "scale": 0.72, "mood": "sad"}]}
// The canvas is 480 wide and 260 tall. Later pictures are drawn on top.
export function drawScene(scene, alt) {
  const [wall, floor] = Object.hasOwn(BACKDROPS, scene?.backdrop) ? BACKDROPS[scene.backdrop] : BACKDROPS.night;
  const pictures = (Array.isArray(scene?.pictures) ? scene.pictures : [])
    .filter((p) => Object.hasOwn(PICTURES, p?.name))
    .slice(0, 12)
    .map((p) => {
      const x = number(p.x, 0, -200, 480);
      const y = number(p.y, 0, -200, 260);
      const scale = number(p.scale, 1, 0.1, 3);
      return `<g transform="translate(${x} ${y}) scale(${scale})">${PICTURES[p.name](p.mood)}</g>`;
    })
    .join('');
  const label = alt ? `role="img" aria-label="${escapeHtml(alt)}"` : 'aria-hidden="true"';
  return `<svg class="scene" viewBox="0 0 480 260" ${label}><rect width="480" height="260" fill="${wall}"/><rect y="214" width="480" height="46" fill="${floor}"/>${pictures}</svg>`;
}

export const owl = (className, headphones = false) =>
  `<svg class="${className}" viewBox="0 0 200 220" aria-hidden="true">${OWL}${headphones ? HEADPHONES : ''}</svg>`;

export const nightCity = () =>
  `<svg class="scene" viewBox="0 0 460 380" role="img" aria-label="ינשוף עם אוזניות יושב על ענף מעל עיר בלילה"><circle cx="96" cy="78" r="40" fill="#FFC94A"/><circle cx="114" cy="66" r="34" fill="#1E1F4B"/><circle cx="200" cy="40" r="3" fill="#FFF"/><circle cx="392" cy="60" r="3" fill="#FFF"/><circle cx="430" cy="150" r="2.5" fill="#FFF"/><circle cx="40" cy="180" r="2.5" fill="#FFF"/><circle cx="330" cy="26" r="2" fill="#FFF"/><circle cx="150" cy="130" r="2" fill="#FFF"/><path d="M0 380V300h50v-40h60v60h40v-34h70v54h60v-70h64v50h40v34h36v46Z" fill="#2F3278"/><path d="M60 322 Q230 300 410 316" stroke="#8A5A3B" stroke-width="16" stroke-linecap="round" fill="none"/><g transform="translate(128 76) scale(1.1)">${OWL}${HEADPHONES}</g></svg>`;

const ICONS = {
  home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
  play: '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M6 4.5h4.5v15H6zM13.5 4.5H18v15h-4.5z" fill="currentColor" stroke="none"/>',
  podcast: '<path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1-1z"/>',
  story: '<path d="M12 6C10 4.5 7 4 3 4v14c4 0 7 .5 9 2 2-1.5 5-2 9-2V4c-4 0-7 .5-9 2zM12 6v14"/>',
  comic: '<path d="M3 4h10v7H3zM16 4h5v7h-5zM3 14h6v6H3zM12 14h9v6h-9z"/>',
  urgent: '<path d="M12 3.5 22 20H2zM12 10v4.5M12 17.2v.1"/>',
  mail: '<path d="M3 5.5h18v13H3zM3 6.5l9 7 9-7"/>',
  calendar: '<path d="M4 6h16v14H4zM4 10.5h16M8 3.5v4M16 3.5v4"/>',
  skip: '<path d="M5 12h14"/>',
  mic: '<path d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  send: '<path d="M20 12H4M10 6l-6 6 6 6"/>',
  save: '<path d="M6 3.5h12v17l-6-4.5-6 4.5z"/>',
  done: '<path d="M4.5 12.5 10 18 20 6.5"/>',
};

export const icon = (name, size = 26) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
