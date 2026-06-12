import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common'
import type { Response } from 'express'
import { Observable, tap } from 'rxjs'

/** Cache CDN-friendly — contenu publié uniquement ; invalidation au publish (futur). */
@Injectable()
export class StorefrontPublicCacheInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const res = context.switchToHttp().getResponse<Response>()
    return next.handle().pipe(
      tap(() => {
        if (!res.headersSent && res.statusCode >= 200 && res.statusCode < 300) {
          res.setHeader(
            'Cache-Control',
            'public, max-age=0, s-maxage=60, stale-while-revalidate=300',
          )
        }
      }),
    )
  }
}
