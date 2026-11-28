import type { Logger } from '@nestjs/common'

/**
 * Per-step wall time of one request path. `done()` logs « label total=Xms [step=Yms …] »: as a warning when the whole
 * thing took at least `slowMs` (env `SLOW_STEP_LOG_MS`, default 800), silently otherwise (DEBUG_PERF=1 logs them all).
 */
export class StepTimer {
  private last = Date.now()
  private readonly t0 = this.last
  private readonly steps: string[] = []

  constructor(
    private readonly label: string,
    private readonly logger: Logger,
    private readonly slowMs = Number(process.env.SLOW_STEP_LOG_MS) || 800,
  ) {}

  /** Closes the step that just ran (time since the previous mark). */
  mark(step: string): void {
    const now = Date.now()
    this.steps.push(`${step}=${now - this.last}ms`)
    this.last = now
  }

  done(extra?: string): number {
    const total = Date.now() - this.t0
    const line = `${this.label} total=${total}ms ${this.steps.join(' ')}${extra ? ` ${extra}` : ''}`
    if (total >= this.slowMs) this.logger.warn(`SLOW ${line}`)
    else if (process.env.DEBUG_PERF === '1') this.logger.log(line)
    return total
  }
}
