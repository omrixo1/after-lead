import { Injectable, type ArgumentMetadata, type PipeTransform } from '@nestjs/common'
import { plainToInstance } from 'class-transformer'
import { validateSync } from 'class-validator'

import { ConnectApiException } from './connect-api.exception'
import { UpsertConnectOrderDto } from './dto/connect-order.dto'
import { normalizeConnectOrderBody } from './normalize-connect-order-body'

@Injectable()
export class ConnectOrderBodyPipe implements PipeTransform {
  transform(value: unknown, metadata: ArgumentMetadata): UpsertConnectOrderDto {
    if (metadata.type !== 'body') {
      return value as UpsertConnectOrderDto
    }
    const raw =
      value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {}
    const normalized = normalizeConnectOrderBody(raw)
    const dto = plainToInstance(UpsertConnectOrderDto, normalized, {
      enableImplicitConversion: true,
    })
    const errors = validateSync(dto, {
      whitelist: true,
      forbidNonWhitelisted: false,
    })
    if (errors.length > 0) {
      const messages = errors.flatMap((e) =>
        e.constraints ? Object.values(e.constraints) : [`Invalid ${e.property}`],
      )
      throw new ConnectApiException(
        'CONNECT_ORDER_BODY_INVALID',
        messages.join('; ') || undefined,
      )
    }
    return dto
  }
}
