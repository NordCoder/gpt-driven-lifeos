// Data-only built-in views. No seed records, network access, or side effects.
export const openTasks = [
  { field: 'data.status', op: 'neq', value: 'done' },
  { field: 'data.status', op: 'neq', value: 'cancelled' },
];
const eq = (field, value) => ({ field, op: 'eq', value });
const relative = (field, op) => ({ field, op });
const asc = (field) => ({ field, direction: 'asc' }),
  desc = (field) => ({ field, direction: 'desc' });
const col = (field, label, format) => ({ field, label, ...(format ? { format } : {}) });
const b = (key, type, title, kind, extra = {}) => ({
  key,
  type,
  title,
  span: 2,
  source: { kind },
  ...extra,
});
const note = (key, title, text) => ({ key, type: 'text', title, span: 2, text });
const taskCols = [
  col('title', 'Задача'),
  col('data.status', 'Статус', 'badge'),
  col('data.priority', 'Приоритет', 'badge'),
  col('data.due_date', 'Дедлайн'),
  col('data.estimate_minutes', 'Минуты'),
];
export const SUBJECT_FIELDS = [
  { key: 'points', label: 'Баллы', type: 'number' },
  { key: 'maximum', label: 'Максимум', type: 'number' },
  { key: 'state', label: 'Статус', type: 'status', options: ['Не начато', 'В процессе', 'Закрыт'] },
  { key: 'deadline', label: 'Ближайший дедлайн', type: 'date' },
  { key: 'teacher', label: 'Преподаватель', type: 'text' },
  { key: 'material', label: 'Материалы', type: 'url' },
];
export const PRESETS = {
  today: { title: 'Сегодня', icon: '◉', description: '' },
  week: { title: 'Неделя', icon: '▦', description: '' },
  projects: { title: 'Проекты', icon: '◇', description: '' },
  goals: { title: 'Цели', icon: '◎', description: '' },
  routines: {
    title: 'Рутины',
    icon: '↻',
    description:
      'Повторяющиеся процессы и следующие даты. Экземпляры создаёт GPT по утверждённому расписанию; Site сам не запускает рутины.',
  },
  study: { title: 'Учёба', icon: '▤', description: '' },
  finance: { title: 'Финансы', icon: '₽', description: '' },
  journal: { title: 'Дневник', icon: '▧', description: '' },
  reviews: { title: 'Обзоры', icon: '◷', description: '' },
  inbox: { title: 'Входящие', icon: '↓', description: '' },
  automations: {
    title: 'Автоматизации',
    icon: '↻',
    description: 'Журнал запусков GPT. Это сохранённые результаты, а не статус расписаний ChatGPT.',
  },
  integrations: {
    title: 'Контекст и интеграции',
    icon: '↔',
    description:
      'Реестр Markdown-документов, ссылки на источники, проверенные состояния и операции. Внешние действия выполняет GPT, не сайт.',
  },
};
export function presetLayout(name, { currency = 'RUB', collection = null } = {}) {
  switch (name) {
    case 'today':
      return [
        b('today_tasks', 'list', 'Задачи на сегодня', 'Task', { filters: openTasks }),
        b('overdue', 'list', 'Просроченные задачи', 'Task', {
          filters: [...openTasks, relative('data.due_date', 'before_today')],
          sort: asc('data.due_date'),
        }),
      ];
    case 'week':
      return [];
    case 'goals':
      return [b('goal_progress', 'list', 'Цели', 'Goal', { sort: asc('title') })];
    case 'projects':
      return [
        b('areas', 'table', 'Зоны', 'Area', {
          columns: [
            col('title', 'Зона'),
            col('data.status', 'Статус', 'badge'),
            col('data.description', 'Описание'),
          ],
        }),
        b('goals', 'table', 'Цели', 'Goal', {
          columns: [
            col('title', 'Цель'),
            col('data.status', 'Статус', 'badge'),
            col('data.progress', 'Прогресс', 'progress'),
            col('data.target_date', 'Срок'),
          ],
        }),
        b('projects', 'table', 'Проекты', 'Project', {
          columns: [
            col('title', 'Проект'),
            col('data.status', 'Статус', 'badge'),
            col('data.progress', 'Прогресс', 'progress'),
            col('data.target_date', 'Срок'),
          ],
        }),
        b('board', 'board', 'Проекты по статусу', 'Project', { group_by: 'data.status' }),
        b('actions', 'table', 'Открытые задачи', 'Task', {
          filters: openTasks,
          sort: asc('data.due_date'),
          columns: taskCols,
        }),
      ];
    case 'routines':
      return [
        b('active', 'cards', 'Активные рутины', 'Routine', {
          span: 1,
          filters: [eq('data.status', 'active')],
        }),
        b('due', 'cards', 'Рутины сегодня', 'Routine', {
          span: 1,
          filters: [eq('data.status', 'active'), relative('data.next_date', 'today')],
        }),
        b('all', 'table', 'Все рутины', 'Routine', {
          sort: asc('data.next_date'),
          columns: [
            col('title', 'Рутина'),
            col('data.status', 'Статус', 'badge'),
            col('data.cadence', 'Периодичность'),
            col('data.next_date', 'Следующая дата'),
          ],
        }),
        b('calendar', 'calendar', 'Следующие даты', 'Routine', {
          date_field: 'data.next_date',
          filters: [eq('data.status', 'active')],
        }),
      ];
    case 'finance': {
      if (!/^[A-Z]{3}$/.test(currency)) throw Error('Invalid currency');
      const currencyFilter = eq('data.currency', currency),
        month = [currencyFilter, relative('data.date', 'this_month')],
        sum = { aggregation: 'sum', value_field: 'data.amount_minor', filters: month };
      const moneyCols = [
        col('title', 'Запись'),
        col('data.date', 'Дата'),
        col('data.amount_minor', 'Сумма', 'money'),
        col('data.currency', 'Валюта'),
        col('data.category', 'Категория'),
      ];
      return [
        b('expenses', 'cards', 'Расходы за месяц', 'Expense', { span: 1, ...sum }),
        b('income', 'cards', 'Доходы за месяц', 'Income', { span: 1, ...sum }),
        b('categories', 'chart', 'Расходы по категориям', 'Expense', {
          ...sum,
          group_by: 'data.category',
          chart_type: 'bar',
        }),
        b('trend', 'chart', 'Расходы по дням', 'Expense', {
          ...sum,
          date_field: 'data.date',
          chart_type: 'line',
        }),
        b('expense_list', 'table', 'Все расходы · ' + currency, 'Expense', {
          filters: [currencyFilter],
          sort: desc('data.date'),
          columns: moneyCols,
        }),
        b('income_list', 'table', 'Все доходы · ' + currency, 'Income', {
          filters: [currencyFilter],
          sort: desc('data.date'),
          columns: moneyCols,
        }),
      ];
    }
    case 'journal':
      return [
        b('entries', 'table', 'Записи дневника', 'JournalEntry', {
          sort: desc('data.date'),
          columns: [col('data.date', 'Дата'), col('title', 'Название'), col('data.body', 'Текст')],
        }),
        b('decisions', 'table', 'Решения', 'Decision', {
          sort: desc('data.date'),
          columns: [
            col('data.date', 'Дата'),
            col('title', 'Решение'),
            col('data.status', 'Статус', 'badge'),
          ],
        }),
      ];
    case 'reviews':
      return [
        b('reviews', 'table', 'Обзоры периодов', 'Review', {
          sort: desc('data.period_end'),
          columns: [
            col('title', 'Обзор'),
            col('data.period', 'Период'),
            col('data.period_start', 'Начало'),
            col('data.period_end', 'Конец'),
          ],
        }),
        b('decisions', 'table', 'Решения', 'Decision', {
          sort: desc('data.date'),
          columns: [
            col('title', 'Решение'),
            col('data.date', 'Дата'),
            col('data.status', 'Статус', 'badge'),
          ],
        }),
        b('metrics', 'table', 'Измерения', 'Metric', {
          sort: desc('data.date'),
          columns: [
            col('title', 'Показатель'),
            col('data.date', 'Дата'),
            col('data.value', 'Значение'),
            col('data.unit', 'Единица'),
          ],
        }),
      ];
    case 'inbox':
      return [
        b('pending', 'list', 'К разбору', 'Capture', {
          filters: [{ field: 'data.status', op: 'neq', value: 'processed' }],
          sort: desc('created_at'),
        }),
      ];
    case 'automations':
      return [
        note(
          'schedule',
          'Расписания и полномочия',
          'Расписания создаются в ChatGPT после отдельного подтверждения владельца. Site не запускает GPT и не проверяет наличие расписаний. Запись running означает незакрытый запуск; его нельзя автоматически повторять. Состояния partial и blocked требуют проверки покрытия.',
        ),
        b('running', 'table', 'Незавершённые запуски', 'AutomationRun', {
          filters: [eq('data.status', 'running')],
          columns: [
            col('title', 'Запуск'),
            col('data.workflow', 'Сценарий'),
            col('data.slot', 'Период'),
            col('data.scope', 'Область'),
            col('created_at', 'Начало'),
            col('data.status', 'Статус', 'badge'),
          ],
        }),
        b('attention', 'table', 'Требуют внимания', 'AutomationRun', {
          filters: [
            { field: 'data.status', op: 'neq', value: 'succeeded' },
            { field: 'data.status', op: 'neq', value: 'running' },
          ],
          sort: desc('created_at'),
          columns: [
            col('title', 'Запуск'),
            col('data.status', 'Статус', 'badge'),
            col('data.slot', 'Период'),
            col('data.summary', 'Результат'),
          ],
        }),
        b('runs', 'table', 'История запусков', 'AutomationRun', {
          sort: desc('created_at'),
          columns: [
            col('title', 'Запуск'),
            col('data.workflow', 'Сценарий'),
            col('data.slot', 'Период'),
            col('data.scope', 'Область'),
            col('data.status', 'Статус', 'badge'),
            col('data.finished_at', 'Завершён'),
            col('data.summary', 'Результат'),
          ],
        }),
      ];
    case 'integrations':
      return [
        note(
          'policy',
          'Источники истины',
          'Markdown и файлы остаются в Google Drive. LifeOS хранит задачи, планы, факты и ссылки. Telegram и Gmail — источники только для чтения. Todoist — проекция задач дня; календарь — внешний источник импортированных событий. Статусы ниже — зафиксированные наблюдения, а не live-проверки.',
        ),
        b('context', 'table', 'Markdown-контекст', 'ContextDocument', {
          columns: [
            col('title', 'Документ'),
            col('data.role', 'Роль'),
            col('data.status', 'Статус', 'badge'),
            col('data.drive_file_id', 'Drive ID'),
            col('data.url', 'Ссылка'),
            col('data.verified_at', 'Проверено'),
          ],
        }),
        b('states', 'table', 'Состояние источников', 'IntegrationState', {
          columns: [
            col('title', 'Поток'),
            col('data.provider', 'Источник'),
            col('data.stream', 'Поток ID'),
            col('data.status', 'Состояние', 'badge'),
            col('data.checked_at', 'Проверено'),
            col('data.last_success_at', 'Последний успех'),
          ],
        }),
        b('pending', 'table', 'Незавершённые внешние операции', 'IntegrationOperation', {
          filters: [
            { field: 'data.status', op: 'neq', value: 'confirmed' },
            { field: 'data.status', op: 'neq', value: 'failed' },
            { field: 'data.status', op: 'neq', value: 'cancelled' },
          ],
          columns: [
            col('title', 'Операция'),
            col('data.provider', 'Источник'),
            col('data.action', 'Действие'),
            col('data.status', 'Статус', 'badge'),
            col('data.target_id', 'Запись LifeOS'),
          ],
        }),
        b('refs', 'table', 'Внешние ссылки', 'ExternalReference', {
          columns: [
            col('title', 'Источник'),
            col('data.provider', 'Система'),
            col('data.role', 'Роль'),
            col('data.status', 'Статус', 'badge'),
            col('data.target_id', 'Запись LifeOS'),
            col('data.url', 'Ссылка'),
            col('data.observed_at', 'Наблюдалось'),
          ],
        }),
        b('receipts', 'table', 'История внешних операций', 'IntegrationOperation', {
          sort: desc('updated_at'),
          columns: [
            col('title', 'Операция'),
            col('data.provider', 'Источник'),
            col('data.status', 'Статус', 'badge'),
            col('data.external_key', 'Внешний ID'),
            col('data.observed_at', 'Наблюдалось'),
          ],
        }),
      ];
    case 'study': {
      if (!collection)
        return [
          note(
            'choose',
            'Учебная таблица',
            'Выберите существующую коллекцию или создайте пустую таблицу предметов. Данные не заполняются автоматически.',
          ),
        ];
      if (collection.kind !== 'Collection' || collection.archived_at)
        throw Error('Invalid collection');
      const fields = collection.data.fields,
        has = (key, type) => fields.some((f) => f.key === key && f.type === type),
        source = { kind: 'CollectionRecord', collection_id: collection.id };
      const ratio = has('points', 'number') && has('maximum', 'number');
      const columns = [
        col('title', 'Предмет'),
        ...fields.map((f) =>
          col(
            'data.' + f.key,
            f.label,
            ['status', 'select'].includes(f.type) ? 'badge' : undefined,
          ),
        ),
      ];
      if (ratio && columns.length < 41)
        columns.splice(3, 0, col('calc.ratio', 'Прогресс', 'progress'));
      const layout = [
        b('subjects', 'table', collection.title, 'CollectionRecord', {
          source,
          columns,
          ...(ratio
            ? {
                formulas: [
                  {
                    key: 'ratio',
                    label: 'Прогресс',
                    op: 'percent',
                    left: 'data.points',
                    right: 'data.maximum',
                  },
                ],
              }
            : {}),
        }),
      ];
      if (ratio)
        layout.push(
          b('progress', 'chart', 'Средний прогресс по названию (%)', 'CollectionRecord', {
            source,
            group_by: 'title',
            aggregation: 'avg',
            value_field: 'calc.ratio',
            chart_type: 'bar',
            formulas: [
              {
                key: 'ratio',
                label: 'Прогресс',
                op: 'percent',
                left: 'data.points',
                right: 'data.maximum',
              },
            ],
          }),
        );
      if (has('deadline', 'date'))
        layout.push(
          b('deadlines', 'calendar', 'Дедлайны предметов', 'CollectionRecord', {
            source,
            date_field: 'data.deadline',
          }),
        );
      if (collection.area_id)
        layout.push(
          b('tasks', 'list', 'Задачи зоны', 'Task', {
            source: { kind: 'Task', area_id: collection.area_id },
            filters: openTasks,
            sort: asc('data.due_date'),
          }),
        );
      return layout;
    }
    default:
      throw Error('Unknown preset');
  }
}
