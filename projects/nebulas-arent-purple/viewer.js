// Nebula layer viewer. Renders into #nebula-viewer.
// Used by index.html (standalone page) and viewer.html (viewer only).
document.getElementById("nebula-viewer").innerHTML = `
<div class="tabs" role="tablist">
	<button type="button" role="tab" id="tab-editor" aria-selected="true">Editor</button>
	<button type="button" role="tab" id="tab-gallery" aria-selected="false">Gallery</button>
</div>
<div id="editor">
<div class="wrap">
	<div class="view">
		<div class="frame" id="frame"><canvas id="out" width="1257" height="1462"></canvas></div>
		<div class="status"><button id="fullscreen" type="button">Fullscreen</button> <button id="cropped" type="button" class="toggle" aria-pressed="false">Cropped</button> <span id="status">Loading filters…</span></div>
	</div>
	<div class="controls">
		<fieldset>
			<legend>Composite</legend>
			<div class="global">
				<label>Image <select id="target"></select></label>
				<label>Crop
					<select id="crop">
						<option value="">Full</option>
						<option value="-zoom">Zoom (native pixels)</option>
					</select>
				</label>
			</div>
			<div class="global">
				<label>Blend
					<select id="blend">
						<option value="add">Add</option>
						<option value="normal">Normal (alpha over)</option>
						<option value="screen">Screen</option>
						<option value="max">Lighten</option>
					</select>
				</label>
			</div>
			<div class="global">
				<span>Presets</span>
				<button id="preset2005" type="button">2005 release colours</button>
				<button id="presetPurple" type="button">Purple</button>
				<button id="presetChristmas" type="button">Christmas</button>
				<button id="presetSprayPaint" type="button">Spray paint (Ring)</button>
			</div>
			<div class="global">
				<input type="text" id="saveName" placeholder="Name" aria-label="Name for the gallery">
				<button id="saveGallery" type="button">Save to gallery</button>
			</div>
			<div class="global">
				<button id="copyConfig" type="button">Copy configuration as JSON</button>
				<button id="importConfig" type="button">Import JSON</button>
			</div>
			<div class="sub" id="configMsg"></div>
			<textarea id="configText" rows="6" spellcheck="false" placeholder="Paste a configuration here, then press Import JSON."></textarea>
		</fieldset>
		<div id="layers" class="controls"></div>
	</div>
</div>
</div>
<div id="gallery" hidden>
	<p class="sub">Presets and the images you saved. Open one to keep editing it. Saved images live in this browser only.</p>
	<div class="cards" id="cards"></div>
</div>
`;

const FILTERS = {
	f469n: {
		line: "He II 468.6 nm", nm: 468.6,
		about: "Ionised helium. It needs very energetic ultraviolet light, so it only shows the hottest gas: close to the Ring's central star.",
	},
	f487n: {
		line: "Hβ 486.1 nm", nm: 486.1,
		about: "Hydrogen β. The weaker partner of Hα, from the same ionised hydrogen. Its ratio to Hα shows how much dust reddens the light.",
	},
	f502n: {
		line: "[O III] 500.7 nm", nm: 500.7,
		about: "Doubly ionised oxygen: oxygen that has lost two electrons. It needs hard ultraviolet light, so it marks gas lit strongly by the energy source: the pulsar's synchrotron nebula in the Crab, the hot central star in the Ring, young stars beside M16.",
	},
	f547m: {
		line: "continuum ~547 nm", nm: 547, continuum: true,
		about: "A wider band that misses the bright emission lines, so it shows continuum light. In the Crab that is synchrotron glow from fast electrons spiralling in the pulsar's magnetic field. Elsewhere it is mostly stars.",
	},
	f631n: {
		line: "[O I] 630.0 nm", nm: 630.0,
		about: "Neutral oxygen. It comes from dense, shielded gas where little ionising light gets in: the cores of the Crab's filaments.",
	},
	f656n: {
		line: "Hα 656.3 nm", nm: 656.3,
		about: "Hydrogen α: ionised hydrogen recombining. Usually the brightest line, and it traces the bulk of the ionised gas. Some [N II] light leaks into this filter.",
	},
	f658n: {
		line: "[N II] 658.3 nm", nm: 658.3,
		about: "Singly ionised nitrogen. It traces low-ionisation gas towards the outer edges of ionised regions. Some Hα light leaks into this filter.",
	},
	f673n: {
		line: "[S II] 671.6 + 673.1 nm", nm: 672.4,
		about: "Singly ionised sulphur. It traces partly ionised gas at the edges of ionised regions: the layer between the [O III] skin and the [O I] core of each Crab filament, and the lit surfaces of M16's pillars.",
	},
};

