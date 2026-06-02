# @cutticat/shutdown

Библиотека для регистрации graceful shutdown обработчиков в Node.js приложениях CuttiCat.

## Содержание

- [Обзор](#обзор)
- [Установка](#установка)
- [Быстрый старт](#быстрый-старт)
- [API](#api)
- [Документация](#документация)
- [Важно](#важно)
- [Требования](#требования)

## Обзор

Библиотека регистрирует обработчики для:

- **Сигналов процесса** (SIGINT, SIGTERM, SIGHUP по умолчанию)
- **Необработанных исключений** (uncaughtException)
- **Необработанных промисов** (unhandledRejection)

При получении сигнала или ошибки вызываются зарегистрированные callbacks, ожидается их завершение (с таймаутом), затем процесс завершается с соответствующим кодом выхода.

## Установка

```bash
pnpm i @cutticat/shutdown
```

## Быстрый старт

```typescript
import { registerShutdown } from "@cutticat/shutdown"

const shutdown = registerShutdown({
  onShutdown: async (options) => {
    console.log("Shutting down...", options)
    await closeDatabase()
    await closeRedis()
  },
  logger: console,
  timeout: 5000,
})

// Добавить дополнительные обработчики
shutdown.onShutdown(async () => {
  await flushLogs()
})
```

## API

### `registerShutdown(options)`

Регистрирует graceful shutdown обработчики. Возвращает объект `RegisteredShutdown`.

**Опции:**

- `onShutdown` — callback, вызываемый при shutdown (может быть асинхронным)
- `register` — callback для регистрации дополнительных обработчиков (например, для HTTP-сервера)
- `logger` — логгер или фабрика логгера
- `signals` — список сигналов (по умолчанию `["SIGINT", "SIGTERM", "SIGHUP"]`)
- `timeout` — таймаут в мс (по умолчанию 10000)
- `uncaughtException` — обрабатывать uncaughtException (по умолчанию true)
- `unhandledRejection` — обрабатывать unhandledRejection (по умолчанию true)

### `RegisteredShutdown`

- `status` — текущий статус (`waiting` | `disposed` | `shuttingDown`)
- `dispose()` — отменяет регистрацию без выполнения shutdown
- `shutdown(options)` — инициирует shutdown
- `onShutdown(callback)` — добавляет callback
- `register(callback)` — регистрирует обработчик (получает функцию shutdown)

### `shutdownDefaults`

Значения по умолчанию для опций.

## Документация

Подробная документация:

- [Структура проекта](documents/STRUCTURE.md)
- [Скрипты](documents/SCRIPTS.md)
- [Руководство по стилю](documents/STYLE_GUIDE.md)

Полная документация API доступна в JSDoc-комментариях.

## Важно

Рекомендуется вызывать `registerShutdown()` **один раз** на процесс. Множественные вызовы создают несколько наборов обработчиков для одних и тех же событий; повторные shutdown при этом игнорируются, но слушатели остаются до вызова `dispose()`.

Колбэки `onShutdown` вызываются в **обратном порядке регистрации** (LIFO): сначала то, что зарегистрировано последним (например, закрытие HTTP-сервера), затем более ранние (пул БД и т.д.). Функции отмены из `register()` при `dispose()` / завершении shutdown также выполняются в обратном порядке.

## Требования

- Node.js >= 22.0.0
- pnpm >= 10.17.0
- TypeScript >= 5.9.0
