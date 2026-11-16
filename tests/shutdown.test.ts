import { test } from "node:test"
import assert from "node:assert"
import type { Logger } from "@cutticat/types"
import { registerShutdown, shutdownDefaults } from "#/index.ts"
import type { ShutdownOptions } from "#/index.ts"

// Mock logger for tests (winston Logger has chaining, use type assertion)
const createMockLogger = (): Logger =>
  ({
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {},
  }) as unknown as Logger

// Preserve original process methods
const originalExit = process.exit
const originalOn = process.on.bind(process)
const originalRemoveListener = process.removeListener.bind(process)

// Restore process after each test
test.beforeEach(() => {
  process.exit = originalExit
  process.on = originalOn
  process.removeListener = originalRemoveListener
})

test("registerShutdown returns RegisteredShutdown object", () => {
  const shutdown = registerShutdown({
    logger: createMockLogger(),
  })

  assert.ok(shutdown)
  assert.strictEqual(typeof shutdown.status, "string")
  assert.strictEqual(typeof shutdown.dispose, "function")
  assert.strictEqual(typeof shutdown.shutdown, "function")
  assert.strictEqual(typeof shutdown.onShutdown, "function")
  assert.strictEqual(typeof shutdown.register, "function")
})

test("registerShutdown: initial status is waiting", () => {
  const shutdown = registerShutdown({
    logger: createMockLogger(),
  })

  assert.strictEqual(shutdown.status, "waiting")
})

test("registerShutdown uses default values", () => {
  const shutdown = registerShutdown({})

  assert.strictEqual(shutdown.status, "waiting")
  // Verify handlers are registered (via dispose)
  shutdown.dispose()
  assert.strictEqual(shutdown.status, "disposed")
})

test("dispose changes status to disposed", () => {
  const shutdown = registerShutdown({
    logger: createMockLogger(),
  })

  assert.strictEqual(shutdown.status, "waiting")
  shutdown.dispose()
  assert.strictEqual(shutdown.status, "disposed")

  let scoped: ReturnType<typeof registerShutdown> | undefined
  {
    using registered = registerShutdown({ logger: createMockLogger() })
    scoped = registered
    assert.strictEqual(scoped.status, "waiting")
  }
  assert.strictEqual(scoped.status, "disposed")
})

test("dispose can only be called when status is waiting", () => {
  const shutdown = registerShutdown({
    logger: createMockLogger(),
  })

  shutdown.dispose()
  assert.strictEqual(shutdown.status, "disposed")

  // Repeated call must not change status
  shutdown.dispose()
  assert.strictEqual(shutdown.status, "disposed")
  shutdown[Symbol.dispose]()
  assert.strictEqual(shutdown.status, "disposed")
})

test("onShutdown adds callback", async () => {
  let callbackCalled = false
  const shutdown = registerShutdown({
    logger: createMockLogger(),
  })

  shutdown.onShutdown(() => {
    callbackCalled = true
  })

  // Mock process.exit to avoid terminating the process
  let exitCode: number | undefined
  process.exit = ((code?: number) => {
    exitCode = code
  }) as typeof process.exit

  await shutdown.shutdown({ by: "signal", signal: "SIGTERM" })

  assert.strictEqual(callbackCalled, true)
  assert.strictEqual(exitCode, 0)
})

test("onShutdown can only be called when status is waiting", async () => {
  const shutdown = registerShutdown({
    logger: createMockLogger(),
  })

  shutdown.dispose()

  let callbackCalled = false
  shutdown.onShutdown(() => {
    callbackCalled = true
  })

  process.exit = (() => {}) as typeof process.exit
  await shutdown.shutdown({ by: "signal", signal: "SIGTERM" })

  assert.strictEqual(callbackCalled, false)
})

test("onShutdown: callbacks are invoked in reverse registration order (LIFO)", async () => {
  const callOrder: number[] = []
  const shutdown = registerShutdown({
    logger: createMockLogger(),
  })

  shutdown.onShutdown(async () => {
    callOrder.push(1)
  })
  shutdown.onShutdown(async () => {
    callOrder.push(2)
  })
  shutdown.onShutdown(async () => {
    callOrder.push(3)
  })

  process.exit = (() => {}) as typeof process.exit

  await shutdown.shutdown({ by: "signal", signal: "SIGTERM" })

  assert.deepStrictEqual(callOrder, [3, 2, 1])
})

test("onShutdown supports async callbacks", async () => {
  let callbackCompleted = false
  const shutdown = registerShutdown({
    logger: createMockLogger(),
  })

  shutdown.onShutdown(async () => {
    await new Promise(resolve => setTimeout(resolve, 10))
    callbackCompleted = true
  })

  process.exit = (() => {}) as typeof process.exit

  await shutdown.shutdown({ by: "signal", signal: "SIGTERM" })

  assert.strictEqual(callbackCompleted, true)
})

