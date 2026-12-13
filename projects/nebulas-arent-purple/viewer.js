// Nebula layer viewer. Renders into #nebula-viewer.
// Used by index.html (standalone page) and viewer.html (viewer only).
document.getElementById("nebula-viewer").innerHTML = `
<div class="wrap">
	<div class="view">
		<canvas id="out" width="1257" height="1462"></canvas>
		<div class="status"><button id="fullscreen" type="button">Fullscreen</button> <span id="status">Loading filters…</span></div>
	</div>
	<div class="controls">
		<fieldset>
			<legend>Composite</legend>
			<div class="global">
				<label>Blend
					<select id="blend">
						<option value="add">Add</option>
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
`;

const DATA = "data/quick/";
const FILTERS = [
	{ id: "f502n", name: "F502N", line: "[O III] 500.7 nm", color: "#ff3a2a" },
	{ id: "f547m", name: "F547M", line: "continuum ~547 nm", color: "#808080" },
	{ id: "f631n", name: "F631N", line: "[O I] 630.0 nm", color: "#2f6bff" },
	{ id: "f673n", name: "F673N", line: "[S II] 671.6 + 673.1 nm", color: "#2fe05a" },
];

// Params marked proc rerun the layer pipeline. The rest only recomposite.
const PARAMS = [
	{ key: "intensity", label: "Intensity", min: 0, max: 3, step: 0.05, value: 1 },
	{ key: "gamma", label: "Gamma", min: 0.2, max: 3, step: 0.05, value: 1, proc: true },
	{ key: "black", label: "Black point", min: 0, max: 1, step: 0.01, value: 0.05, proc: true },
	{ key: "white", label: "White point", min: 0, max: 1, step: 0.01, value: 1, proc: true },
	{ key: "dx", label: "Offset x", min: -100, max: 100, step: 1, value: 0 },
	{ key: "dy", label: "Offset y", min: -100, max: 100, step: 1, value: 0 },
	{ key: "blur", label: "Blur σ", min: 0, max: 20, step: 0.5, value: 0, proc: true },
	{ key: "gain", label: "Effect gain", min: 0.5, max: 20, step: 0.5, value: 4, proc: true, modes: ["edges", "dog"] },
	{ key: "s1", label: "DoG σ small", min: 0.5, max: 10, step: 0.5, value: 1, proc: true, modes: ["dog"] },
	{ key: "s2", label: "DoG σ large", min: 1, max: 40, step: 0.5, value: 4, proc: true, modes: ["dog"] },
];

