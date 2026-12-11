/**
 * Client-side Mermaid renderer for blog posts.
 * remark-mermaid turns ```mermaid fences into <div class="mermaid-block" data-mermaid="...">.
 * Mermaid is imported lazily (only pages with diagrams download it) and re-rendered
 * with the site palette whenever the light/dark theme changes.
 */
type MermaidApi = typeof import("mermaid").default;

let mermaidPromise: Promise<MermaidApi> | null = null;
let renderCount = 0;

function cssVar(name: string, fallback: string) {
	const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
	return v || fallback;
}

function themeVariables() {
	const dark = document.documentElement.dataset.theme === "dark";
	const bg = cssVar("--bg", dark ? "#111416" : "#f5f6f4");
	const surface = cssVar("--surface", dark ? "#181d20" : "#ffffff");
	const text = cssVar("--text", dark ? "#f1f3f0" : "#182424");
	const muted = cssVar("--text-secondary", dark ? "#a5afb4" : "#526261");
	const border = cssVar("--border", dark ? "#333b40" : "#ccd5d2");
	const accent = cssVar("--accent", dark ? "#8ef0de" : "#08796f");
	const lavender = cssVar("--lavender", dark ? "#c6a6ef" : "#7850a4");
	return {
		darkMode: dark,
		background: bg,
		fontFamily: '"Geist Mono Variable", ui-monospace, monospace',
		fontSize: "14px",
		primaryColor: surface,
		primaryTextColor: text,
		primaryBorderColor: accent,
		secondaryColor: dark ? "#1f2a2c" : "#e8f5f2",
		secondaryTextColor: text,
		secondaryBorderColor: lavender,
		tertiaryColor: dark ? "#22202b" : "#f1ebf8",
		tertiaryTextColor: text,
		tertiaryBorderColor: border,
		lineColor: muted,
		textColor: text,
		mainBkg: surface,
		nodeBorder: accent,
		clusterBkg: dark ? "#14191b" : "#eef1ef",
		clusterBorder: border,
		titleColor: text,
		edgeLabelBackground: bg,
		noteBkgColor: dark ? "#22202b" : "#f1ebf8",
		noteTextColor: text,
		noteBorderColor: lavender,
		actorBkg: surface,
		actorBorder: accent,
		actorTextColor: text,
		actorLineColor: border,
		signalColor: muted,
		signalTextColor: text,
		labelBoxBkgColor: surface,
		labelBoxBorderColor: border,
		labelTextColor: text,
		loopTextColor: text,
		activationBkgColor: dark ? "#1f2a2c" : "#e8f5f2",
		activationBorderColor: accent,
		sequenceNumberColor: bg,
		git0: accent,
		git1: lavender,
		git2: "#f2cc7c",
		gitBranchLabel0: dark ? "#112522" : "#ffffff",
		gitBranchLabel1: dark ? "#1b1426" : "#ffffff",
		commitLabelColor: text,
		commitLabelBackground: surface,
		tagLabelColor: dark ? "#112522" : "#ffffff",
		tagLabelBackground: accent,
		tagLabelBorder: accent,
		xyChart: {
			backgroundColor: surface,
			titleColor: text,
			xAxisLabelColor: muted,
			xAxisTitleColor: muted,
			xAxisTickColor: border,
			xAxisLineColor: border,
			yAxisLabelColor: muted,
			yAxisTitleColor: muted,
			yAxisTickColor: border,
			yAxisLineColor: border,
			plotColorPalette: `${accent}, ${dark ? "#f18783" : "#d9534f"}`,
		},
	};
}

async function getMermaid(): Promise<MermaidApi> {
	if (!mermaidPromise) mermaidPromise = import("mermaid").then((m) => m.default);
	return mermaidPromise;
}

async function renderAll() {
	const blocks = [...document.querySelectorAll<HTMLElement>(".mermaid-block[data-mermaid]")];
	if (!blocks.length) return;
	const mermaid = await getMermaid();
	mermaid.initialize({
		startOnLoad: false,
		theme: "base",
		securityLevel: "strict",
		themeVariables: themeVariables(),
		flowchart: { curve: "basis", htmlLabels: true, useMaxWidth: true },
		sequence: { useMaxWidth: true, mirrorActors: false },
	});
	for (const block of blocks) {
		const code = block.dataset.mermaid ?? "";
		try {
			const { svg } = await mermaid.render(`mmd-${++renderCount}`, code);
			let out = block.querySelector<HTMLElement>(".mermaid-svg");
			if (!out) {
				out = document.createElement("div");
				out.className = "mermaid-svg";
				block.appendChild(out);
			}
			out.innerHTML = svg;
			// Keep wide diagrams legible on phones: never shrink below ~600px; the block scrolls instead.
			const svgEl = out.querySelector("svg");
			const natural = parseFloat(svgEl?.style.maxWidth ?? "");
			const isChart = (svgEl?.getAttribute("aria-roledescription") ?? "").includes("xychart");
			if (svgEl && natural && !isChart) svgEl.style.minWidth = `${Math.min(natural, 560)}px`;
			block.classList.add("is-rendered");
		} catch (err) {
			block.classList.add("has-error");
			console.warn("[mermaid] no se pudo dibujar un diagrama", err);
		}
	}
}

export function initMermaid() {
	if (!document.querySelector(".mermaid-block")) return;
	void renderAll();
	let last = document.documentElement.dataset.theme;
	new MutationObserver(() => {
		const now = document.documentElement.dataset.theme;
		if (now !== last) {
			last = now;
			void renderAll();
		}
	}).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
}
