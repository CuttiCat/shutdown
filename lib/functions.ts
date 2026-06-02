import type { DeepReadonly } from "@cutticat/types"
import { shutdownDefaults } from "./constants.js"
import type {
  RegisterShutdownOptions,
  RegisteredShutdown,
  OnShutdownCallback,
  RegisterShutdownCallback,
  ShutdownStatus,
  UnregisterShutdownCallback,
  ShutdownOptions,
} from "./types.js"

/**
 * Регистрирует обработчики graceful shutdown для Node.js приложения.
 *
 * Функция регистрирует обработчики для:
 * - Сигналов процесса (SIGINT, SIGTERM, SIGHUP по умолчанию)
 * - Необработанных исключений (uncaughtException)
 * - Необработанных промисов (unhandledRejection)
 *
 * При получении сигнала или ошибки:
 * 1. Вызываются все зарегистрированные callbacks через `onShutdown` в **обратном порядке регистрации** (LIFO), как при раскрутке стека зависимостей
 * 2. Ожидается завершение всех асинхронных операций (с таймаутом)
 * 3. Отменяется регистрация всех обработчиков
 * 4. Процесс завершается с кодом выхода (0 для сигналов, 1 для ошибок)
 *
 * @param options - Опции для настройки shutdown обработчиков.
 * @returns Объект для управления shutdown процессом.
 *
 * @example
 * ```typescript
 * const shutdown = registerShutdown({
 *   onShutdown: async (options) => {
 *     console.log("Shutting down...", options);
 *     // Закрытие соединений, сохранение данных и т.д.
 *   },
 *   logger: console,
 *   timeout: 5000
 * });
 *
 * // Позже можно добавить дополнительные обработчики
 * shutdown.onShutdown(async () => {
 *   await closeDatabase();
 * });
 * ```
 */
export function registerShutdown({
  onShutdown,
  register,
  logger: loggerOrFactory,
  signals = shutdownDefaults.signals,
  timeout = shutdownDefaults.timeout,
  uncaughtException = shutdownDefaults.uncaughtException,
  unhandledRejection = shutdownDefaults.unhandledRejection,
}: DeepReadonly<RegisterShutdownOptions> = {}): RegisteredShutdown {
  // Variables

  /** Слушатели process (сигналы, uncaughtException, unhandledRejection) для последующего удаления при dispose/unregister. */
  const processShutdownEventListeners = new Map<string, (...args: unknown[]) => void>()
  /** Функции отмены, возвращаемые register-колбэками (например, server.close). */
  const unregisterShutdownCallbacks: UnregisterShutdownCallback[] = []
  /** Колбэки, вызываемые при shutdown (onShutdown + register). */
  const onShutdownCallbacks: OnShutdownCallback[] = []

  if (onShutdown) onShutdownCallbacks.push(onShutdown)

  let status: ShutdownStatus = "waiting"

  // Setup

  setupShutdownHandlers()

  // Shutdown object creation

  return {
    get status() {
      return status
    },

    dispose() {
      if (status !== "waiting") return
      unregisterShutdown()
      status = "disposed"
    },

    async shutdown(options: Readonly<ShutdownOptions>): Promise<void> {
      return shutdown(options)
    },

    onShutdown(callback: OnShutdownCallback): void {
      if (status !== "waiting") return
      onShutdownCallbacks.push(callback)
    },

    register(callback: RegisterShutdownCallback): void {
      const unregister = callback?.(shutdown)
      if (unregister) unregisterShutdownCallbacks.push(unregister)
    },
  }

  // Function

  // - Registration

  /**
   * Регистрирует обработчики событий процесса для graceful shutdown.
   * Устанавливает слушатели для сигналов, необработанных исключений и промисов.
   */
  function setupShutdownHandlers() {
    const logger = typeof loggerOrFactory === "function" ? loggerOrFactory() : loggerOrFactory

    logger?.debug("Registering shutdown...")

    const unregister = register?.(shutdown)
    if (unregister) unregisterShutdownCallbacks.push(unregister)

    if (uncaughtException) {
      const listener = (error: unknown) => {
        logger?.error("Uncaught exception:", error)
        shutdown({ by: "error", error })
      }

      process.on("uncaughtException", listener)
      processShutdownEventListeners.set("uncaughtException", listener)
    }

    if (unhandledRejection) {
      const listener = (error: unknown) => {
        logger?.error("Unhandled rejection:", error)
        shutdown({ by: "error", error })
      }

      processShutdownEventListeners.set("unhandledRejection", listener)
      process.on("unhandledRejection", listener)
    }

    for (const signal of signals) {
      const listener = () => shutdown({ by: "signal", signal })
      processShutdownEventListeners.set(signal, listener)
      process.on(signal, listener)
    }

    logger?.debug("Shutdown registered")
  }

  // - Unregistration

  /**
   * Отменяет регистрацию всех shutdown обработчиков.
   * Удаляет все слушатели событий процесса и вызывает функции отмены регистрации.
   */
  function unregisterShutdown() {
    const logger = typeof loggerOrFactory === "function" ? loggerOrFactory() : loggerOrFactory

    logger?.debug("Unregistering shutdown...")

    for (let i = unregisterShutdownCallbacks.length - 1; i >= 0; i--)
      unregisterShutdownCallbacks[i]?.()

    for (const [signal, listener] of processShutdownEventListeners)
      process.removeListener(signal, listener)

    processShutdownEventListeners.clear()

    logger?.debug("Shutdown unregistered")
  }

  // - Shutdown

  /**
   * Выполняет graceful shutdown процесса.
   *
   * Последовательность действий:
   * 1. Проверяет, что shutdown ещё не начат (повторные вызовы игнорируются)
   * 2. Устанавливает статус "shuttingDown"
   * 3. Запускает таймер таймаута (при превышении — принудительный process.exit(1))
   * 4. Вызывает все зарегистрированные callbacks в **обратном порядке регистрации** (LIFO)
   * 5. Отменяет регистрацию обработчиков
   * 6. Завершает процесс с соответствующим кодом выхода (0 для сигналов, 1 для ошибок)
   *
   * При ошибке в callback или срабатывании таймаута процесс завершается с кодом 1.
   * Promise, возвращаемый shutdown(), не разрешается — процесс завершается до этого.
   *
   * @param options - Опции shutdown, описывающие причину завершения.
   */
  async function shutdown(options: Readonly<ShutdownOptions>) {
    if (status !== "waiting") return
    status = "shuttingDown"

    const logger = typeof loggerOrFactory === "function" ? loggerOrFactory() : loggerOrFactory

    if (options.by === "signal") logger?.info(`${options.signal} received. Shutting down...`)
    else logger?.info("Shutting down...")

    const timeoutId = setTimeout(() => {
      logger?.error("Shutdown timed out, forcing exit...")
      process.exit(1)
    }, timeout)

    try {
      for (let i = onShutdownCallbacks.length - 1; i >= 0; i--)
        await onShutdownCallbacks[i]?.(options)

      clearTimeout(timeoutId)
      unregisterShutdown()
      logger?.info("Shutdown completed. Exiting...")
      process.exit(options.by === "signal" ? 0 : 1)
    } catch (error) {
      clearTimeout(timeoutId)
      logger?.error("Shutdown failed:", error)
      logger?.error("Forcing exit...")
      process.exit(1)
    }
  }
}
