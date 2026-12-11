/**
 * Orthogonal edge router for <flow-diagram>.
 * - Each edge leaves/enters a box through a side (t/r/b/l); several edges on the same
 *   side get evenly spread ports, ordered so parallel pairs never cross.
 * - Routes are straight, L (one bend), Z (two bends) or U (detour lane) polylines,
 *   chosen by a cost that penalises crossing boxes, crossing or overlapping other edges.
 * - Corners are rounded; arrow tips stop a fixed 2px from the target border.
 */
import type { FlowEdge, Side } from "@/components/blog/flow/types";

export interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}
export interface Pt {
	x: number;
	y: number;
}
export interface Route {
	edge: FlowEdge;
	index: number;
	s1: Side;
	s2: Side;
	pts: Pt[];
	fixed: boolean;
}

const MIN_OUT = 14; // minimum first segment
const MIN_IN = 18; // minimum last segment (room for the arrowhead)
const CLEAR = 8; // clearance around boxes
const TIP_GAP = 2;
const START_GAP = 1;
const SIDES: Side[] = ["t", "r", "b", "l"];
const OUT: Record<Side, Pt> = { t: { x: 0, y: -1 }, r: { x: 1, y: 0 }, b: { x: 0, y: 1 }, l: { x: -1, y: 0 } };
const isH = (s: Side) => s === "l" || s === "r";

export function sidePoint(b: Box, s: Side, f = 0.5): Pt {
	if (s === "t") return { x: b.x - b.w / 2 + b.w * f, y: b.y - b.h / 2 };
	if (s === "b") return { x: b.x - b.w / 2 + b.w * f, y: b.y + b.h / 2 };
	if (s === "l") return { x: b.x - b.w / 2, y: b.y - b.h / 2 + b.h * f };
	return { x: b.x + b.w / 2, y: b.y - b.h / 2 + b.h * f };
}

function clean(pts: Pt[]): Pt[] {
	const out: Pt[] = [];
	for (const p of pts) {
		const last = out[out.length - 1];
		if (last && Math.abs(last.x - p.x) < 0.01 && Math.abs(last.y - p.y) < 0.01) continue;
		out.push({ x: p.x, y: p.y });
	}
	// drop collinear middle points
	for (let i = out.length - 2; i > 0; i--) {
		const a = out[i - 1];
		const b = out[i];
		const c = out[i + 1];
		if ((Math.abs(a.x - b.x) < 0.01 && Math.abs(b.x - c.x) < 0.01) || (Math.abs(a.y - b.y) < 0.01 && Math.abs(b.y - c.y) < 0.01)) out.splice(i, 1);
	}
	return out;
}

/** Orthogonal polyline from p1 (leaving side s1) to p2 (entering side s2). */
export function buildPts(p1: Pt, s1: Side, p2: Pt, s2: Side, mid = 0.5, detour = 26): Pt[] | null {
	let pts: Pt[];
	if (s1 === s2) {
		if (s1 === "t") {
			const y = Math.min(p1.y, p2.y) - detour;
			pts = [p1, { x: p1.x, y }, { x: p2.x, y }, p2];
		} else if (s1 === "b") {
			const y = Math.max(p1.y, p2.y) + detour;
			pts = [p1, { x: p1.x, y }, { x: p2.x, y }, p2];
		} else if (s1 === "l") {
			const x = Math.min(p1.x, p2.x) - detour;
			pts = [p1, { x, y: p1.y }, { x, y: p2.y }, p2];
		} else {
			const x = Math.max(p1.x, p2.x) + detour;
			pts = [p1, { x, y: p1.y }, { x, y: p2.y }, p2];
		}
	} else if (isH(s1) && isH(s2)) {
		if (Math.abs(p1.y - p2.y) < 0.5) pts = [p1, p2];
		else {
			const mx = p1.x + (p2.x - p1.x) * mid;
			pts = [p1, { x: mx, y: p1.y }, { x: mx, y: p2.y }, p2];
		}
	} else if (!isH(s1) && !isH(s2)) {
		if (Math.abs(p1.x - p2.x) < 0.5) pts = [p1, p2];
		else {
			const my = p1.y + (p2.y - p1.y) * mid;
			pts = [p1, { x: p1.x, y: my }, { x: p2.x, y: my }, p2];
		}
	} else if (isH(s1)) {
		pts = [p1, { x: p2.x, y: p1.y }, p2];
	} else {
		pts = [p1, { x: p1.x, y: p2.y }, p2];
	}
	return validate(pts, s1, s2) ? pts : null;
}

