const weekdayNames = {
  понедельник: 1, вторник: 2, среду: 3, среда: 3, четверг: 4,
  пятницу: 5, пятница: 5, субботу: 6, суббота: 6, воскресенье: 0,
};

export function parseDateIntent(text, today = new Date()) {
  const localKey = date => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
  let match = text.match(/(?<![\p{L}\d])через\s+(\d+)\s+(?:день|дня|дней)(?![\p{L}\d])/iu);
  if (match) {
    const date = new Date(today);
    date.setDate(date.getDate() + Number(match[1]));
    return {phrase: match[0], date: localKey(date)};
  }
  match = text.match(/(?<![\p{L}\d])(сегодня|завтра|послезавтра)(?![\p{L}\d])/iu);
  if (match) {
    const date = new Date(today);
    date.setDate(date.getDate() + ({сегодня: 0, завтра: 1, послезавтра: 2}[match[1].toLowerCase()]));
    return {phrase: match[0], date: localKey(date)};
  }
  match = text.match(/(?<![\p{L}\d])(?:в\s+)?(понедельник|вторник|среду|среда|четверг|пятницу|пятница|субботу|суббота|воскресенье)(?![\p{L}\d])/iu);
  if (match) {
    const date = new Date(today);
    date.setDate(date.getDate() + ((weekdayNames[match[1].toLowerCase()] - date.getDay() + 7) % 7 || 7));
    return {phrase: match[0], date: localKey(date)};
  }
  match = text.match(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/u);
  if (match) {
    const [year, month, day] = match.slice(1, 4).map(Number);
    const date = new Date(year, month - 1, day, 12);
    if (date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day) return {phrase: match[0], date: localKey(date)};
    return null;
  }
  match = text.match(/(?<!\d)(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?(?!\d)/u);
  if (match) {
    const year = match[3] ? Number(match[3].length === 2 ? `20${match[3]}` : match[3]) : today.getFullYear();
    const date = new Date(year, Number(match[2]) - 1, Number(match[1]), 12);
    if (date.getMonth() === Number(match[2]) - 1 && date.getDate() === Number(match[1])) return {phrase: match[0], date: localKey(date)};
  }
  return null;
}


export function parseRepeatIntent(text){
 const match=text.match(/(?<![\p{L}\d])(?:ежедневно|еженедельно|каждый\s+день|каждую\s+неделю|кажд(?:ый|ую)\s+(?:понедельник|вторник|среду|четверг|пятницу|субботу|воскресенье))(?![\p{L}\d])/iu);
 return match?match[0]:null;
}
