import type { TryOnProvider, TryOnRequest, TryOnResult } from "./types.js";

/** Settings for {@link createMockProvider}. */
export interface MockOptions {
  /** Pretend the model takes this long. Default 0. */
  delayMs?: number;
}

/**
 * A fake provider for tests and for trying the page without any API key. It returns the person photo unchanged.
 * @param options - Optional delay.
 * @returns A provider named "mock".
 */
export function createMockProvider(options: MockOptions = {}): TryOnProvider {
  return {
    name: "mock",
    async tryOn(request: TryOnRequest): Promise<TryOnResult> {
      if (options.delayMs) await new Promise((resolve) => setTimeout(resolve, options.delayMs));
      return { image: request.person, provider: "mock", elapsedMs: options.delayMs ?? 0 };
    },
  };
}