// Each target has a full crop in data/<id>/ and a zoom crop in data/<id>-zoom/.
const TARGETS = {
	quick: {
		label: "Crab Nebula (M1), field 4",
		filters: ["f502n", "f547m", "f631n", "f673n"],
		colors: { f502n: "#ff3a2a", f547m: "#808080", f631n: "#2f6bff", f673n: "#2fe05a" },  // 2005 release
	},
	m16: { label: "Pillars of Creation (M16)", filters: ["f502n", "f547m", "f656n", "f673n"] },
	m57: { label: "Ring Nebula (M57)", filters: ["f469n", "f487n", "f502n", "f547m", "f656n", "f658n", "f673n"] },
};

// Without a set palette, line filters run blue to red by wavelength. Continuum is grey.
function defaultColors(target) {
	const t = TARGETS[target];
	if (t.colors) return t.colors;
	const lines = t.filters.filter(id => !FILTERS[id].continuum).sort((a, b) => FILTERS[a].nm - FILTERS[b].nm);
	const out = { f547m: "#808080" };
	lines.forEach((id, i) => { out[id] = hslToHex(240 * (1 - i / Math.max(lines.length - 1, 1)), 1, 0.55); });
	return out;
}

function hslToHex(h, s, l) {
	const f = n => {
		const k = (n + h / 30) % 12;
		const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
		return Math.round(c * 255).toString(16).padStart(2, "0");
	};
	return `#${f(0)}${f(8)}${f(4)}`;
}

// Params marked proc rerun the layer pipeline. The rest only recomposite.
const PARAMS = [
	{ key: "intensity", label: "Intensity", min: 0, max: 3, step: 0.05, value: 1 },
	{ key: "alpha", label: "Alpha", min: 0, max: 1, step: 0.01, value: 1 },
	{ key: "black", label: "Black point", min: 0, max: 1, step: 0.01, value: 0.05, proc: true },
	{ key: "white", label: "White point", min: 0, max: 1, step: 0.01, value: 1, proc: true },
	{ key: "gamma", label: "Gamma", min: 0.2, max: 3, step: 0.05, value: 1, proc: true },
	{ key: "blur", label: "Blur σ", min: 0, max: 20, step: 0.5, value: 0, proc: true },
	{ key: "dx", label: "Offset x", min: -100, max: 100, step: 1, value: 0 },
	{ key: "dy", label: "Offset y", min: -100, max: 100, step: 1, value: 0 },
	{ key: "gain", label: "Effect gain", min: 0.5, max: 20, step: 0.5, value: 4, proc: true, modes: ["edges", "dog"] },
	{ key: "s1", label: "DoG σ small", min: 0.5, max: 10, step: 0.5, value: 1, proc: true, modes: ["dog"] },
	{ key: "s2", label: "DoG σ large", min: 1, max: 40, step: 0.5, value: 4, proc: true, modes: ["dog"] },
];

const canvas = document.getElementById("out");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");
let W = 0, H = 0;
const layers = [];
let dataset = "quick";
let solo = null;  // id of the soloed layer, or null

// ---------- image processing ----------

// Three box blurs approximate a Gaussian. Each pass is O(n) whatever σ is.
function boxesForGauss(sigma, n) {
	let wl = Math.floor(Math.sqrt(12 * sigma * sigma / n + 1));
	if (wl % 2 === 0) wl--;
	const m = Math.round((12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4));
	return Array.from({ length: n }, (_, i) => ((i < m ? wl : wl + 2) - 1) / 2);
}

