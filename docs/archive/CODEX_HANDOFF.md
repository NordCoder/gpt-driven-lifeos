# LifeOS · интегрированная React-версия

Опубликованная версия Sites 38, коммит `6a0d8b72a33af263de3044f4ea21835f0656612c`. Папка `dist/` взята из deployment-архива, отправленного при публикации этой версии.

- `lifeos/ui/react-app.jsx` и `react-app.css` — основной интерфейс по адресу `/lifeos`.
- `lifeos/ui/workspace.jsx` и `app.mjs` — расширенные рабочие экраны по адресу `/lifeos/workspace`, включая журнал действий и сохранённые виды.
- `lifeos/ui/http.mjs` — маршрутизация и проверка доступа. `scripts/generate-lifeos-assets.mjs` собирает ресурсы интерфейса для Worker.
- `worker/`, `lifeos/`, `service/`, `.openai/hosting.json` и миграции описывают существующий Worker, API, MCP и схему D1.

Интеграция включает недельную доску, календарь, перенос входящих записей в задачи, учебную таблицу, исправления локальных дат, повтор записи с тем же ключом при неопределённом результате и мобильную прокрутку таблиц.

## Сборка на Node.js 24

```bash
npm ci --ignore-scripts
node scripts/generate-lifeos-assets.mjs
TELEGRAM_ENABLE_PDF=1 npm run build
npm test
npm run test:lifeos:ui:runtime
npm run validate
```

Секреты, содержимое D1, переписки, `node_modules`, история Git и старые журналы тестов не включены. `.env.example` — шаблон.
