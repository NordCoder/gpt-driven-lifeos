export const financeKinds = Object.freeze(['Expense', 'Income', 'FinancePlan']);
export const planTypes = Object.freeze(['monthly_income', 'monthly_expense', 'i_owe', 'owed_to_me']);

export function isMonthly(type) {
  return type === 'monthly_income' || type === 'monthly_expense';
}

// Keep the original day as the anchor even after a shorter month.
export function nextMonthlyDate(start, today) {
  if (start >= today) return start;
  const day = Number(start.slice(8));
  const month = new Date(today.slice(0, 7) + '-01T00:00:00Z');
  function occurrence() {
    const end = new Date(month);
    end.setUTCMonth(end.getUTCMonth() + 1, 0);
    end.setUTCDate(Math.min(day, end.getUTCDate()));
    return end.toISOString().slice(0, 10);
  }
  const current = occurrence();
  if (current >= today) return current;
  month.setUTCMonth(month.getUTCMonth() + 1);
  return occurrence();
}