function validate(pts: Pt[], s1: Side, s2: Side): boolean {
	const a = pts[0];
	const b = pts[1];
	const o1 = OUT[s1];
	const d1 = (b.x - a.x) * o1.x + (b.y - a.y) * o1.y;
	const perp1 = Math.abs((b.x - a.x) * o1.y) + Math.abs((b.y - a.y) * o1.x);
	if (pts.length === 2) {
		// straight: must leave outward and enter inward (opposite sides)
		const o2 = OUT[s2];
		return d1 >= MIN_IN && perp1 < 0.5 && o1.x === -o2.x && o1.y === -o2.y;
	}
	if (d1 < MIN_OUT || perp1 > 0.5) return false;
	const y = pts[pts.length - 2];
	const z = pts[pts.length - 1];
	const o2 = OUT[s2];
	const d2 = (y.x - z.x) * o2.x + (y.y - z.y) * o2.y; // previous point must be outside the entry side
	const perp2 = Math.abs((z.x - y.x) * o2.y) + Math.abs((z.y - y.y) * o2.x);
	return d2 >= MIN_IN && perp2 < 0.5;
}

interface Seg {
	a: Pt;
	b: Pt;
}
const segs = (pts: Pt[]): Seg[] => pts.slice(1).map((b, i) => ({ a: pts[i], b }));

function segHitsBox(s: Seg, box: Box, pad: number): boolean {
	const x1 = Math.min(s.a.x, s.b.x);
	const x2 = Math.max(s.a.x, s.b.x);
	const y1 = Math.min(s.a.y, s.b.y);
	const y2 = Math.max(s.a.y, s.b.y);
	return x2 > box.x - box.w / 2 - pad && x1 < box.x + box.w / 2 + pad && y2 > box.y - box.h / 2 - pad && y1 < box.y + box.h / 2 + pad;
}

function segRelation(s: Seg, t: Seg): "cross" | "overlap" | "near" | null {
	const sh = Math.abs(s.a.y - s.b.y) < 0.01;
	const th = Math.abs(t.a.y - t.b.y) < 0.01;
	if (sh === th) {
		// parallel: overlap if same line (within 5px) and ranges intersect
		if (sh) {
			if (Math.abs(s.a.y - t.a.y) > 8) return null;
			const o = Math.min(Math.max(s.a.x, s.b.x), Math.max(t.a.x, t.b.x)) - Math.max(Math.min(s.a.x, s.b.x), Math.min(t.a.x, t.b.x));
			return o > 2 && Math.abs(s.a.y - t.a.y) <= 5 ? "overlap" : o > -70 ? "near" : null;
		}
		if (Math.abs(s.a.x - t.a.x) > 8) return null;
		const o = Math.min(Math.max(s.a.y, s.b.y), Math.max(t.a.y, t.b.y)) - Math.max(Math.min(s.a.y, s.b.y), Math.min(t.a.y, t.b.y));
		return o > 2 && Math.abs(s.a.x - t.a.x) <= 5 ? "overlap" : o > -70 ? "near" : null;
	}
	const h = sh ? s : t;
	const v = sh ? t : s;
	const x = v.a.x;
	const y = h.a.y;
	const inH = x > Math.min(h.a.x, h.b.x) + 0.5 && x < Math.max(h.a.x, h.b.x) - 0.5;
	const inV = y > Math.min(v.a.y, v.b.y) + 0.5 && y < Math.max(v.a.y, v.b.y) - 0.5;
	return inH && inV ? "cross" : null;
}

export function routeCost(pts: Pt[], fromId: string, toId: string, boxes: Map<string, Box>, done: Route[], lenient = false): number {
	let cost = 0;
	const ss = segs(pts);
	for (const s of ss) cost += Math.abs(s.a.x - s.b.x) + Math.abs(s.a.y - s.b.y);
	cost += (pts.length - 2) * 30;
	for (const [id, box] of boxes) {
		for (let i = 0; i < ss.length; i++) {
			const s = ss[i];
			if (id === fromId || id === toId) {
				// the route may touch its own boxes only at the ends
				const inner = { ...box, w: box.w - 4, h: box.h - 4 };
				if (segHitsBox(s, inner, 0)) cost += 5000;
				continue;
			}
			if (segHitsBox(s, box, CLEAR)) cost += 5000;
		}
	}
	for (const r of done) {
		// pass 1 uses centred ports: edges sharing a node meet at the same point, which is not a real clash
		if (lenient && (r.edge.from === fromId || r.edge.to === fromId || r.edge.from === toId || r.edge.to === toId)) continue;
		for (const t of segs(r.pts)) {
			for (const s of ss) {
				const rel = segRelation(s, t);
				if (rel === "cross") cost += 260;
				if (rel === "overlap") cost += 900;
				if (rel === "near") cost += 60; // two lanes on the same line read as one junction
			}
		}
	}
	return cost;
}

