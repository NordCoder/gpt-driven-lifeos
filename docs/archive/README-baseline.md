# Personal Telegram MCP

Приватный ChatGPT Site для синтетических MCP-экспериментов.

```sh
npm ci
npm run build
npm run validate
```

`worker/index.js` содержит страницу, JSON-RPC endpoint и схемы исходных инструментов.
`worker/diagnostics.js` содержит динамические пробы, WSS handshake и пакетный симулятор.
`scripts/build.sh` собирает Worker ESM с помощью esbuild в `dist/server/index.js`.
`.openai/hosting.json` сохраняет идентификатор существующего Site и возможность MCP.

`batch_probe` принимает 1–10 объектов с `delay_ms` от 0 до 2500 и необязательным
`fail`. Вызов прекращается на первой ошибке. Бюджет одной операции 2 с, всего
пакета 5 с. Временные отметки и случайный маркер isolate предназначены для
сравнения синтетических вызовов. Приватность и установка управляются Sites.

`runtime_probe` проверяет синтетический серверный secret `MCP_SYNTHETIC_PROBE`
и возвращает только булев результат сравнения. WSS-проба обращается к двум
фиксированным официальным адресам Telegram DC 2, последовательно и без отправки
MTProto-пакетов. Подтверждение закрытия включает чистый WebSocket close event.
