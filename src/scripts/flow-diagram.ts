/**
 * <flow-diagram>: client side of FlowDiagram.astro.
 * Builds the SVG from the embedded JSON spec (orthogonal routing in flow-router.ts),
 * animates "packets" along the routed edges and drives the step-by-step playback
 * (play/pause, prev/next, dots, scenarios). Respects prefers-reduced-motion.
 */
import type { FlowEdge, FlowNode, FlowPacket, FlowScenario, FlowSpec, FlowStep, NodeState } from "@/components/blog/flow/types";
import { routeAll, roundedPath, routeSegments, segHitsBox, type Box, type Pt, type Route } from "./flow-router";

const SVG_NS = "http://www.w3.org/2000/svg";
const NARROW = 620; // px of container width below which the 2-column layout is used

interface Layout {
	narrow: boolean;
	nodeW: number;
	nodeH: number;
	colW: number;
	rowH: number;
	boxes: Map<string, Box>;
	grid: (c: number, r: number) => Pt;
}

interface RenderedEdge {
	edge: FlowEdge;
	path: SVGPathElement;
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

function visibleNodes(spec: FlowSpec, narrow: boolean) {
	return spec.nodes.filter((n) => !(narrow && n.hideMobile));
}

function computeLayout(spec: FlowSpec, containerWidth: number): Layout {
	const narrow = containerWidth < NARROW;
	const colW = narrow ? 196 : 236;
	const rowH = narrow ? 124 : 148;
	const nodeW = narrow ? 134 : 146;
	const nodeH = narrow ? 64 : 66;
	const grid = (c: number, r: number): Pt => ({ x: c * colW + colW / 2, y: r * rowH + rowH / 2 });
	const boxes = new Map<string, Box>();
	for (const n of visibleNodes(spec, narrow)) {
		const [c, r] = narrow ? (n.m ?? [n.r, n.c]) : [n.c, n.r];
		const p = grid(c, r);
		boxes.set(n.id, { x: p.x, y: p.y, w: nodeW, h: nodeH });
	}
	return { narrow, nodeW, nodeH, colW, rowH, boxes, grid };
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

interface Rect {
	x: number;
	y: number;
	w: number;
	h: number;
}
const rectsOverlap = (a: Rect, b: Rect, pad = 0) =>
	a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;

class FlowDiagramElement extends HTMLElement {
	private spec!: FlowSpec;
	private scenario!: FlowScenario;
	private index = 0;
	private playing = false;
	private runToken = 0;
	private edges: RenderedEdge[] = [];
	private labels = new Map<string, { g: SVGGElement; text: SVGTextElement; pill: SVGRectElement; rect: Rect; base: string }>();
	private nodeRects: Rect[] = [];
	private pillRects: Rect[] = [];
	private nodeEls = new Map<string, SVGGElement>();
	private nodeText = new Map<string, (badge: string) => void>();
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
		this.edges = [];
		this.nodeEls.clear();
		this.nodeText.clear();

		const svg = el("svg", { class: "fd-svg", role: "img", "aria-label": `Diagrama: ${this.spec.title}` });
		stage.appendChild(svg); // in the DOM early so text can be measured
		const defs = el("defs", {}, svg);
		for (const state of ["idle", "active", "err"]) {
			const marker = el(
				"marker",
				{
					id: `${this.spec.id}-arrow-${state}`,
					viewBox: "0 0 10 10",
					refX: 10,
					refY: 5,
					markerWidth: 9,
					markerHeight: 9,
					markerUnits: "userSpaceOnUse",
					orient: "auto",
				},
				defs,
			);
			el("path", { d: "M0,0.6 L10,5 L0,9.4 z", class: `fd-arrowhead is-${state}` }, marker);
		}

		const edgeLayer = el("g", { class: "fd-edges" }, svg);
		const labelLayer = el("g", { class: "fd-edge-labels" }, svg);
		const nodeLayer = el("g", { class: "fd-nodes" }, svg);
		this.packetLayer = el("g", { class: "fd-packets", "aria-hidden": "true" }, svg);

		const edges = this.spec.edges.filter((e) => layout.boxes.has(e.from) && layout.boxes.has(e.to));
		const routes = routeAll(edges, layout.boxes, layout.narrow, layout.grid);
		for (const r of routes) {
			const kind = r.edge.kind ?? "flow";
			const path = el(
				"path",
				{ d: roundedPath(r.pts), class: `fd-edge kind-${kind}`, "data-edge": `${r.edge.from}>${r.edge.to}` },
				edgeLayer,
			);
			this.edges.push({ edge: r.edge, path });
			this.setEdgeState(path, kind, "idle");
		}

		for (const n of visibleNodes(this.spec, layout.narrow)) this.renderNode(n, layout, nodeLayer);
		const hidden = this.renderLabels(routes, layout, labelLayer);
		svg.dataset.hiddenLabels = String(hidden);

		// viewBox = content bounds + margin
		const bb = svg.getBBox();
		const m = 10;
		const vb = { x: Math.floor(bb.x - m), y: Math.floor(bb.y - m), w: Math.ceil(bb.width + m * 2), h: Math.ceil(bb.height + m * 2) };
		svg.setAttribute("viewBox", `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
		svg.style.maxWidth = `${Math.round(vb.w * (layout.narrow ? 1.1 : 1))}px`;
		if (this.selected) this.showDetail(this.selected, false);
	}

	private setEdgeState(path: SVGPathElement, kind: string, state: "idle" | "active" | "err") {
		const marker = kind === "rollback" && state === "idle" ? "err" : state;
		path.setAttribute("marker-end", `url(#${this.spec.id}-arrow-${marker})`);
		path.classList.toggle("is-lit", state !== "idle");
		path.classList.toggle("is-err", state === "err");
	}

	/** Pill labels on the longest free stretch of each route; returns how many could not be placed. */
	private renderLabels(routes: Route[], layout: Layout, layer: SVGGElement): number {
		const placed: Rect[] = [];
		const boxes = [...layout.boxes.values()];
		this.nodeRects = boxes.map((b) => ({ x: b.x - b.w / 2, y: b.y - b.h / 2, w: b.w, h: b.h }));
		this.labels.clear();
		let hidden = 0;
		const ordered = [...routes].sort((p, q) => Number(Boolean(q.edge.priority)) - Number(Boolean(p.edge.priority)));
		const free = (rect: Rect, self: Route, cx: number, cy: number, w: number, h: number) => {
			if (this.nodeRects.some((b) => rectsOverlap(rect, b, 5))) return false;
			if (placed.some((p) => rectsOverlap(rect, p, 4))) return false;
			return !routes.some((o) => o !== self && routeSegments(o.pts).some((os) => segHitsBox(os, { x: cx, y: cy, w: w + 4, h: h + 4 }, 0)));
		};
		for (const r of ordered) {
			const label = r.edge.label;
			if (!label) continue;
			const g = el("g", { class: `fd-edge-label kind-${r.edge.kind ?? "flow"}`, "data-edge": `${r.edge.from}>${r.edge.to}` }, layer);
			const text = el("text", { "text-anchor": "middle", "dominant-baseline": "central" }, g);
			// reserve room for every text this label can show during the steps
			const variants = new Set([label]);
			if (r.edge.id)
				for (const scn of this.spec.scenarios) for (const st of scn.steps) if (st.edgeLabels?.[r.edge.id]) variants.add(st.edgeLabels[r.edge.id]);
			let tw = 0;
			for (const v of variants) {
				text.textContent = v;
				tw = Math.max(tw, text.getComputedTextLength());
			}
			text.textContent = label;
			const w = tw + 12;
			const h = 17;
			const segments = routeSegments(r.pts)
				.map((s) => ({ ...s, len: Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y), horiz: Math.abs(s.a.y - s.b.y) < 0.5 }))
				.sort((p, q) => q.len - p.len);
			const ts = [0.5, 0.38, 0.62, 0.28, 0.72, 0.2, 0.8];
			let spot: Rect | null = null;
			// 1) on the line
			for (const s of segments) {
				const need = (s.horiz ? w : h) + 14;
				if (s.len < need) continue;
				for (const t of ts) {
					const along = s.len * t;
					const margin = (s.horiz ? w : h) / 2 + 7;
					if (along < margin || s.len - along < margin) continue;
					const cx = s.a.x + ((s.b.x - s.a.x) * along) / s.len;
					const cy = s.a.y + ((s.b.y - s.a.y) * along) / s.len;
					const rect = { x: cx - w / 2, y: cy - h / 2, w, h };
					if (free(rect, r, cx, cy, w, h)) {
						spot = rect;
						break;
					}
				}
				if (spot) break;
			}
			// 2) priority labels may sit right beside their line
			if (!spot && r.edge.priority) {
				for (const s of segments) {
					for (const t of ts) {
						const cx0 = s.a.x + (s.b.x - s.a.x) * t;
						const cy0 = s.a.y + (s.b.y - s.a.y) * t;
						for (const dir of [1, -1]) {
							const cx = s.horiz ? cx0 : cx0 + dir * (w / 2 + 5);
							const cy = s.horiz ? cy0 + dir * (h / 2 + 5) : cy0;
							const rect = { x: cx - w / 2, y: cy - h / 2, w, h };
							// beside the line: must not cover its own route either
							const ownHit = routeSegments(r.pts).some((os) => segHitsBox(os, { x: cx, y: cy, w: w + 2, h: h + 2 }, 0));
							if (!ownHit && free(rect, r, cx, cy, w, h)) {
								spot = rect;
								break;
							}
						}
						if (spot) break;
					}
					if (spot) break;
				}
			}
			if (!spot) {
				g.remove();
				hidden++;
				continue;
			}
			placed.push(spot);
			const pill = el("rect", { x: spot.x, y: spot.y, width: spot.w, height: spot.h, rx: h / 2, class: "fd-pill" });
			g.insertBefore(pill, text);
			text.setAttribute("x", String(spot.x + spot.w / 2));
			text.setAttribute("y", String(spot.y + spot.h / 2 + 0.5));
			this.labels.set(r.edge.id ?? `${r.edge.from}>${r.edge.to}`, { g, text, pill, rect: spot, base: label });
		}
		this.pillRects = placed;
		return hidden;
	}

	/** Change a label's text in place, keeping its pill centred where it was placed. */
	private setLabelText(key: string, value: string) {
		const l = this.labels.get(key);
		if (!l || l.text.textContent === value) return;
		l.text.textContent = value;
		const w = l.text.getComputedTextLength() + 12;
		const cx = l.rect.x + l.rect.w / 2;
		l.pill.setAttribute("x", String(cx - w / 2));
		l.pill.setAttribute("width", String(w));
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
		if (n.kind === "store") el("line", { class: "fd-store-line", x1: 10, x2: b.w - 10, y1: 7, y2: 7 }, g);
		if (n.kind === "gate") el("path", { class: "fd-gate-mark", d: `M${b.w - 13},5 l5,5 l-5,5 l-5,-5z` }, g);
		const textG = el("g", { class: "fd-node-text" }, g);
		const lines = wrapLabel(n.label, layout.narrow ? 17 : 18);
		const maxSub = Math.floor((b.w - 10) / 6.1);
		const sub = n.sub ? (n.sub.length > maxSub ? n.sub.slice(0, maxSub - 1) + "…" : n.sub) : "";
		const paint = (badge: string) => {
			textG.innerHTML = "";
			const rows: { text: string; cls: string; h: number }[] = [
				...lines.map((t) => ({ text: t, cls: "fd-label", h: 15 })),
				...(sub ? [{ text: sub, cls: "fd-node-sub", h: 13 }] : []),
				...(badge ? [{ text: badge, cls: "fd-badge", h: 13 }] : []),
			];
			const total = rows.reduce((acc, r) => acc + r.h, 0);
			let y = b.h / 2 - total / 2;
			for (const row of rows) {
				const t = el("text", { x: b.w / 2, y: y + row.h / 2, class: row.cls, "text-anchor": "middle", "dominant-baseline": "central" }, textG);
				t.textContent = row.text;
				y += row.h;
			}
		};
		paint("");
		this.nodeText.set(n.id, paint);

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
		this.nodeText.forEach((paint, id) => paint(badges[id] ?? ""));
		// only this step's connectors are highlighted
		for (const re of this.edges) this.setEdgeState(re.path, re.edge.kind ?? "flow", "idle");
		const lit = new Set<string>();
		for (const pk of step.packets ?? []) {
			const re = this.findEdge(pk);
			if (!re) continue;
			this.setEdgeState(re.path, re.edge.kind ?? "flow", pk.tone === "err" || re.edge.kind === "rollback" ? "err" : "active");
			lit.add(`${re.edge.from}>${re.edge.to}`);
		}
		this.querySelectorAll<SVGGElement>(".fd-edge-label").forEach((g) => g.classList.toggle("is-lit", lit.has(g.dataset.edge ?? "")));
		const edgeLabels: Record<string, string> = {};
		const edgeStates: Record<string, "off" | "on"> = {};
		for (let k = 0; k <= this.index; k++) {
			Object.assign(edgeLabels, steps[k].edgeLabels ?? {});
			Object.assign(edgeStates, steps[k].edgeStates ?? {});
		}
		this.labels.forEach((l, key) => this.setLabelText(key, edgeLabels[key] ?? l.base));
		for (const re of this.edges) {
			const off = Boolean(re.edge.id && edgeStates[re.edge.id] === "off");
			re.path.classList.toggle("is-off", off);
			this.labels.get(re.edge.id ?? "")?.g.classList.toggle("is-off", off);
		}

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

	/** Packets travel along an edge in its own direction. `via` picks a specific edge id. */
	private findEdge(pk: FlowPacket): RenderedEdge | null {
		if (pk.via) return this.edges.find((e) => e.edge.id === pk.via) ?? null;
		const matches = this.edges.filter((e) => e.edge.from === pk.from && e.edge.to === pk.to);
		if (!matches.length) return null;
		if (pk.tone === "err") return matches.find((e) => e.edge.kind === "rollback") ?? matches[0];
		return matches.find((e) => e.edge.kind !== "rollback") ?? matches[0];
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
		const { path } = found;
		const g = el("g", { class: `fd-packet tone-${pk.tone ?? (found.edge.kind === "rollback" ? "err" : "accent")}` }, this.packetLayer);
		el("circle", { r: 7, class: "fd-packet-glow" }, g);
		el("circle", { r: 4.5, class: "fd-packet-core" }, g);
		const total = path.getTotalLength();
		path.classList.add("is-hot");
		const finish = (resolve: () => void) => {
			g.remove();
			path.classList.remove("is-hot");
			resolve();
		};

		if (reducedMotion()) {
			// no travel and no floating label: a dot pulses mid-way on the connector
			const p = path.getPointAtLength(total / 2);
			g.setAttribute("transform", `translate(${p.x},${p.y})`);
			return new Promise((resolve) => window.setTimeout(() => finish(resolve), 650));
		}

		let label: SVGTextElement | null = null;
		let lw = 0;
		if (pk.label) {
			label = el("text", { x: 0, y: -13, class: "fd-packet-label", "text-anchor": "middle" }, g);
			label.textContent = pk.label;
			lw = label.getComputedTextLength() + 6;
		}
		// stop short of the target border and fade out on the way in
		const end = Math.max(0, total - 16);
		const duration = Math.max(750, Math.min(1600, total * 4));
		const blocked = (x: number, y: number) => {
			const r = { x: x - lw / 2, y: y - 13 - 8, w: lw, h: 14 };
			return this.nodeRects.some((b) => rectsOverlap(r, b, 2)) || this.pillRects.some((p) => rectsOverlap(r, p, 2));
		};
		return new Promise((resolve) => {
			const t0 = performance.now();
			const frame = (now: number) => {
				if (token !== this.runToken) return finish(resolve);
				const t = Math.min(1, (now - t0) / duration);
				const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
				const p = path.getPointAtLength(end * eased);
				g.setAttribute("transform", `translate(${p.x},${p.y})`);
				g.style.opacity = String(t < 0.72 ? 1 : Math.max(0, 1 - (t - 0.72) / 0.28));
				if (label) label.style.visibility = blocked(p.x, p.y) ? "hidden" : "visible";
				if (t < 1) requestAnimationFrame(frame);
				else finish(resolve);
			};
			requestAnimationFrame(frame);
		});
	}
}

export function defineFlowDiagram() {
	if (!customElements.get("flow-diagram")) customElements.define("flow-diagram", FlowDiagramElement);
}
