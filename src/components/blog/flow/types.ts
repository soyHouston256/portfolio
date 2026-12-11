/**
 * Data model for <FlowDiagram>: an SVG step-by-step animation.
 * Coordinates are grid cells (c = column, r = row; decimals allowed). Narrow screens
 * use `m: [c, r]` (a 2-column layout); without it the grid is transposed.
 *
 * Arrow rule: an edge points where the data/artifact travels. Request/response pairs
 * are two edges: the request with kind "request" (thin) and the answer with kind
 * "return" (dashed). Packets must travel along an edge in its own direction.
 */
export type Side = "t" | "r" | "b" | "l";
/** flow: data/artifact (solid). request: thin solid. return: dashed, muted.
 *  rollback: dashed, red. control: dashed signal (alarms, weights). */
export type EdgeKind = "flow" | "request" | "return" | "rollback" | "control";
export type Tone = "accent" | "lavender" | "ok" | "err" | "warn";
export type NodeState = "ok" | "err" | "warn" | "idle" | "off";

export interface FlowNode {
	id: string;
	label: string;
	/** Short mono subtitle under the label. */
	sub?: string;
	c: number;
	r: number;
	/** Explanation shown when the node is clicked. Trusted inline HTML. */
	detail: string;
	/** Visual hint: actor (rounded), store (cylinder-ish double border), gate (diamond accent). */
	kind?: "actor" | "service" | "store" | "gate";
	/** Position in the narrow (mobile) layout: [column 0-1, row]. */
	m?: [number, number];
	/** Hide this node (and its edges/packets) in the narrow layout. */
	hideMobile?: boolean;
}

export interface FlowEdge {
	/** Optional id so a packet can pick this edge with `via`. */
	id?: string;
	from: string;
	to: string;
	label?: string;
	kind?: EdgeKind;
	/** Force exit/entry sides (desktop / mobile). Otherwise the router chooses. */
	sides?: [Side, Side];
	msides?: [Side, Side];
	/** Explicit orthogonal waypoints in grid units (desktop / mobile); requires sides/msides. */
	wp?: [number, number][];
	mwp?: [number, number][];
	/** Place this label first and never drop it (it may sit beside the line). */
	priority?: boolean;
}

export interface FlowPacket {
	from: string;
	to: string;
	/** Edge id when several edges join the same nodes. */
	via?: string;
	label?: string;
	tone?: Tone;
}

export interface FlowStep {
	title: string;
	/** Trusted inline HTML. */
	text: string;
	/** Nodes highlighted in this step. */
	focus?: string[];
	/** Packets travel along existing edges (either direction), one after another unless `parallel`. */
	packets?: FlowPacket[];
	parallel?: boolean;
	/** Cumulative node states (persist until changed; "idle" clears). */
	states?: Record<string, NodeState>;
	/** Cumulative small text badges under nodes ("" clears). */
	badges?: Record<string, string>;
	/** Cumulative label overrides for edges, by edge id (e.g. traffic percentages). */
	edgeLabels?: Record<string, string>;
	/** Cumulative edge states by edge id: "off" dims a connector, "on" restores it. */
	edgeStates?: Record<string, "off" | "on">;
	/** Progress meter shown under the diagram (cumulative). value 0-100. */
	meter?: { label: string; value: number; tone?: Tone };
}

export interface FlowScenario {
	id: string;
	label: string;
	steps: FlowStep[];
}

export interface FlowSpec {
	id: string;
	title: string;
	/** Short sentence under the title. */
	caption?: string;
	nodes: FlowNode[];
	edges: FlowEdge[];
	scenarios: FlowScenario[];
}
