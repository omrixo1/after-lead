import { Global, Module } from '@nestjs/common'

import { isJobsPrismaContext } from './jobs-prisma.context'
import { isPollingPrismaContext } from './polling-prisma.context'
import { PrismaService } from './prisma.service'

/**
 * Jobs body (`runWithJobsPrisma`) and polling/badge (`runWithPollingPrisma`) hit the
 * tiny jobs pool (connection_limit=2), not the HTTP pool.
 * Nest injects this Proxy so every `this.prisma.*` call is routed correctly.
 */
function createJobsAwarePrisma(): PrismaService {
  const svc = new PrismaService()
  return new Proxy(svc, {
    get(target, prop, receiver) {
      if (prop === 'ensureJobsClient' || prop === 'onModuleInit' || prop === 'onModuleDestroy') {
        const v = Reflect.get(target, prop, receiver)
        return typeof v === 'function' ? v.bind(target) : v
      }
      if (isJobsPrismaContext() || isPollingPrismaContext()) {
        const jobs = target.ensureJobsClient()
        const v = Reflect.get(jobs, prop)
        return typeof v === 'function' ? v.bind(jobs) : v
      }
      return Reflect.get(target, prop, receiver)
    },
  }) as PrismaService
}

@Global()
@Module({
  providers: [
    {
      provide: PrismaService,
      useFactory: () => createJobsAwarePrisma(),
    },
  ],
  exports: [PrismaService],
})
export class PrismaModule {}
