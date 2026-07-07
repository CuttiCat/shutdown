/**
 * Default values for shutdown configuration.
 */
export const shutdownDefaults = {
  /** List of signals that shutdown will react to. */
  signals: ["SIGINT", "SIGTERM", "SIGHUP"] as readonly NodeJS.Signals[],
  /** Shutdown timeout in milliseconds. After the timeout, the process is forcefully terminated. */
  timeout: 10_000 as number,
  /** Whether to handle uncaught exceptions (uncaughtException). */
  uncaughtException: true as boolean,
  /** Whether to handle unhandled promise rejections (unhandledRejection). */
  unhandledRejection: true as boolean,
} as const
