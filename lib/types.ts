import type { DeepWritable, FullyUndefinable, Logger } from "@cutticat/types"
import type { shutdownDefaults } from "./constants.js"

/**
 * Опции для регистрации shutdown обработчиков.
 */
export type RegisterShutdownOptions = FullyUndefinable<
  DeepWritable<typeof shutdownDefaults> & {
    /** Callback, вызываемый при shutdown. Может быть асинхронным или синхронным. */
    onShutdown: OnShutdownCallback
    /** Callback для регистрации дополнительных shutdown обработчиков. */
    register: RegisterShutdownCallback
    /** Логгер или фабрика для получения логгера. Если передана функция, она будет вызываться при каждом логировании. */
    logger: Logger | (() => Logger | undefined)
  }
>

/**
 * Опции, описывающие причину shutdown.
 */
export type ShutdownOptions = ShutdownBySignalOptions | ShutdownByErrorOptions

/**
 * Опции shutdown по сигналу от системы.
 */
export type ShutdownBySignalOptions = {
  /** Тип shutdown - по сигналу. */
  by: "signal"
  /** Имя сигнала (например, "SIGINT", "SIGTERM"). */
  signal: string
}

/**
 * Опции shutdown по ошибке.
 */
export type ShutdownByErrorOptions = {
  /** Тип shutdown - по ошибке. */
  by: "error"
  /** Ошибка, вызвавшая shutdown. */
  error: unknown
}

/**
 * Объект, возвращаемый функцией registerShutdown для управления shutdown процессом.
 */
export type RegisteredShutdown = {
  /** Текущий статус shutdown процесса. */
  get status(): ShutdownStatus
  /** Отменяет регистрацию shutdown обработчиков без выполнения shutdown. */
  dispose(): void
  /** Инициирует shutdown процесс с указанными опциями. */
  shutdown(options: Readonly<ShutdownOptions>): Promise<void>
  /** Регистрирует дополнительный callback, который будет вызван при shutdown. */
  onShutdown(callback: OnShutdownCallback): void
  /** Регистрирует дополнительный shutdown обработчик через callback. */
  register(callback: RegisterShutdownCallback): void
}

/**
 * Статус shutdown процесса.
 *
 * - `waiting` — ожидание shutdown (начальное состояние)
 * - `disposed` — shutdown обработчики отменены через dispose()
 * - `shuttingDown` — процесс shutdown начат
 */
export type ShutdownStatus = "waiting" | "disposed" | "shuttingDown"

/**
 * Callback, вызываемый при shutdown.
 *
 * @param options - Опции shutdown, описывающие причину завершения.
 * @returns Promise или void. Если возвращается Promise, он будет ожидаться перед завершением процесса.
 */
export type OnShutdownCallback = (options: Readonly<ShutdownOptions>) => Promise<void> | void

/**
 * Callback для регистрации дополнительных shutdown обработчиков.
 *
 * @param shutdown - Функция для инициирования shutdown.
 * @returns Функция для отмены регистрации или undefined.
 */
export type RegisterShutdownCallback = (
  shutdown: ShutdownCallback
) => UnregisterShutdownCallback | undefined

/**
 * Функция для инициирования shutdown процесса.
 *
 * @param options - Опции shutdown.
 * @returns Promise, который разрешается после завершения shutdown процесса.
 */
export type ShutdownCallback = (options: Readonly<ShutdownOptions>) => Promise<void>

/**
 * Функция для отмены регистрации shutdown обработчика.
 */
export type UnregisterShutdownCallback = () => void
