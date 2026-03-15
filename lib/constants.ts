/**
 * Значения по умолчанию для настройки shutdown.
 */
export const shutdownDefaults = {
  /** Список сигналов, на которые будет реагировать shutdown. */
  signals: ["SIGINT", "SIGTERM", "SIGHUP"] as readonly NodeJS.Signals[],
  /** Таймаут завершения работы в миллисекундах. По истечении таймаута процесс будет принудительно завершен. */
  timeout: 10_000 as number,
  /** Обрабатывать ли необработанные исключения (uncaughtException). */
  uncaughtException: true as boolean,
  /** Обрабатывать ли необработанные промисы (unhandledRejection). */
  unhandledRejection: true as boolean,
} as const