function candidates(p1Box: Box, p2Box: Box, f1: number, f2: number, forced?: [Side, Side]) {
	const out: { s1: Side; s2: Side; pts: Pt[] }[] = [];
	const pairs: [Side, Side][] = forced ? [forced] : SIDES.flatMap((a) => SIDES.map((b) => [a, b] as [Side, Side]));
	for (const [s1, s2] of pairs) {
		const p1 = sidePoint(p1Box, s1, f1);
		const p2 = sidePoint(p2Box, s2, f2);
		for (const mid of [0.5, 0.36, 0.64, 0.25, 0.75]) {
			for (const detour of [26, 40]) {
				const pts = buildPts(p1, s1, p2, s2, mid, detour);
				if (pts) out.push({ s1, s2, pts });
				if (s1 !== s2) break; // detour only matters for U routes
			}
		}
	}
	return out;
}

/** Route all edges: pick sides, spread ports, align pairs, re-route with final ports. */
export function routeAll(edges: FlowEdge[], boxes: Map<string, Box>, narrow: boolean, grid: (c: number, r: number) => Pt): Route[] {
	const routes: Route[] = [];
	// pass 1: sides with centered ports
	edges.forEach((edge, index) => {
		const a = boxes.get(edge.from)!;
		const b = boxes.get(edge.to)!;
		const wp = narrow ? edge.mwp : edge.wp;
		const forced = narrow ? edge.msides : edge.sides;
		if (wp && forced) {
			const wps = wp.map(([c, r]) => grid(c, r));
			const first = wps[0];
			const last = wps[wps.length - 1];
			const p1 = isH(forced[0]) ? { x: forced[0] === "r" ? a.x + a.w / 2 : a.x - a.w / 2, y: first.y } : { x: first.x, y: forced[0] === "b" ? a.y + a.h / 2 : a.y - a.h / 2 };
			const p2 = isH(forced[1]) ? { x: forced[1] === "r" ? b.x + b.w / 2 : b.x - b.w / 2, y: last.y } : { x: last.x, y: forced[1] === "b" ? b.y + b.h / 2 : b.y - b.h / 2 };
			routes.push({ edge, index, s1: forced[0], s2: forced[1], pts: clean([p1, ...wps, p2]), fixed: true });
			return;
		}
		// edges between the same two nodes share sides so they become parallel lanes
		const twin = routes.find(
			(r) => (r.edge.from === edge.from && r.edge.to === edge.to) || (r.edge.from === edge.to && r.edge.to === edge.from),
		);
		const pairForced: [Side, Side] | undefined = twin
			? twin.edge.from === edge.from
				? [twin.s1, twin.s2]
				: [twin.s2, twin.s1]
			: undefined;
		let best: { s1: Side; s2: Side; pts: Pt[] } | null = null;
		let bestCost = Infinity;
		for (const c of candidates(a, b, 0.5, 0.5, forced ?? pairForced)) {
			const cost = routeCost(c.pts, edge.from, edge.to, boxes, routes, true);
			if (cost < bestCost) {
				bestCost = cost;
				best = c;
			}
		}
		if (!best) {
			const p1 = sidePoint(a, "r");
			const p2 = sidePoint(b, "l");
			best = { s1: "r", s2: "l", pts: [p1, p2] };
		}
		routes.push({ edge, index, s1: best.s1, s2: best.s2, pts: best.pts, fixed: false });
	});

	// pass 2: spread ports per node side
	type End = { route: Route; end: 0 | 1 };
	const groups = new Map<string, End[]>();
	for (const r of routes) {
		if (r.fixed) continue;
		for (const end of [0, 1] as const) {
			const key = `${end === 0 ? r.edge.from : r.edge.to}|${end === 0 ? r.s1 : r.s2}`;
			if (!groups.has(key)) groups.set(key, []);
			groups.get(key)!.push({ route: r, end });
		}
	}
	const frac = new Map<string, number>(); // `${index}|${end}` -> fraction
	const key = (r: Route, end: 0 | 1) => `${r.index}|${end}`;
	for (const [gk, list] of groups) {
		const side = gk.split("|")[1] as Side;
		const horizontalSide = !isH(side); // t/b: ports spread along x
		const otherCoord = (e: End) => {
			const other = boxes.get(e.end === 0 ? e.route.edge.to : e.route.edge.from)!;
			// direction of travel along the route near this end decides order for U/L shapes
			const pts = e.route.pts;
			const near = e.end === 0 ? pts[1] : pts[pts.length - 2];
			const ref = pts.length > 2 ? near : { x: other.x, y: other.y };
			return horizontalSide ? ref.x : ref.y;
		};
		list.sort((p, q) => otherCoord(p) - otherCoord(q) || p.route.index - q.route.index);
		list.forEach((e, i) => frac.set(key(e.route, e.end), (i + 1) / (list.length + 1)));
	}

	// pass 3: final geometry with ports; align opposing pairs when possible
	const final: Route[] = [];
	const sideCount = (id: string, s: Side) => groups.get(`${id}|${s}`)?.length ?? 0;
	for (const r of routes) {
		if (r.fixed) {
			final.push(r);
			continue;
		}
		const a = boxes.get(r.edge.from)!;
		const b = boxes.get(r.edge.to)!;
		let f1 = frac.get(key(r, 0)) ?? 0.5;
		let f2 = frac.get(key(r, 1)) ?? 0.5;
		const opposing = isH(r.s1) === isH(r.s2) && r.s1 !== r.s2;
		if (opposing) {
			const p1 = sidePoint(a, r.s1, f1);
			const p2 = sidePoint(b, r.s2, f2);
			const c1 = isH(r.s1) ? p1.y : p1.x;
			const c2 = isH(r.s1) ? p2.y : p2.x;
			const tryAlign = (box: Box, s: Side, coord: number): number | null => {
				const lo = isH(s) ? box.y - box.h / 2 : box.x - box.w / 2;
				const len = isH(s) ? box.h : box.w;
				const f = (coord - lo) / len;
				return f >= 0.15 && f <= 0.85 ? f : null;
			};
			if (Math.abs(c1 - c2) > 0.5) {
				const n1 = sideCount(r.edge.from, r.s1);
				const n2 = sideCount(r.edge.to, r.s2);
				const alt2 = tryAlign(b, r.s2, c1);
				const alt1 = tryAlign(a, r.s1, c2);
				if (n2 <= n1 && alt2 !== null && siblingsOk(frac, groups, `${r.edge.to}|${r.s2}`, r, 1, alt2, isH(r.s2) ? b.h : b.w)) {
					f2 = alt2;
					frac.set(key(r, 1), f2);
				} else if (alt1 !== null && siblingsOk(frac, groups, `${r.edge.from}|${r.s1}`, r, 0, alt1, isH(r.s1) ? a.h : a.w)) {
					f1 = alt1;
					frac.set(key(r, 0), f1);
				} else if (alt2 !== null && siblingsOk(frac, groups, `${r.edge.to}|${r.s2}`, r, 1, alt2, isH(r.s2) ? b.h : b.w)) {
					f2 = alt2;
					frac.set(key(r, 1), f2);
				}
			}
		}
		let best: Pt[] | null = null;
		let bestCost = Infinity;
		for (const c of candidates(a, b, f1, f2, [r.s1, r.s2])) {
			const cost = routeCost(c.pts, r.edge.from, r.edge.to, boxes, final);
			if (cost < bestCost) {
				bestCost = cost;
				best = c.pts;
			}
		}
		final.push({ ...r, pts: best ?? r.pts });
	}
	// tips: start 1px off the source border, end 2px before the target border
	for (const r of final) {
		const p = r.pts;
		const o1 = OUT[r.s1];
		const o2 = OUT[r.s2];
		p[0] = { x: p[0].x + o1.x * START_GAP, y: p[0].y + o1.y * START_GAP };
		const n = p.length - 1;
		p[n] = { x: p[n].x + o2.x * TIP_GAP, y: p[n].y + o2.y * TIP_GAP };
		r.pts = clean(p);
	}
	return final;
}