test("onShutdown supports sync callbacks", async () => {
  let callbackCalled = false
  const shutdown = registerShutdown({
    logger: createMockLogger(),
  })

  shutdown.onShutdown(() => {
    callbackCalled = true
  })

  process.exit = (() => {}) as typeof process.exit

  await shutdown.shutdown({ by: "signal", signal: "SIGTERM" })

  assert.strictEqual(callbackCalled, true)
})

test("shutdown with signal options", async () => {
  let receivedOptions: ShutdownOptions | undefined
  const shutdown = registerShutdown({
    logger: createMockLogger(),
    onShutdown: options => {
      receivedOptions = options
    },
  })

  let exitCode: number | undefined
  process.exit = ((code?: number) => {
    exitCode = code
  }) as typeof process.exit

  await shutdown.shutdown({ by: "signal", signal: "SIGINT" })

  assert.ok(receivedOptions)
  assert.strictEqual(receivedOptions?.by, "signal")
  assert.strictEqual(receivedOptions?.signal, "SIGINT")
  assert.strictEqual(exitCode, 0)
})

test("shutdown with error options", async () => {
  const testError = new Error("Test error")
  let receivedOptions: ShutdownOptions | undefined
  const shutdown = registerShutdown({
    logger: createMockLogger(),
    onShutdown: options => {
      receivedOptions = options
    },
  })

  let exitCode: number | undefined
  process.exit = ((code?: number) => {
    exitCode = code
  }) as typeof process.exit

  await shutdown.shutdown({ by: "error", error: testError })

  assert.ok(receivedOptions)
  assert.strictEqual(receivedOptions?.by, "error")
  assert.strictEqual(receivedOptions?.error, testError)
  assert.strictEqual(exitCode, 1)
})

test("shutdown can only be called once", async () => {
  let callbackCallCount = 0
  const shutdown = registerShutdown({
    logger: createMockLogger(),
    onShutdown: () => {
      callbackCallCount++
    },
  })

  process.exit = (() => {}) as typeof process.exit

  await shutdown.shutdown({ by: "signal", signal: "SIGTERM" })
  await shutdown.shutdown({ by: "signal", signal: "SIGTERM" })

  // Callback must be invoked only once
  assert.strictEqual(callbackCallCount, 1)
})

test("shutdown: status changes to shuttingDown", async () => {
  const shutdown = registerShutdown({
    logger: createMockLogger(),
  })

  process.exit = (() => {}) as typeof process.exit

  const shutdownPromise = shutdown.shutdown({ by: "signal", signal: "SIGTERM" })
  await shutdownPromise

  assert.strictEqual(shutdown.status, "shuttingDown")
})

test("register: callback receives shutdown function", () => {
  let receivedShutdown: ((options: ShutdownOptions) => Promise<void>) | undefined

  registerShutdown({
    logger: createMockLogger(),
    register: shutdownFn => {
      receivedShutdown = shutdownFn
      return undefined
    },
  })

  assert.ok(receivedShutdown)
  assert.strictEqual(typeof receivedShutdown, "function")
})

test("register: callback can return unregister function", () => {
  let unregisterCalled = false
  const shutdown = registerShutdown({
    logger: createMockLogger(),
    register: () => {
      return () => {
        unregisterCalled = true
      }
    },
  })

  shutdown.dispose()

  assert.strictEqual(unregisterCalled, true)
})

test("register can be called multiple times", () => {
  const unregisterCallbacks: Array<() => void> = []
  const shutdown = registerShutdown({
    logger: createMockLogger(),
  })

  shutdown.register(() => {
    return () => {
      unregisterCallbacks.push(() => {})
    }
  })

  shutdown.register(() => {
    return () => {
      unregisterCallbacks.push(() => {})
    }
  })

  shutdown.dispose()

  assert.strictEqual(unregisterCallbacks.length, 2)
})

test("logger is called on shutdown", async () => {
  const logMessages: string[] = []
  const logger = {
    debug: (msg: string) => logMessages.push(`debug: ${msg}`),
    info: (msg: string) => logMessages.push(`info: ${msg}`),
    warn: (msg: string) => logMessages.push(`warn: ${msg}`),
    error: (msg: string) => logMessages.push(`error: ${msg}`),
  } as unknown as Logger

  const shutdown = registerShutdown({
    logger,
  })

  process.exit = (() => {}) as typeof process.exit

  await shutdown.shutdown({ by: "signal", signal: "SIGTERM" })

  assert.ok(logMessages.length > 0)
  assert.ok(logMessages.some(msg => msg.includes("SIGTERM")))
})

test("logger factory is called when logger is a function", async () => {
  let factoryCalled = false
  const logger: Logger = createMockLogger()

  const shutdown = registerShutdown({
    logger: () => {
      factoryCalled = true
      return logger
    },
  })

  process.exit = (() => {}) as typeof process.exit

  await shutdown.shutdown({ by: "signal", signal: "SIGTERM" })

  assert.strictEqual(factoryCalled, true)
})

