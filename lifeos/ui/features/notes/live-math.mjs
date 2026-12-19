import { StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import { renderFormula } from './markdown-engine.mjs';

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

const setFormulas = StateEffect.define();

export function applyFormulas(view, ranges) {
  if (ranges.length || view.state.field(liveMath, false)?.ranges.length) {
    view.dispatch({ effects: setFormulas.of(ranges) });
  }
}

export const liveMath = StateField.define({
  create: () => ({ ranges: [], decorations: Decoration.none }),
  update(value, transaction) {
    let ranges = value.ranges;
    if (transaction.docChanged && ranges.length) {
      // Keep untouched widgets stable while the latest document is analyzed.
      const { changes } = transaction;
      ranges = ranges
        .filter(({ from, to }) => !changes.touchesRange(from, to))
        .map((range) => ({
          ...range,
          from: changes.mapPos(range.from),
          to: changes.mapPos(range.to),
        }));
    }
    for (const effect of transaction.effects) {
      if (effect.is(setFormulas)) ranges = effect.value;
    }
    if (ranges === value.ranges && (!transaction.selection || !ranges.length)) return value;
    return { ranges, decorations: decorate(transaction.state, ranges) };
  },
  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
});
