import type { DeepWritable, FullyUndefinable, Logger } from "@cutticat/types"
import type { shutdownDefaults } from "./constants.ts"

/**
 * Options for registering shutdown handlers.
 */
export type RegisterShutdownOptions = FullyUndefinable<
  DeepWritable<typeof shutdownDefaults> & {
    /** Callback invoked on shutdown. May be async or sync. */
    onShutdown: OnShutdownCallback
    /** Callback for registering additional shutdown handlers. */
    register: RegisterShutdownCallback
    /** Logger or factory for obtaining a logger. If a function is passed, it is called on each log. */
    logger: Logger | (() => Logger | undefined)
  }
>

/**
 * Options describing the shutdown reason.
 */
export type ShutdownOptions = ShutdownBySignalOptions | ShutdownByErrorOptions

/**
 * Shutdown options for a system signal.
 */
export type ShutdownBySignalOptions = {
  /** Shutdown type — signal. */
  by: "signal"
  /** Signal name (e.g. "SIGINT", "SIGTERM"). */
  signal: string
}

/**
 * Shutdown options for an error.
 */
export type ShutdownByErrorOptions = {
  /** Shutdown type — error. */
  by: "error"
  /** Error that triggered shutdown. */
  error: unknown
}

/**
 * Object returned by registerShutdown for managing the shutdown process.
 */
export type RegisteredShutdown = {
  /** Current shutdown process status. */
  get status(): ShutdownStatus
  /** Unregisters shutdown handlers without performing shutdown. */
  dispose(): void
  /** Same as `dispose()`, so the registration works with `using`. */
  [Symbol.dispose](): void
  /** Initiates the shutdown process with the given options. */
  shutdown(options: Readonly<ShutdownOptions>): Promise<void>
  /** Registers an additional callback to be invoked on shutdown. */
  onShutdown(callback: OnShutdownCallback): void
  /** Registers an additional shutdown handler via callback. */
  register(callback: RegisterShutdownCallback): void
}

/**
 * Shutdown process status.
 *
 * - `waiting` — waiting for shutdown (initial state)
 * - `disposed` — shutdown handlers unregistered via dispose()
 * - `shuttingDown` — shutdown process started
 */
export type ShutdownStatus = "waiting" | "disposed" | "shuttingDown"

/**
 * Callback invoked on shutdown.
 *
 * @param options - Shutdown options describing the termination reason.
 * @returns Promise or void. If a Promise is returned, it is awaited before the process exits.
 */
export type OnShutdownCallback = (options: Readonly<ShutdownOptions>) => Promise<void> | void

/**
 * Callback for registering additional shutdown handlers.
 *
 * @param shutdown - Function to initiate shutdown.
 * @returns Unregister function or undefined.
 */
export type RegisterShutdownCallback = (
  shutdown: ShutdownCallback
) => UnregisterShutdownCallback | undefined

/**
 * Function to initiate the shutdown process.
 *
 * @param options - Shutdown options.
 * @returns Promise that resolves after the shutdown process completes.
 */
export type ShutdownCallback = (options: Readonly<ShutdownOptions>) => Promise<void>

/**
 * Function to unregister a shutdown handler.
 */
export type UnregisterShutdownCallback = () => void