test("custom signals can be specified", () => {
  const registeredSignals: string[] = []
  const originalOn = process.on.bind(process)

  process.on = ((event: string, listener: () => void) => {
    if (event.startsWith("SIG")) {
      registeredSignals.push(event)
    }
    return originalOn(event, listener)
  }) as typeof process.on

  registerShutdown({
    logger: createMockLogger(),
    signals: ["SIGUSR1", "SIGUSR2"],
  })

  assert.ok(registeredSignals.includes("SIGUSR1"))
  assert.ok(registeredSignals.includes("SIGUSR2"))
})

test("uncaughtException can be disabled", () => {
  let uncaughtExceptionRegistered = false
  const originalOn = process.on.bind(process)

  process.on = ((event: string) => {
    if (event === "uncaughtException") {
      uncaughtExceptionRegistered = true
    }
    return originalOn(event, () => {})
  }) as typeof process.on

  registerShutdown({
    logger: createMockLogger(),
    uncaughtException: false,
  })

  assert.strictEqual(uncaughtExceptionRegistered, false)
})

test("unhandledRejection can be disabled", () => {
  let unhandledRejectionRegistered = false
  const originalOn = process.on.bind(process)

  process.on = ((event: string) => {
    if (event === "unhandledRejection") {
      unhandledRejectionRegistered = true
    }
    return originalOn(event, () => {})
  }) as typeof process.on

  registerShutdown({
    logger: createMockLogger(),
    unhandledRejection: false,
  })

  assert.strictEqual(unhandledRejectionRegistered, false)
})

test("shutdownDefaults has correct values", () => {
  assert.deepStrictEqual(shutdownDefaults.signals, ["SIGINT", "SIGTERM", "SIGHUP"])
  assert.strictEqual(shutdownDefaults.timeout, 10_000)
  assert.strictEqual(shutdownDefaults.uncaughtException, true)
  assert.strictEqual(shutdownDefaults.unhandledRejection, true)
})

test("onShutdown callback receives correct options", async () => {
  let receivedOptions: ShutdownOptions | undefined
  const shutdown = registerShutdown({
    logger: createMockLogger(),
    onShutdown: options => {
      receivedOptions = options
    },
  })

  process.exit = (() => {}) as typeof process.exit

  await shutdown.shutdown({ by: "signal", signal: "SIGTERM" })

  assert.ok(receivedOptions)
  assert.strictEqual(receivedOptions?.by, "signal")
  assert.strictEqual(receivedOptions?.signal, "SIGTERM")
})

test("shutdown after dispose does not invoke callbacks", async () => {
  let callbackCalled = false
  const shutdown = registerShutdown({
    logger: createMockLogger(),
    onShutdown: () => {
      callbackCalled = true
    },
  })

  shutdown.dispose()
  process.exit = (() => {}) as typeof process.exit

  await shutdown.shutdown({ by: "signal", signal: "SIGTERM" })

  assert.strictEqual(callbackCalled, false)
})

test("error in onShutdown callback exits process with code 1", async () => {
  let exitCode: number | undefined
  process.exit = ((code?: number) => {
    exitCode = code
  }) as typeof process.exit

  const shutdown = registerShutdown({
    logger: createMockLogger(),
    onShutdown: () => {
      throw new Error("Shutdown failed")
    },
  })

  await shutdown.shutdown({ by: "signal", signal: "SIGTERM" })

  assert.strictEqual(exitCode, 1)
})

test("shutdown on timeout exits process with code 1", async () => {
  let exitCode: number | undefined
  process.exit = ((code?: number) => {
    exitCode = code
  }) as typeof process.exit

  const shutdown = registerShutdown({
    logger: createMockLogger(),
    timeout: 50,
    onShutdown: async () => {
      await new Promise(r => setTimeout(r, 200))
    },
  })

  void shutdown.shutdown({ by: "signal", signal: "SIGTERM" })
  await new Promise(r => setTimeout(r, 100))

  assert.strictEqual(exitCode, 1)
})

test("multiple onShutdown callbacks receive identical options", async () => {
  const receivedOptions1: ShutdownOptions[] = []
  const receivedOptions2: ShutdownOptions[] = []
  const shutdown = registerShutdown({
    logger: createMockLogger(),
    onShutdown: options => {
      receivedOptions1.push(options)
    },
  })

  shutdown.onShutdown(options => {
    receivedOptions2.push(options)
  })

  process.exit = (() => {}) as typeof process.exit

  await shutdown.shutdown({ by: "error", error: new Error("test") })

  assert.strictEqual(receivedOptions1.length, 1)
  assert.strictEqual(receivedOptions2.length, 1)
  assert.strictEqual(receivedOptions1[0]?.by, "error")
  assert.strictEqual(receivedOptions2[0]?.by, "error")
})
