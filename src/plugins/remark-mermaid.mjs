// Turns ```mermaid fences into <div class="mermaid-block"> so Shiki skips them
// and the client renderer (src/scripts/mermaid.ts) draws them as SVG.
// The raw source stays inside a <pre> as a no-JS / print fallback.
function walk(node, fn) {
  if (!node || !Array.isArray(node.children)) return;
  node.children.forEach((child, i) => {
    fn(child, i, node);
    walk(child, fn);
  });
}

export default function remarkMermaid() {
  return (tree) => {
    walk(tree, (node, index, parent) => {
      if (node.type !== 'code' || node.lang !== 'mermaid') return;
      parent.children[index] = {
        type: 'mermaidBlock',
        data: {
          hName: 'div',
          hProperties: { className: ['mermaid-block'], 'data-mermaid': node.value },
          hChildren: [
            {
              type: 'element',
              tagName: 'pre',
              properties: { className: ['mermaid-source'] },
              children: [{ type: 'text', value: node.value }],
            },
          ],
        },
      };
    });
  };
}
