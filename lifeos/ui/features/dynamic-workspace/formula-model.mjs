export function nextFormula(formulas) {
  let index = 1;
  while (formulas.some((formula) => formula.key === 'formula_' + index)) index++;
  return { key: 'formula_' + index, label: 'Formula ' + index, op: 'add', left: 0, right: 0 };
}

export function formulaInUse(block, key) {
  const path = 'calc.' + key;
  return [
    block.group_by,
    block.date_field,
    block.value_field,
    block.sort?.field,
    ...(block.filters || []).map((filter) => filter.field),
    ...(block.columns || []).map((column) => column.field),
  ].includes(path);
}