function boxH(src, dst, r) {
	const inv = 1 / (2 * r + 1), last = W - 1;
	for (let y = 0; y < H; y++) {
		const row = y * W;
		let acc = 0;
		for (let k = -r; k <= r; k++) acc += src[row + Math.min(Math.max(k, 0), last)];
		for (let x = 0; x < W; x++) {
			dst[row + x] = acc * inv;
			acc += src[row + Math.min(x + r + 1, last)] - src[row + Math.max(x - r, 0)];
		}
	}
}

function boxV(src, dst, r) {
	const inv = 1 / (2 * r + 1), last = H - 1;
	for (let x = 0; x < W; x++) {
		let acc = 0;
		for (let k = -r; k <= r; k++) acc += src[Math.min(Math.max(k, 0), last) * W + x];
		for (let y = 0; y < H; y++) {
			dst[y * W + x] = acc * inv;
			acc += src[Math.min(y + r + 1, last) * W + x] - src[Math.max(y - r, 0) * W + x];
		}
	}
}

function gauss(src, sigma) {
	const a = Float32Array.from(src);
	if (sigma <= 0) return a;
	const tmp = new Float32Array(a.length);
	for (const r of boxesForGauss(sigma, 3)) {
		if (r < 1) continue;
		boxH(a, tmp, r);
		boxV(tmp, a, r);
	}
	return a;
}

function sobel(src) {
	const out = new Float32Array(src.length);
	for (let y = 1; y < H - 1; y++) {
		for (let x = 1; x < W - 1; x++) {
			const i = y * W + x;
			const gx = -src[i - W - 1] - 2 * src[i - 1] - src[i + W - 1] + src[i - W + 1] + 2 * src[i + 1] + src[i + W + 1];
			const gy = -src[i - W - 1] - 2 * src[i - W] - src[i - W + 1] + src[i + W - 1] + 2 * src[i + W] + src[i + W + 1];
			out[i] = Math.hypot(gx, gy);
		}
	}
	return out;
}

function processLayer(L) {
	const p = L.p, n = W * H;
	let v = new Float32Array(n);
	const span = Math.max(p.white - p.black, 1e-3), g = 1 / p.gamma;
	for (let i = 0; i < n; i++) {
		const t = Math.min(Math.max((L.src[i] - p.black) / span, 0), 1);
		v[i] = Math.pow(t, g);
	}
	if (p.blur > 0) v = gauss(v, p.blur);
	if (L.mode === "edges") {
		v = sobel(v);
		for (let i = 0; i < n; i++) v[i] *= p.gain / 4;
	} else if (L.mode === "dog") {
		const a = gauss(v, p.s1), b = gauss(v, p.s2);
		for (let i = 0; i < n; i++) v[i] = Math.max(a[i] - b[i], 0) * p.gain;
	}
	L.out = v;
}

function composite() {
	const n = W * H, blend = document.getElementById("blend").value;
	const acc = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
	for (const L of layers) {
		if (solo ? L.id !== solo : !L.visible) continue;
		// Value 0 maps to the start colour, 1 to the end colour.
		const s0 = hexToRgb(L.start).map(k => k * L.p.intensity);
		const e0 = hexToRgb(L.color).map(k => k * L.p.intensity);
		const a = L.p.alpha;
		const dx = L.p.dx | 0, dy = L.p.dy | 0;
		for (let y = 0; y < H; y++) {
			const sy = y - dy;
			if (sy < 0 || sy >= H) continue;
			for (let x = 0; x < W; x++) {
				const sx = x - dx;
				if (sx < 0 || sx >= W) continue;
				const v = L.out[sy * W + sx], i = y * W + x;
				for (let k = 0; k < 3; k++) {
					const col = s0[k] + (e0[k] - s0[k]) * v;
					if (blend === "add") acc[k][i] += col * a;
					else if (blend === "max") acc[k][i] = Math.max(acc[k][i], col * a);
					else if (blend === "normal") acc[k][i] = acc[k][i] * (1 - a) + col * a;
					else acc[k][i] = 1 - (1 - Math.min(acc[k][i], 1)) * (1 - Math.min(col * a, 1));
				}
			}
		}
	}
	const img = ctx.createImageData(W, H), d = img.data;
	for (let i = 0; i < n; i++) {
		d[4 * i] = acc[0][i] * 255;
		d[4 * i + 1] = acc[1][i] * 255;
		d[4 * i + 2] = acc[2][i] * 255;
		d[4 * i + 3] = 255;
	}
	ctx.putImageData(img, 0, 0);
}

