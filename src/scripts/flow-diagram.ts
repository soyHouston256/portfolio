/**
 * <flow-diagram>: client side of FlowDiagram.astro.
 * Builds the SVG from the embedded JSON spec, animates "packets" along edges and
 * drives the step-by-step playback (play/pause, prev/next, dots, scenarios).
 * Respects prefers-reduced-motion (no travel animation, no autoplay).
 */
import type { FlowEdge, FlowNode, FlowPacket, FlowScenario, FlowSpec, FlowStep, NodeState } from "@/components/blog/flow/types";

const SVG_NS = "http://www.w3.org/2000/svg";
const NARROW = 620; // px of container width below which the grid is transposed

interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}

interface Layout {
	narrow: boolean;
	width: number;
	height: number;
	nodeW: number;
	nodeH: number;
	boxes: Map<string, Box>;
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function el<K extends keyof SVGElementTagNameMap>(
	tag: K,
	attrs: Record<string, string | number> = {},
	parent?: Element,
): SVGElementTagNameMap[K] {
	const node = document.createElementNS(SVG_NS, tag);
	for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
	parent?.appendChild(node);
	return node;
}

function computeLayout(spec: FlowSpec, containerWidth: number): Layout {
	const narrow = containerWidth < NARROW;
	const maxC = Math.max(...spec.nodes.map((n) => n.c));
	const maxR = Math.max(...spec.nodes.map((n) => n.r));
	const pad = 16;
	const boxes = new Map<string, Box>();
	if (!narrow) {
		const colW = 178;
		const rowH = 118;
		const nodeW = 150;
		const nodeH = 58;
		for (const n of spec.nodes) {
			boxes.set(n.id, { x: pad + n.c * colW + colW / 2, y: pad + n.r * rowH + rowH / 2, w: nodeW, h: nodeH });
		}
		return { narrow, width: (maxC + 1) * colW + pad * 2, height: (maxR + 1) * rowH + pad * 2, nodeW, nodeH, boxes };
	}
	const colW = 156;
	const rowH = 98;
	const nodeW = 138;
	const nodeH = 56;
	for (const n of spec.nodes) {
		boxes.set(n.id, { x: pad + n.r * colW + colW / 2, y: pad + n.c * rowH + rowH / 2, w: nodeW, h: nodeH });
	}
	return { narrow, width: (maxR + 1) * colW + pad * 2, height: (maxC + 1) * rowH + pad * 2, nodeW, nodeH, boxes };
}

/** Point where the segment from the box center towards (tx,ty) leaves the box (+margin). */
function exitPoint(b: Box, tx: number, ty: number, margin = 5): [number, number] {
	const dx = tx - b.x;
	const dy = ty - b.y;
	if (dx === 0 && dy === 0) return [b.x, b.y];
	const hw = b.w / 2 + margin;
	const hh = b.h / 2 + margin;
	const s = Math.min(dx !== 0 ? hw / Math.abs(dx) : Infinity, dy !== 0 ? hh / Math.abs(dy) : Infinity);
	return [b.x + dx * s, b.y + dy * s];
}

function edgeGeometry(e: FlowEdge, layout: Layout): { d: string; mid: [number, number] } {
	const a = layout.boxes.get(e.from)!;
	const b = layout.boxes.get(e.to)!;
	const curve = e.curve ?? 0;
	if (!curve) {
		const [x1, y1] = exitPoint(a, b.x, b.y);
		const [x2, y2] = exitPoint(b, a.x, a.y, 9);
		return { d: `M${x1},${y1} L${x2},${y2}`, mid: [(x1 + x2) / 2, (y1 + y2) / 2] };
	}
	const mx = (a.x + b.x) / 2;
	const my = (a.y + b.y) / 2;
	const len = Math.hypot(b.x - a.x, b.y - a.y);
	// In the transposed layout the bend flips side so it stays visually consistent.
	const k = curve * len * (layout.narrow ? -1 : 1);
	const cx = mx + (-(b.y - a.y) / len) * k;
	const cy = my + ((b.x - a.x) / len) * k;
	const [x1, y1] = exitPoint(a, cx, cy);
	const [x2, y2] = exitPoint(b, cx, cy, 9);
	const midX = 0.25 * x1 + 0.5 * cx + 0.25 * x2;
	const midY = 0.25 * y1 + 0.5 * cy + 0.25 * y2;
	return { d: `M${x1},${y1} Q${cx},${cy} ${x2},${y2}`, mid: [midX, midY] };
}

function wrapLabel(text: string, max: number): string[] {
	if (text.length <= max) return [text];
	const words = text.split(" ");
	const lines: string[] = [""];
	for (const w of words) {
		const cur = lines[lines.length - 1];
		if ((cur + " " + w).trim().length > max && cur) lines.push(w);
		else lines[lines.length - 1] = (cur + " " + w).trim();
	}
	return lines.slice(0, 2);
}

class FlowDiagramElement extends HTMLElement {
	private spec!: FlowSpec;
	private scenario!: FlowScenario;
	private index = 0;
	private playing = false;
	private runToken = 0;
	private edgePaths = new Map<string, SVGPathElement>();
	private nodeEls = new Map<string, SVGGElement>();
	private badgeEls = new Map<string, SVGTextElement>();
	private packetLayer: SVGGElement | null = null;
	private selected: string | null = null;
	private autoplayed = false;
	private resizeObserver?: ResizeObserver;
	private visibilityObserver?: IntersectionObserver;

