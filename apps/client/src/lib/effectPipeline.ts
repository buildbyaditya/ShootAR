import { Effect } from 'effect';

/**
 * Typed Effect-TS runtime helper for resilient AR & multiplayer async tasks.
 * Wraps browser/network promises with strict timeout guards so loading states
 * never hang indefinitely.
 */
export async function runTimedEffect<T>(
  task: () => Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  const program = Effect.tryPromise({
    try: () =>
      Promise.race([
        task(),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s.`)),
            timeoutMs,
          ),
        ),
      ]),
    catch: (cause) =>
      cause instanceof Error ? cause : new Error(`${label} failed: ${String(cause)}`),
  });

  return Effect.runPromise(program);
}