// Accepts "#rrggbb", "rrggbb", "r,g,b" or "rgb(r, g, b)" with 0-255 channels.
function parseColor(text) {
	const t = text.trim();
	if (/^#?[0-9a-f]{6}$/i.test(t)) return "#" + t.replace("#", "").toLowerCase();
	const m = t.match(/^(?:rgb\(\s*)?(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*\)?$/i);
	if (!m || m.slice(1).some(n => +n > 255)) return null;
	return "#" + m.slice(1).map(n => (+n).toString(16).padStart(2, "0")).join("");
}

function hexToRgb(h) {
	const n = parseInt(h.slice(1), 16);
	return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

// ---------- render scheduling ----------

let queued = false;
function schedule() {
	if (queued) return;
	queued = true;
	requestAnimationFrame(() => {
		queued = false;
		const t0 = performance.now();
		const redone = layers.filter(L => L.dirty);
		for (const L of redone) { processLayer(L); L.dirty = false; }
		const t1 = performance.now();
		composite();
		const t2 = performance.now();
		if (thumbFor) { thumbs[thumbFor] = captureThumb(); thumbFor = null; }
		statusEl.textContent = `${W}×${H} px · processed ${redone.length} layer(s) in ${(t1 - t0).toFixed(0)} ms · composite ${(t2 - t1).toFixed(0)} ms`;
	});
}

// ---------- controls ----------

function buildControls(L) {
	const fs = document.createElement("details");
	fs.className = "layer";
	fs.open = true;
	fs.innerHTML = `<summary><span class="swatch"></span><b>${L.name}</b> <span class="sub">${L.line}</span></summary>`;
	const swatch = fs.querySelector(".swatch");
	const paintSwatch = () => { swatch.style.background = `linear-gradient(90deg, ${L.start}, ${L.color})`; };
	paintSwatch();

	const head = document.createElement("div");
	head.className = "head";
	head.innerHTML = `
		<label><input type="checkbox" id="${L.id}-on" checked> Show</label>
		<button type="button" id="${L.id}-solo" class="solo" aria-pressed="false">Solo</button>
		<label>Start <input type="color" id="${L.id}-start" value="${L.start}"><input type="text" class="hex" id="${L.id}-start-text" value="${L.start}" aria-label="Start colour, hex or R,G,B"></label>
		<label>End <input type="color" id="${L.id}-color" value="${L.color}"><input type="text" class="hex" id="${L.id}-color-text" value="${L.color}" aria-label="End colour, hex or R,G,B"></label>
		<label>Effect
			<select id="${L.id}-mode">
				<option value="none">None</option>
				<option value="edges">Edges (Sobel)</option>
				<option value="dog">Difference of Gaussians</option>
			</select>
		</label>`;
	const about = document.createElement("p");
	about.className = "sub about";
	about.textContent = L.about;
	fs.append(about, head);

	const rows = [];
	const grid = document.createElement("div");
	grid.className = "params";
	fs.append(grid);
	for (const P of PARAMS) {
		const row = document.createElement("label");
		row.className = "row";
		row.innerHTML = `<span>${P.label}</span>
			<input type="range" id="${L.id}-${P.key}" min="${P.min}" max="${P.max}" step="${P.step}" value="${L.p[P.key]}">
			<output>${L.p[P.key]}</output>`;
		const input = row.querySelector("input"), out = row.querySelector("output");
		input.addEventListener("input", () => {
			L.p[P.key] = +input.value;
			out.textContent = input.value;
			if (P.proc) L.dirty = true;
			schedule();
		});
		L.inputs[P.key] = input;
		rows.push([P, row]);
		grid.append(row);
	}

	const showRows = () => { for (const [P, row] of rows) row.hidden = !!P.modes && !P.modes.includes(L.mode); };
	showRows();

	head.querySelector(`#${L.id}-on`).addEventListener("change", e => { L.visible = e.target.checked; schedule(); });
	head.querySelector(`#${L.id}-solo`).addEventListener("click", () => {
		solo = solo === L.id ? null : L.id;
		for (const M of layers) document.getElementById(`${M.id}-solo`).setAttribute("aria-pressed", String(M.id === solo));
		schedule();
	});
	for (const key of ["start", "color"]) {
		const picker = head.querySelector(`#${L.id}-${key}`), text = head.querySelector(`#${L.id}-${key}-text`);
		picker.addEventListener("input", () => { L[key] = picker.value; text.value = picker.value; paintSwatch(); schedule(); });
		text.addEventListener("change", () => {
			const hex = parseColor(text.value);
			if (!hex) { text.value = L[key]; return; }
			picker.value = hex;
			picker.dispatchEvent(new Event("input"));
		});
	}
	head.querySelector(`#${L.id}-mode`).addEventListener("change", e => {
		L.mode = e.target.value; L.dirty = true; showRows(); schedule();
	});
	document.getElementById("layers").append(fs);
}

document.getElementById("blend").addEventListener("change", schedule);
// Cropped: a 1.5× view of the image centre. Display only; the render and saves are unchanged.
document.getElementById("cropped").addEventListener("click", e => {
	const on = e.target.getAttribute("aria-pressed") !== "true";
	e.target.setAttribute("aria-pressed", String(on));
	document.getElementById("frame").classList.toggle("cropped", on);
});
document.getElementById("fullscreen").addEventListener("click", () => {
	document.getElementById("frame").requestFullscreen?.().catch(e => { statusEl.textContent = `Fullscreen was refused: ${e.message}`; });
});

// ---------- share configuration ----------

const configText = document.getElementById("configText");
const configMsg = document.getElementById("configMsg");

function getConfig() {
	return {
		version: 1,
		dataset,
		blend: document.getElementById("blend").value,
		layers: Object.fromEntries(layers.map(L => [L.id, { visible: L.visible, start: L.start, color: L.color, mode: L.mode, ...L.p }])),
	};
}

function setControl(el, value, event) {
	if (!el || value === undefined) return;
	if (el.type === "checkbox") el.checked = !!value;
	else el.value = value;
	el.dispatchEvent(new Event(event));
}

function applyConfig(cfg) {
	setControl(document.getElementById("blend"), cfg.blend, "change");
	for (const L of layers) {
		const c = cfg.layers?.[L.id];
		if (!c) continue;
		setControl(document.getElementById(`${L.id}-on`), c.visible, "change");
		setControl(document.getElementById(`${L.id}-start`), c.start, "input");
		setControl(document.getElementById(`${L.id}-color`), c.color, "input");
		setControl(document.getElementById(`${L.id}-mode`), c.mode, "change");
		for (const P of PARAMS) setControl(L.inputs[P.key], c[P.key], "input");
	}
}

// Christmas: red DoG of the continuum, green Sobel edges of [O I], over the other two lines.
const CHRISTMAS = {
	dataset: "quick",
	blend: "add",
	layers: {
		f502n: { visible: true, color: "#29ffd4", mode: "none", intensity: 0.45, black: 0.05, white: 1, gamma: 1, blur: 0, dx: 0, dy: 0, gain: 4, s1: 1, s2: 4 },
		f547m: { visible: true, color: "#ff2020", mode: "dog", intensity: 0.9, black: 0.05, white: 1, gamma: 1, blur: 0, dx: 0, dy: 0, gain: 8, s1: 2, s2: 13 },
		f631n: { visible: true, color: "#20d040", mode: "edges", intensity: 1, black: 0.22, white: 0.66, gamma: 1, blur: 2.5, dx: 0, dy: 0, gain: 4, s1: 1, s2: 4 },
		f673n: { visible: true, color: "#2fe05a", mode: "none", intensity: 1, black: 0.05, white: 1, gamma: 1, blur: 0, dx: 0, dy: 0, gain: 4, s1: 1, s2: 4 },
	},
};

// Purple: three flat purple-to-green layers, plus a faint DoG of [S II].
const PURPLE = {
	dataset: "quick",
	blend: "add",
	layers: {
		f502n: { visible: true, color: "#359251", mode: "none", intensity: 1, gamma: 1, black: 0.05, white: 1, dx: 0, dy: 0, blur: 0, gain: 4, s1: 1, s2: 4 },
		f547m: { visible: true, color: "#400080", mode: "none", intensity: 1, gamma: 1, black: 0.05, white: 1, dx: 0, dy: 0, blur: 0, gain: 4, s1: 1, s2: 4 },
		f631n: { visible: true, color: "#c03cff", mode: "none", intensity: 1, gamma: 1, black: 0.05, white: 1, dx: 0, dy: 0, blur: 0, gain: 4, s1: 1, s2: 4 },
		f673n: { visible: true, color: "#4542ff", mode: "dog", intensity: 0.5, gamma: 1.1, black: 0.05, white: 1, dx: 0, dy: 0, blur: 0, gain: 20, s1: 1, s2: 4 },
	},
};

// Spray paint: Ring Nebula. Hα, [N II] and [S II] pulled apart by offsets, over a DoG of the continuum.
const SPRAY_PAINT = {
	dataset: "m57",
	blend: "add",
	layers: {
		f469n: { visible: false, start: "#000000", color: "#1a1aff", mode: "none", intensity: 1, alpha: 1, black: 0.05, white: 1, gamma: 1, blur: 0, dx: 0, dy: 0, gain: 4, s1: 1, s2: 4 },
		f487n: { visible: false, start: "#000000", color: "#1ad1ff", mode: "none", intensity: 1, alpha: 1, black: 0.05, white: 1, gamma: 1, blur: 0, dx: 0, dy: 0, gain: 4, s1: 1, s2: 4 },
		f502n: { visible: true, start: "#000000", color: "#1aff75", mode: "none", intensity: 0.3, alpha: 1, black: 0.05, white: 1, gamma: 1, blur: 0, dx: 0, dy: 0, gain: 4, s1: 1, s2: 4 },
		f547m: { visible: true, start: "#000000", color: "#808080", mode: "dog", intensity: 2.3, alpha: 1, black: 0.05, white: 1, gamma: 1, blur: 0, dx: 0, dy: 0, gain: 4, s1: 1, s2: 4 },
		f656n: { visible: true, start: "#000000", color: "#1aa7ff", mode: "none", intensity: 0.75, alpha: 0.63, black: 0.26, white: 1, gamma: 1, blur: 0, dx: -17, dy: 17, gain: 4, s1: 1, s2: 4 },
		f658n: { visible: true, start: "#000000", color: "#ffd11a", mode: "none", intensity: 1, alpha: 1, black: 0.05, white: 1, gamma: 1, blur: 0, dx: -19, dy: -9, gain: 4, s1: 1, s2: 4 },
		f673n: { visible: true, start: "#000000", color: "#ff1a1a", mode: "none", intensity: 1, alpha: 1, black: 0.05, white: 1, gamma: 1, blur: 0, dx: -33, dy: -42, gain: 4, s1: 1, s2: 4 },
	},
};

// Each preset names its source image. Clicking one loads that image fresh, then applies it.
const PRESET_2005 = { dataset: "quick", layers: Object.fromEntries(Object.entries(TARGETS.quick.colors).map(([id, color]) => [id, { color }])) };
const PRESETS = { preset2005: PRESET_2005, presetPurple: PURPLE, presetChristmas: CHRISTMAS, presetSprayPaint: SPRAY_PAINT };
for (const [id, cfg] of Object.entries(PRESETS)) {
	document.getElementById(id).addEventListener("click", () => openItem({ key: id, cfg }));
}

// ---------- gallery ----------

const PRESET_NAMES = { preset2005: "2005 release colours", presetPurple: "Purple", presetChristmas: "Christmas", presetSprayPaint: "Spray paint" };
const GALLERY_KEY = "nebula-gallery";
const thumbs = {};  // gallery key -> data URL, made after the item's first render
let thumbFor = null;

function captureThumb() {
	const scale = 256 / Math.max(W, H), t = document.createElement("canvas");
	t.width = Math.round(W * scale); t.height = Math.round(H * scale);
	t.getContext("2d").drawImage(canvas, 0, 0, t.width, t.height);
	return t.toDataURL("image/jpeg", 0.8);
}

function loadSaved() {
	try { return JSON.parse(localStorage.getItem(GALLERY_KEY) || "[]"); } catch { return []; }
}
function storeSaved(items) {
	try { localStorage.setItem(GALLERY_KEY, JSON.stringify(items)); return true; } catch { return false; }
}

function galleryItems() {
	const presets = Object.entries(PRESETS).map(([id, cfg]) => ({ key: id, name: PRESET_NAMES[id], cfg }));
	const saved = loadSaved().map((it, i) => ({ key: `saved-${i}`, saved: i, name: it.name, cfg: it.cfg, thumb: it.thumb }));
	return [...presets, ...saved];
}

function renderGallery() {
	const cards = document.getElementById("cards");
	cards.replaceChildren();
	for (const it of galleryItems()) {
		const fig = document.createElement("figure");
		fig.className = "card";
		const src = it.thumb || thumbs[it.key];
		fig.innerHTML = `<div class="thumb">${src ? '<img alt="">' : "Open it once to make a preview"}</div>
			<figcaption><b></b><br><span class="sub"></span></figcaption>
			<div class="global"><button type="button">Open in editor</button></div>`;
		if (src) fig.querySelector("img").src = src;
		const set = it.cfg.dataset || "quick";
		fig.querySelector("b").textContent = it.name;
		fig.querySelector(".sub").textContent = `${TARGETS[set.replace(/-zoom$/, "")]?.label ?? set}${set.endsWith("-zoom") ? ", zoom" : ""} · ${it.saved === undefined ? "preset" : "saved"}`;
		fig.querySelector("button").addEventListener("click", () => openItem(it));
		if (it.saved !== undefined) {
			const del = document.createElement("button");
			del.type = "button";
			del.textContent = "Delete";
			del.addEventListener("click", () => {
				const items = loadSaved();
				items.splice(it.saved, 1);
				storeSaved(items);
				renderGallery();
			});
			fig.querySelector(".global").append(del);
		}
		cards.append(fig);
	}
}

function openItem(it) {
	showTab("editor");
	loadDataset(it.cfg.dataset || "quick", true).then(() => {
		applyConfig(it.cfg);
		thumbFor = it.key;
		schedule();
	});
}

function showTab(name) {
	for (const t of ["editor", "gallery"]) {
		document.getElementById(t).hidden = t !== name;
		document.getElementById(`tab-${t}`).setAttribute("aria-selected", String(t === name));
	}
	if (name === "gallery") renderGallery();
}
document.getElementById("tab-editor").addEventListener("click", () => showTab("editor"));
document.getElementById("tab-gallery").addEventListener("click", () => showTab("gallery"));

document.getElementById("saveGallery").addEventListener("click", () => {
	if (!layers.length) return;
	const nameInput = document.getElementById("saveName");
	const name = nameInput.value.trim() || `Untitled ${new Date().toLocaleString()}`;
	const items = loadSaved();
	items.push({ name, cfg: getConfig(), thumb: captureThumb() });
	if (storeSaved(items)) {
		configMsg.textContent = `Saved "${name}" to the gallery.`;
		nameInput.value = "";
	} else {
		configMsg.textContent = "This browser would not save it. Copy the JSON instead.";
	}
});

document.getElementById("copyConfig").addEventListener("click", () => {
	const text = JSON.stringify(getConfig(), null, 2);
	configText.value = text;
	const fallback = () => {
		configText.select();
		configMsg.textContent = "Your browser blocked copying. The JSON below is selected: copy it by hand.";
	};
	try {
		navigator.clipboard.writeText(text).then(() => { configMsg.textContent = "Copied to clipboard."; }, fallback);
	} catch { fallback(); }
});

document.getElementById("importConfig").addEventListener("click", () => {
	if (!layers.length) { configMsg.textContent = "The filters are still loading. Try again in a moment."; return; }
	let cfg;
	try { cfg = JSON.parse(configText.value); } catch (e) {
		configMsg.textContent = `Could not read that JSON: ${e.message}`;
		return;
	}
	const known = cfg.dataset && TARGETS[cfg.dataset.replace(/-zoom$/, "")];
	const ready = known && cfg.dataset !== dataset ? loadDataset(cfg.dataset) : Promise.resolve();
	ready.then(() => { applyConfig(cfg); configMsg.textContent = "Imported."; });
});

// ---------- loading ----------

function loadGray(url) {
	return new Promise((resolve, reject) => {
		const img = new Image();
		img.onload = () => {
			const c = document.createElement("canvas");
			c.width = img.naturalWidth; c.height = img.naturalHeight;
			const cx = c.getContext("2d");
			cx.drawImage(img, 0, 0);
			const d = cx.getImageData(0, 0, c.width, c.height).data;
			const g = new Float32Array(c.width * c.height);
			for (let i = 0; i < g.length; i++) g[i] = d[4 * i] / 255;
			resolve({ w: c.width, h: c.height, g });
		};
		img.onerror = () => reject(new Error(`Could not load ${url}`));
		img.src = url;
	});
}

const targetSelect = document.getElementById("target");
const cropSelect = document.getElementById("crop");
for (const [id, t] of Object.entries(TARGETS)) targetSelect.add(new Option(t.label, id));

let loadToken = 0;
// Loads data/<set>/ and rebuilds the layers. A crop change on the same target keeps the settings.
function loadDataset(set, fresh = false) {
	const target = set.replace(/-zoom$/, "");
	const keep = !fresh && target === dataset.replace(/-zoom$/, "") && layers.length ? getConfig() : null;
	const token = ++loadToken;
	targetSelect.value = target;
	cropSelect.value = set.endsWith("-zoom") ? "-zoom" : "";
	statusEl.textContent = "Loading filters…";
	const ids = TARGETS[target].filters, colors = defaultColors(target);
	return Promise.all(ids.map(id => loadGray(`data/${set}/${id}.png`))).then(imgs => {
		if (token !== loadToken) return;
		dataset = set;
		solo = null;
		layers.length = 0;
		document.getElementById("layers").replaceChildren();
		W = imgs[0].w; H = imgs[0].h;
		canvas.width = W; canvas.height = H;
		ids.forEach((id, i) => {
			const p = Object.fromEntries(PARAMS.map(P => [P.key, P.value]));
			const L = { id, name: id.toUpperCase(), line: FILTERS[id].line, about: FILTERS[id].about, start: "#000000", color: colors[id], src: imgs[i].g, p, mode: "none", visible: true, dirty: true, inputs: {}, out: null };
			layers.push(L);
			buildControls(L);
		});
		if (keep) applyConfig(keep);
		schedule();
	}).catch(e => { if (token === loadToken) statusEl.textContent = e.message; });
}

const selectedSet = () => targetSelect.value + cropSelect.value;
targetSelect.addEventListener("change", () => loadDataset(selectedSet()));
cropSelect.addEventListener("change", () => loadDataset(selectedSet()));
loadDataset("quick");
