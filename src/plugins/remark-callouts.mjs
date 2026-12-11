// GitHub-style alerts rendered as callouts, with Spanish titles:
//   > [!TIP] Título opcional
//   > Texto...
// Kinds: TIP (Consejo), LEARN (Aprendizaje), WARNING (Advertencia),
//        NOTE (Nota), IMPORTANT (Importante).
const KINDS = {
  TIP: { cls: 'tip', title: 'Consejo', icon: '❯' },
  CONSEJO: { cls: 'tip', title: 'Consejo', icon: '❯' },
  LEARN: { cls: 'learn', title: 'Aprendizaje', icon: '✳' },
  APRENDIZAJE: { cls: 'learn', title: 'Aprendizaje', icon: '✳' },
  WARNING: { cls: 'warning', title: 'Advertencia', icon: '!' },
  ADVERTENCIA: { cls: 'warning', title: 'Advertencia', icon: '!' },
  CAUTION: { cls: 'warning', title: 'Advertencia', icon: '!' },
  NOTE: { cls: 'note', title: 'Nota', icon: '#' },
  NOTA: { cls: 'note', title: 'Nota', icon: '#' },
  IMPORTANT: { cls: 'important', title: 'Importante', icon: '◆' },
};

function walk(node, fn) {
  if (!node || !Array.isArray(node.children)) return;
  for (const child of node.children) {
    fn(child);
    walk(child, fn);
  }
}

export default function remarkCallouts() {
  return (tree) => {
    walk(tree, (node) => {
      if (node.type !== 'blockquote') return;
      const first = node.children?.[0];
      if (!first || first.type !== 'paragraph') return;
      const text = first.children?.[0];
      if (!text || text.type !== 'text') return;
      const m = /^\[!([A-ZÁÉÍÓÚ]+)\][ \t]*([^\n]*)\n?/.exec(text.value);
      if (!m) return;
      const kind = KINDS[m[1].toUpperCase()];
      if (!kind) return;
      const customTitle = m[2].trim();
      text.value = text.value.slice(m[0].length);
      if (!text.value) first.children.shift();
      if (first.children.length === 0) node.children.shift();
      node.data = {
        hName: 'aside',
        hProperties: { className: ['callout', `callout-${kind.cls}`], role: 'note' },
      };
      node.children.unshift({
        type: 'paragraph',
        data: { hName: 'p', hProperties: { className: ['callout-title'] } },
        children: [
          {
            type: 'inlineCode',
            data: { hName: 'span', hProperties: { className: ['callout-icon'], ariaHidden: 'true' } },
            value: kind.icon,
          },
          { type: 'text', value: customTitle ? `${kind.title}: ${customTitle}` : kind.title },
        ],
      });
    });
  };
}
