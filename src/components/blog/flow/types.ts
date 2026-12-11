/**
 * Data model for <FlowDiagram>: an SVG step-by-step animation.
 * Coordinates are grid cells (c = column, r = row; decimals allowed). On narrow
 * screens the grid is transposed (rows become columns) so flows read top-down.
 */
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
}

export interface FlowEdge {
	from: string;
	to: string;
	label?: string;
	dashed?: boolean;
	/** Bend: perpendicular offset as a fraction of the edge length (e.g. 0.2 or -0.2). */
	curve?: number;
}

export interface FlowPacket {
	from: string;
	to: string;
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
