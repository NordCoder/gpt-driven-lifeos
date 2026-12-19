import { StateField } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import { markdown, renderFormula } from './markdown-engine.mjs';

// Derive offsets only from exact raw token spans returned by Marked. Never
// scan arbitrary substrings or transform the document to a rich-text model.
// Nested/non-contiguous tokens are left in Source and fully rendered in Reading.
export function formulaRanges(source) {
  // Both inline and block math need two delimiters. This also runs after
  // every edit, including on megabyte documents with no math.
  const first = source.indexOf('$');
  if (first < 0 || !source.includes('$', first + 1)) return [];
  const ranges = [];
  let offset = 0;
  for (const token of markdown.lexer(source)) {
    if (source.slice(offset, offset + token.raw.length) !== token.raw) break;
    if (token.type === 'blockKatex') {
      const raw = token.raw.replace(/\n+$/, '');
      if (token.text.length <= 2048)
        ranges.push({
          from: offset,
          to: offset + raw.length,
          text: token.text,
          display: token.displayMode,
          block: true,
        });
    } else if (token.type === 'paragraph' && token.raw.startsWith(token.text)) {
      let position = offset;
      for (const inline of token.tokens || []) {
        if (source.slice(position, position + inline.raw.length) !== inline.raw) break;
        if (inline.type === 'inlineKatex' && inline.text.length <= 2048) {
          ranges.push({
            from: position,
            to: position + inline.raw.length,
            text: inline.text,
            display: inline.displayMode,
            block: false,
          });
        }
        position += inline.raw.length;
      }
    }
    offset += token.raw.length;
    if (ranges.length >= 100) break;
  }
  return ranges.slice(0, 100);
}

class FormulaWidget extends WidgetType {
  constructor(formula) {
    super();
    this.formula = formula;
  }

  eq(other) {
    return (
      this.formula.text === other.formula.text && this.formula.display === other.formula.display
    );
  }

  toDOM() {
    const element = document.createElement(this.formula.block ? 'div' : 'span');
    element.className = 'lifeos-formula-widget';
    const html = renderFormula(this.formula.text, this.formula.display);
    if (html !== null) element.innerHTML = html;
    else element.textContent = this.formula.text;
    return element;
  }

  ignoreEvent() {
    return false;
  }
}

function decorate(state, ranges) {
  const selections = state.selection.ranges;
  return Decoration.set(
    ranges
      .filter(({ from, to }) => !selections.some((range) => range.from <= to && range.to >= from))
      .map((formula) =>
        Decoration.replace({ widget: new FormulaWidget(formula), block: formula.block }).range(
          formula.from,
          formula.to,
        ),
      ),
    true,
  );
}

export const liveMath = StateField.define({
  create(state) {
    const ranges = formulaRanges(state.doc.toString());
    return { ranges, decorations: decorate(state, ranges) };
  },
  update(value, transaction) {
    if (!transaction.docChanged && !transaction.selection) return value;
    const ranges = transaction.docChanged
      ? formulaRanges(transaction.state.doc.toString())
      : value.ranges;
    return { ranges, decorations: decorate(transaction.state, ranges) };
  },
  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
});