function siblingsOk(frac: Map<string, number>, groups: Map<string, { route: Route; end: 0 | 1 }[]>, gk: string, self: Route, end: 0 | 1, f: number, len: number) {
	for (const e of groups.get(gk) ?? []) {
		if (e.route === self && e.end === end) continue;
		const g = frac.get(`${e.route.index}|${e.end}`);
		if (g !== undefined && Math.abs(g - f) * len < 14) return false;
	}
	return true;
}

/** SVG path with rounded corners (radius ~8px). */
export function roundedPath(pts: Pt[], radius = 8): string {
	let d = `M${pts[0].x},${pts[0].y}`;
	for (let i = 1; i < pts.length - 1; i++) {
		const a = pts[i - 1];
		const c = pts[i];
		const b = pts[i + 1];
		const la = Math.hypot(c.x - a.x, c.y - a.y);
		const lb = Math.hypot(b.x - c.x, b.y - c.y);
		const r = Math.min(radius, la / 2, lb / 2);
		const p = { x: c.x + ((a.x - c.x) / la) * r, y: c.y + ((a.y - c.y) / la) * r };
		const q = { x: c.x + ((b.x - c.x) / lb) * r, y: c.y + ((b.y - c.y) / lb) * r };
		d += ` L${p.x},${p.y} Q${c.x},${c.y} ${q.x},${q.y}`;
	}
	const last = pts[pts.length - 1];
	return d + ` L${last.x},${last.y}`;
}

export function routeSegments(pts: Pt[]): Seg[] {
	return segs(pts);
}
export { segHitsBox };