const canvas = document.getElementById("out");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");
let W = 0, H = 0;
const layers = [];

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
		if (!L.visible) continue;
		const c = hexToRgb(L.color).map(k => k * L.p.intensity);
		const dx = L.p.dx | 0, dy = L.p.dy | 0;
		for (let y = 0; y < H; y++) {
			const sy = y - dy;
			if (sy < 0 || sy >= H) continue;
			for (let x = 0; x < W; x++) {
				const sx = x - dx;
				if (sx < 0 || sx >= W) continue;
				const v = L.out[sy * W + sx], i = y * W + x;
				for (let k = 0; k < 3; k++) {
					const add = v * c[k];
					if (blend === "add") acc[k][i] += add;
					else if (blend === "max") acc[k][i] = Math.max(acc[k][i], add);
					else acc[k][i] = 1 - (1 - Math.min(acc[k][i], 1)) * (1 - Math.min(add, 1));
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
	swatch.style.background = L.color;

	const head = document.createElement("div");
	head.className = "head";
	head.innerHTML = `
		<label><input type="checkbox" id="${L.id}-on" checked> Show</label>
		<label>Colour <input type="color" id="${L.id}-color" value="${L.color}"></label>
		<label>Effect
			<select id="${L.id}-mode">
				<option value="none">None</option>
				<option value="edges">Edges (Sobel)</option>
				<option value="dog">Difference of Gaussians</option>
			</select>
		</label>`;
	fs.append(head);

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
	L.colorInput = head.querySelector(`#${L.id}-color`);
	L.colorInput.addEventListener("input", e => { L.color = e.target.value; swatch.style.background = L.color; schedule(); });
	head.querySelector(`#${L.id}-mode`).addEventListener("change", e => {
		L.mode = e.target.value; L.dirty = true; showRows(); schedule();
	});
	document.getElementById("layers").append(fs);
}

function setColors(colors) {
	layers.forEach((L, i) => { L.colorInput.value = colors[i]; L.colorInput.dispatchEvent(new Event("input")); });
	schedule();
}

document.getElementById("blend").addEventListener("change", schedule);
document.getElementById("fullscreen").addEventListener("click", () => {
	canvas.requestFullscreen?.().catch(e => { statusEl.textContent = `Fullscreen was refused: ${e.message}`; });
});
document.getElementById("preset2005").addEventListener("click", () => setColors(FILTERS.map(f => f.color)));

// ---------- share configuration ----------

const configText = document.getElementById("configText");
const configMsg = document.getElementById("configMsg");

function getConfig() {
	return {
		version: 1,
		dataset: "quick",
		blend: document.getElementById("blend").value,
		layers: Object.fromEntries(layers.map(L => [L.id, { visible: L.visible, color: L.color, mode: L.mode, ...L.p }])),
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
		setControl(document.getElementById(`${L.id}-color`), c.color, "input");
		setControl(document.getElementById(`${L.id}-mode`), c.mode, "change");
		for (const P of PARAMS) setControl(L.inputs[P.key], c[P.key], "input");
	}
}

// Christmas: red DoG of the continuum, green Sobel edges of [O I], over the other two lines.
const CHRISTMAS = {
	blend: "add",
	layers: {
		f502n: { visible: true, color: "#29ffd4", mode: "none", intensity: 0.45, black: 0.05, white: 1, gamma: 1, blur: 0, dx: 0, dy: 0, gain: 4, s1: 1, s2: 4 },
		f547m: { visible: true, color: "#ff2020", mode: "dog", intensity: 0.9, black: 0.05, white: 1, gamma: 1, blur: 0, dx: 0, dy: 0, gain: 8, s1: 2, s2: 13 },
		f631n: { visible: true, color: "#20d040", mode: "edges", intensity: 1, black: 0.22, white: 0.66, gamma: 1, blur: 2.5, dx: 0, dy: 0, gain: 4, s1: 1, s2: 4 },
		f673n: { visible: true, color: "#2fe05a", mode: "none", intensity: 1, black: 0.05, white: 1, gamma: 1, blur: 0, dx: 0, dy: 0, gain: 4, s1: 1, s2: 4 },
	},
};
document.getElementById("presetChristmas").addEventListener("click", () => applyConfig(CHRISTMAS));

// Purple: three flat purple-to-green layers, plus a faint DoG of [S II].
const PURPLE = {
	blend: "add",
	layers: {
		f502n: { visible: true, color: "#359251", mode: "none", intensity: 1, gamma: 1, black: 0.05, white: 1, dx: 0, dy: -1, blur: 0, gain: 4, s1: 1, s2: 4 },
		f547m: { visible: true, color: "#400080", mode: "none", intensity: 1, gamma: 1, black: 0.05, white: 1, dx: 0, dy: 0, blur: 0, gain: 4, s1: 1, s2: 4 },
		f631n: { visible: true, color: "#c03cff", mode: "none", intensity: 1, gamma: 1, black: 0.05, white: 1, dx: 0, dy: 0, blur: 0, gain: 4, s1: 1, s2: 4 },
		f673n: { visible: true, color: "#4542ff", mode: "dog", intensity: 0.5, gamma: 1.1, black: 0.05, white: 1, dx: 0, dy: 0, blur: 0, gain: 20, s1: 1, s2: 4 },
	},
};
document.getElementById("presetPurple").addEventListener("click", () => applyConfig(PURPLE));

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
	try {
		applyConfig(JSON.parse(configText.value));
		configMsg.textContent = "Imported.";
	} catch (e) {
		configMsg.textContent = `Could not read that JSON: ${e.message}`;
	}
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

Promise.all(FILTERS.map(f => loadGray(DATA + f.id + ".png"))).then(imgs => {
	W = imgs[0].w; H = imgs[0].h;
	canvas.width = W; canvas.height = H;
	FILTERS.forEach((f, i) => {
		const p = Object.fromEntries(PARAMS.map(P => [P.key, P.value]));
		const L = { ...f, src: imgs[i].g, p, mode: "none", visible: true, dirty: true, inputs: {}, out: null };
		layers.push(L);
		buildControls(L);
	});
	schedule();
}).catch(e => { statusEl.textContent = e.message; });
