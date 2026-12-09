// Normalization is for matching only; original input offsets are never rewritten.
export const normalizeWord = (text) => text.toLowerCase().replaceAll('ё', 'е');

const groups = (rows, first = 1) =>
  new Map(rows.flatMap((row, i) => row.split(' ').map((word) => [word, i + first])));

export const weekdays = groups([
  'понедельник понедельника понедельнику понедельником пн monday mon',
  'вторник вторника вторнику вторником вт tuesday tue tues',
  'среда среду среды среде средой ср wednesday wed',
  'четверг четверга четвергу четвергом чт thursday thu thur thurs',
  'пятница пятницу пятницы пятнице пятницей пт friday fri',
  'суббота субботу субботы субботе субботой сб saturday sat',
  'воскресенье воскресенья воскресенью воскресеньем вс sunday sun',
]);

export const months = groups([
  'январь января янв january jan',
  'февраль февраля фев february feb',
  'март марта мар march mar',
  'апрель апреля апр april apr',
  'май мая may',
  'июнь июня июн june jun',
  'июль июля июл july jul',
  'август августа авг august aug',
  'сентябрь сентября сен сент september sep sept',
  'октябрь октября окт october oct',
  'ноябрь ноября ноя november nov',
  'декабрь декабря дек december dec',
]);

export const relativeDays = new Map([
  ['сегодня', 0],
  ['today', 0],
  ['завтра', 1],
  ['tomorrow', 1],
  ['tom', 1],
  ['послезавтра', 2],
  ['day after tomorrow', 2],
  ['вчера', -1],
  ['yesterday', -1],
]);

export const dayParts = new Map([
  ['утром', '09:00'],
  ['morning', '09:00'],
  ['днем', '12:00'],
  ['днём', '12:00'],
  ['полдень', '12:00'],
  ['noon', '12:00'],
  ['afternoon', '12:00'],
  ['вечером', '19:00'],
  ['evening', '19:00'],
  ['ночью', '22:00'],
  ['night', '22:00'],
  ['полночь', '00:00'],
  ['midnight', '00:00'],
]);

export const units = new Map(
  [
    ['day', 'день дня дней сутки day days'],
    ['week', 'неделя неделю недели недель week weeks'],
    ['month', 'месяц месяца месяцев month months'],
    ['year', 'год года лет year years'],
    ['hour', 'час часа часов hour hours hr hrs'],
    ['minute', 'минута минуту минуты минут minute minutes min mins'],
  ].flatMap(([unit, words]) => words.split(' ').map((word) => [word, unit])),
);

// All alternatives come from fixed dictionaries, never user-supplied regex.
export const alternatives = (dictionary) =>
  [...dictionary.keys()].sort((a, b) => b.length - a.length).join('|');
