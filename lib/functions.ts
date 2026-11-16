import type { DeepReadonly } from "@cutticat/types"
import { shutdownDefaults } from "./constants.ts"
import type {
  RegisterShutdownOptions,
  RegisteredShutdown,
  OnShutdownCallback,
  RegisterShutdownCallback,
  ShutdownStatus,
  UnregisterShutdownCallback,
  ShutdownOptions,
} from "./types.ts"

/**
 * Registers graceful shutdown handlers for a Node.js application.
 *
 * The function registers handlers for:
 * - Process signals (SIGINT, SIGTERM, SIGHUP by default)
 * - Uncaught exceptions (uncaughtException)
 * - Unhandled promise rejections (unhandledRejection)
 *
 * When a signal or error is received:
 * 1. All registered callbacks via `onShutdown` are invoked in **reverse registration order** (LIFO), like unwinding a dependency stack
 * 2. All async operations are awaited (with a timeout)
 * 3. All handlers are unregistered
 * 4. The process exits with the appropriate exit code (0 for signals, 1 for errors)
 *
 * @param options - Options for configuring shutdown handlers.
 * @returns Object for managing the shutdown process.
 *
 * @example
 * ```typescript
 * const shutdown = registerShutdown({
 *   onShutdown: async (options) => {
 *     console.log("Shutting down...", options);
 *     // Close connections, persist data, etc.
 *   },
 *   logger: console,
 *   timeout: 5000
 * });
 *
 * // Additional handlers can be added later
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

  /** process listeners (signals, uncaughtException, unhandledRejection) for removal on dispose/unregister. */
  const processShutdownEventListeners = new Map<string, (...args: unknown[]) => void>()
  /** Unregister functions returned by register callbacks (e.g. server.close). */
  const unregisterShutdownCallbacks: UnregisterShutdownCallback[] = []
  /** Callbacks invoked on shutdown (onShutdown + register). */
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

    dispose,

    [Symbol.dispose]: dispose,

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
   * Unregisters shutdown handlers without performing shutdown.
   * Does nothing once shutdown has started or the handlers are already disposed.
   */
  function dispose() {
    if (status !== "waiting") return
    unregisterShutdown()
    status = "disposed"
  }

  /**
   * Registers process event handlers for graceful shutdown.
   * Sets up listeners for signals, uncaught exceptions, and unhandled rejections.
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
   * Unregisters all shutdown handlers.
   * Removes all process event listeners and invokes unregister functions.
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
   * Performs graceful process shutdown.
   *
   * Sequence of actions:
   * 1. Verifies shutdown has not started yet (repeated calls are ignored)
   * 2. Sets status to "shuttingDown"
   * 3. Starts the timeout timer (on expiry — forceful process.exit(1))
   * 4. Invokes all registered callbacks in **reverse registration order** (LIFO)
   * 5. Unregisters handlers
   * 6. Exits the process with the appropriate exit code (0 for signals, 1 for errors)
   *
   * On callback error or timeout, the process exits with code 1.
   * The Promise returned by shutdown() does not resolve — the process exits before that.
   *
   * @param options - Shutdown options describing the termination reason.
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