	connectedCallback() {
		if (this.spec) return;
		const json = this.querySelector<HTMLScriptElement>("script[data-spec]")?.textContent;
		if (!json) return;
		this.spec = JSON.parse(json) as FlowSpec;
		this.scenario = this.spec.scenarios[0];
		this.classList.add("is-ready");
		this.$("[data-controls]")!.hidden = false;
		this.$("[data-detail]")!.hidden = false;
		this.bindControls();
		this.render();
		this.goTo(0, { animate: false });

		let lastNarrow: boolean | null = null;
		this.resizeObserver = new ResizeObserver(() => {
			const narrow = this.stageWidth() < NARROW;
			if (narrow !== lastNarrow) {
				lastNarrow = narrow;
				this.render();
				this.applyStep(false);
			}
		});
		this.resizeObserver.observe(this.$("[data-stage]")!);

		this.visibilityObserver = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
						if (!this.autoplayed && !reducedMotion()) {
							this.autoplayed = true;
							this.play();
						}
					} else if (!entry.isIntersecting && this.playing) {
						this.pause();
					}
				}
			},
			{ threshold: [0, 0.55] },
		);
		this.visibilityObserver.observe(this);
	}

	disconnectedCallback() {
		this.resizeObserver?.disconnect();
		this.visibilityObserver?.disconnect();
		this.runToken++;
	}

	private $<T extends Element = HTMLElement>(sel: string) {
		return this.querySelector<T>(sel);
	}

	private stageWidth() {
		return this.$("[data-stage]")!.clientWidth || this.clientWidth;
	}

	/* ---------------- controls ---------------- */

	private bindControls() {
		this.querySelectorAll<HTMLButtonElement>("[data-action]").forEach((btn) => {
			btn.addEventListener("click", () => {
				const action = btn.dataset.action;
				if (action === "play") this.playing ? this.pause() : this.play();
				if (action === "next") {
					this.pause();
					this.goTo(Math.min(this.index + 1, this.scenario.steps.length - 1));
				}
				if (action === "prev") {
					this.pause();
					this.goTo(Math.max(this.index - 1, 0));
				}
				if (action === "restart") {
					this.pause();
					this.goTo(0);
				}
			});
		});
		this.querySelectorAll<HTMLButtonElement>(".fd-tab").forEach((tab) => {
			tab.addEventListener("click", () => this.selectScenario(tab.dataset.scenario!));
			tab.addEventListener("keydown", (ev) => {
				if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
				const tabs = [...this.querySelectorAll<HTMLButtonElement>(".fd-tab")];
				const i = tabs.indexOf(tab);
				const next = tabs[(i + (ev.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
				next.focus();
				this.selectScenario(next.dataset.scenario!);
			});
		});
		this.renderDots();
	}

	private selectScenario(id: string) {
		const scn = this.spec.scenarios.find((s) => s.id === id);
		if (!scn || scn === this.scenario) return;
		this.pause();
		this.scenario = scn;
		this.querySelectorAll<HTMLButtonElement>(".fd-tab").forEach((t) => {
			const on = t.dataset.scenario === id;
			t.setAttribute("aria-selected", on ? "true" : "false");
			t.tabIndex = on ? 0 : -1;
		});
		this.renderDots();
		this.goTo(0);
		if (!reducedMotion()) this.play();
	}

	private renderDots() {
		const dots = this.$("[data-dots]")!;
		dots.innerHTML = "";
		this.scenario.steps.forEach((st, i) => {
			const b = document.createElement("button");
			b.type = "button";
			b.className = "fd-dot";
			b.setAttribute("aria-label", `Paso ${i + 1}: ${st.title}`);
			b.addEventListener("click", () => {
				this.pause();
				this.goTo(i);
			});
			dots.appendChild(b);
		});
	}

	private setPlayingUi() {
		const btn = this.$<HTMLButtonElement>('[data-action="play"]')!;
		btn.classList.toggle("is-playing", this.playing);
		btn.setAttribute("aria-label", this.playing ? "Pausar" : "Reproducir");
		btn.setAttribute("aria-pressed", this.playing ? "true" : "false");
		this.$("[data-play-label]")!.textContent = this.playing ? "pausa" : "play";
	}

	play() {
		if (this.playing) return;
		if (this.index >= this.scenario.steps.length - 1) this.index = -1;
		this.playing = true;
		this.setPlayingUi();
		void this.loop();
	}

	pause() {
		if (!this.playing) return;
		this.playing = false;
		this.runToken++;
		this.setPlayingUi();
	}

	private async loop() {
		const token = ++this.runToken;
		while (this.playing && token === this.runToken) {
			const next = this.index + 1;
			if (next >= this.scenario.steps.length) {
				this.playing = false;
				this.setPlayingUi();
				return;
			}
			await this.goTo(next, { token });
			if (token !== this.runToken) return;
			const step = this.scenario.steps[this.index];
			const dwell = Math.min(5200, 1600 + step.text.replace(/<[^>]+>/g, "").length * 18);
			await this.sleep(dwell, token);
		}
	}

	private sleep(ms: number, token: number) {
		return new Promise<void>((resolve) => {
			const t0 = performance.now();
			const tick = () => {
				if (token !== this.runToken || performance.now() - t0 >= ms) resolve();
				else requestAnimationFrame(tick);
			};
			requestAnimationFrame(tick);
		});
	}

	/* ---------------- rendering ---------------- */

	private render() {
		const stage = this.$("[data-stage]")!;
		const layout = computeLayout(this.spec, this.stageWidth());
		stage.innerHTML = "";
		this.edgePaths.clear();
		this.nodeEls.clear();
		this.badgeEls.clear();

		const svg = el("svg", {
			viewBox: `0 0 ${layout.width} ${layout.height}`,
			class: "fd-svg",
			role: "img",
			"aria-label": `Diagrama: ${this.spec.title}`,
		});
		svg.style.maxWidth = `${Math.round(layout.width * (layout.narrow ? 1.15 : 1.1))}px`;
		const defs = el("defs", {}, svg);
		const marker = el(
			"marker",
			{ id: `${this.spec.id}-arrow`, viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" },
			defs,
		);
		el("path", { d: "M0,0 L10,5 L0,10 z", class: "fd-arrowhead" }, marker);

		const edgeLayer = el("g", { class: "fd-edges" }, svg);
		const labelLayer = el("g", { class: "fd-edge-labels" }, svg);
		for (const e of this.spec.edges) {
			const { d, mid } = edgeGeometry(e, layout);
			const path = el(
				"path",
				{ d, class: `fd-edge${e.dashed ? " is-dashed" : ""}`, "marker-end": `url(#${this.spec.id}-arrow)` },
				edgeLayer,
			);
			this.edgePaths.set(`${e.from}>${e.to}`, path);
			if (e.label && !layout.narrow) {
				const a = layout.boxes.get(e.from)!;
				const b = layout.boxes.get(e.to)!;
				let x = mid[0];
				let y = mid[1] - 6;
				let anchor = "middle";
				if (!e.curve && Math.abs(a.y - b.y) < 2) {
					// Horizontal neighbours: the gap is narrow, so the label sits above the boxes.
					y = Math.min(a.y - a.h / 2, b.y - b.h / 2) - 7;
				} else if (!e.curve && Math.abs(a.x - b.x) < 2) {
					x = mid[0] + 8;
					y = mid[1] + 4;
					anchor = "start";
				}
				const t = el("text", { x, y, class: "fd-edge-label", "text-anchor": anchor }, labelLayer);
				t.textContent = e.label;
			}
		}

		const nodeLayer = el("g", { class: "fd-nodes" }, svg);
		for (const n of this.spec.nodes) this.renderNode(n, layout, nodeLayer);

		this.packetLayer = el("g", { class: "fd-packets", "aria-hidden": "true" }, svg);
		stage.appendChild(svg);
		if (this.selected) this.showDetail(this.selected, false);
	}

	private renderNode(n: FlowNode, layout: Layout, parent: SVGGElement) {
		const b = layout.boxes.get(n.id)!;
		const g = el(
			"g",
			{
				class: `fd-node kind-${n.kind ?? "service"}`,
				tabindex: 0,
				role: "button",
				"data-node": n.id,
				"aria-label": `${n.label}${n.sub ? ` (${n.sub})` : ""}: ver explicación`,
				transform: `translate(${b.x - b.w / 2},${b.y - b.h / 2})`,
			},
			parent,
		);
		el("rect", { class: "fd-halo", x: -5, y: -5, width: b.w + 10, height: b.h + 10, rx: 13 }, g);
		el("rect", { class: "fd-box", width: b.w, height: b.h, rx: n.kind === "actor" ? b.h / 2 : 9 }, g);
		if (n.kind === "store") el("line", { class: "fd-store-line", x1: 8, x2: b.w - 8, y1: 9, y2: 9 }, g);
		if (n.kind === "gate") el("path", { class: "fd-gate-mark", d: `M${b.w - 16},6 l7,7 l-7,7 l-7,-7z` }, g);
		const maxChars = layout.narrow ? 16 : 18;
		const lines = wrapLabel(n.label, maxChars);
		const hasSub = Boolean(n.sub);
		const lineH = 15;
		const blockH = lines.length * lineH + (hasSub ? 13 : 0);
		let y = b.h / 2 - blockH / 2 + 11;
		for (const line of lines) {
			const t = el("text", { x: b.w / 2, y, class: "fd-label", "text-anchor": "middle" }, g);
			t.textContent = line;
			y += lineH;
		}
		if (n.sub) {
			const maxSub = Math.floor((b.w - 10) / 6.3);
			const s = el("text", { x: b.w / 2, y: y - 1, class: "fd-node-sub", "text-anchor": "middle" }, g);
			s.textContent = n.sub.length > maxSub ? n.sub.slice(0, maxSub - 1) + "…" : n.sub;
		}
		const badge = el("text", { x: b.w / 2, y: b.h + 15, class: "fd-badge", "text-anchor": "middle" }, g);
		this.badgeEls.set(n.id, badge);

		const open = () => this.showDetail(n.id, true);
		g.addEventListener("click", open);
		g.addEventListener("keydown", (ev) => {
			if (ev.key === "Enter" || ev.key === " ") {
				ev.preventDefault();
				open();
			}
		});
		this.nodeEls.set(n.id, g);
	}

	private showDetail(id: string, announce: boolean) {
		const n = this.spec.nodes.find((x) => x.id === id);
		if (!n) return;
		this.selected = id;
		this.nodeEls.forEach((g, key) => g.classList.toggle("is-selected", key === id));
		const box = this.$("[data-detail]")!;
		box.innerHTML = "";
		const head = document.createElement("p");
		head.className = "fd-detail-title";
		head.innerHTML = `<span aria-hidden="true">❯</span> `;
		const strong = document.createElement("strong");
		strong.textContent = n.label;
		head.appendChild(strong);
		if (n.sub) {
			const sub = document.createElement("span");
			sub.className = "fd-detail-sub";
			sub.textContent = ` · ${n.sub}`;
			head.appendChild(sub);
		}
		const body = document.createElement("p");
		body.className = "fd-detail-body";
		body.innerHTML = n.detail; // trusted, authored in the repo
		box.append(head, body);
		if (announce) box.classList.add("is-flash");
		window.setTimeout(() => box.classList.remove("is-flash"), 600);
	}

	/* ---------------- steps ---------------- */

	async goTo(i: number, opts: { animate?: boolean; token?: number } = {}) {
		this.index = i;
		const animate = opts.animate ?? true;
		this.applyStep(animate);
		const step = this.scenario.steps[i];
		if (animate && step.packets?.length) {
			const token = opts.token ?? ++this.runToken;
			await this.runPackets(step, token);
		}
	}

	/** Paint the cumulative state (focus, node states, badges, meter, caption) for this.index. */
	private applyStep(_animate: boolean) {
		const steps = this.scenario.steps;
		const step = steps[this.index];
		const states: Record<string, NodeState> = {};
		const badges: Record<string, string> = {};
		let meter: FlowStep["meter"];
		for (let k = 0; k <= this.index; k++) {
			Object.assign(states, steps[k].states ?? {});
			Object.assign(badges, steps[k].badges ?? {});
			if (steps[k].meter) meter = steps[k].meter;
		}
		const focus = new Set(step.focus ?? []);
		this.nodeEls.forEach((g, id) => {
			g.classList.toggle("is-focus", focus.has(id));
			g.classList.toggle("is-dim", focus.size > 0 && !focus.has(id) && !states[id]);
			for (const s of ["ok", "err", "warn", "off"]) g.classList.toggle(`is-${s}`, states[id] === s);
		});
		this.badgeEls.forEach((t, id) => {
			t.textContent = badges[id] ?? "";
		});
		this.edgePaths.forEach((p) => p.classList.remove("is-hot", "is-lit"));
		for (const pk of step.packets ?? []) this.findEdge(pk)?.path.classList.add("is-lit");

		const meterBox = this.$("[data-meter]")!;
		if (meter) {
			meterBox.hidden = false;
			this.$("[data-meter-label]")!.textContent = meter.label;
			this.$("[data-meter-value]")!.textContent = `${meter.value} %`;
			const fill = this.$("[data-meter-fill]")!;
			fill.style.width = `${Math.max(0, Math.min(100, meter.value))}%`;
			fill.dataset.tone = meter.tone ?? "accent";
		} else {
			meterBox.hidden = true;
		}

		this.$("[data-step-title]")!.innerHTML =
			`<span class="fd-step-n">${String(this.index + 1).padStart(2, "0")}</span> ${step.title}`;
		this.$("[data-step-text]")!.innerHTML = step.text;
		this.$("[data-count]")!.textContent = `${this.index + 1}/${steps.length}`;
		this.querySelectorAll(".fd-dot").forEach((d, k) => {
			d.classList.toggle("is-current", k === this.index);
			d.classList.toggle("is-done", k < this.index);
			if (k === this.index) d.setAttribute("aria-current", "step");
			else d.removeAttribute("aria-current");
		});
		this.$<HTMLButtonElement>('[data-action="prev"]')!.disabled = this.index === 0;
		this.$<HTMLButtonElement>('[data-action="next"]')!.disabled = this.index === steps.length - 1;
	}

	private findEdge(pk: FlowPacket): { path: SVGPathElement; reverse: boolean } | null {
		const fwd = this.edgePaths.get(`${pk.from}>${pk.to}`);
		if (fwd) return { path: fwd, reverse: false };
		const rev = this.edgePaths.get(`${pk.to}>${pk.from}`);
		if (rev) return { path: rev, reverse: true };
		return null;
	}

	private async runPackets(step: FlowStep, token: number) {
		const packets = step.packets ?? [];
		if (step.parallel) {
			await Promise.all(packets.map((p) => this.movePacket(p, token)));
		} else {
			for (const p of packets) {
				if (token !== this.runToken) return;
				await this.movePacket(p, token);
			}
		}
	}

	private movePacket(pk: FlowPacket, token: number): Promise<void> {
		const found = this.findEdge(pk);
		if (!found || !this.packetLayer) return Promise.resolve();
		const { path, reverse } = found;
		const g = el("g", { class: `fd-packet tone-${pk.tone ?? "accent"}` }, this.packetLayer);
		el("circle", { r: 7, class: "fd-packet-glow" }, g);
		el("circle", { r: 4.5, class: "fd-packet-core" }, g);
		let text: SVGTextElement | null = null;
		if (pk.label) {
			text = el("text", { x: 0, y: -12, class: "fd-packet-label", "text-anchor": "middle" }, g);
			text.textContent = pk.label;
		}
		path.classList.add("is-hot");
		const total = path.getTotalLength();
		const place = (t: number) => {
			const p = path.getPointAtLength(reverse ? total * (1 - t) : total * t);
			g.setAttribute("transform", `translate(${p.x},${p.y})`);
		};

		if (reducedMotion()) {
			place(1);
			return new Promise((resolve) => {
				window.setTimeout(() => {
					g.remove();
					resolve();
				}, 650);
			});
		}

		const duration = Math.max(700, Math.min(1500, total * 4.2));
		return new Promise((resolve) => {
			const t0 = performance.now();
			const frame = (now: number) => {
				if (token !== this.runToken) {
					g.remove();
					path.classList.remove("is-hot");
					resolve();
					return;
				}
				const t = Math.min(1, (now - t0) / duration);
				const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
				place(eased);
				if (t < 1) requestAnimationFrame(frame);
				else {
					g.classList.add("is-arrived");
					window.setTimeout(() => {
						g.remove();
						path.classList.remove("is-hot");
						resolve();
					}, 160);
				}
			};
			requestAnimationFrame(frame);
		});
	}
}

export function defineFlowDiagram() {
	if (!customElements.get("flow-diagram")) customElements.define("flow-diagram", FlowDiagramElement);
}
