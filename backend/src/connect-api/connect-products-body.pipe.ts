import {
  Injectable,
  type ArgumentMetadata,
  type PipeTransform,
} from '@nestjs/common'
import { plainToInstance } from 'class-transformer'
import { validateSync } from 'class-validator'

import { ConnectApiException } from './connect-api.exception'
import { UpsertConnectProductsDto } from './dto/connect-product.dto'

@Injectable()
export class ConnectProductsBodyPipe implements PipeTransform {
  transform(value: unknown, metadata: ArgumentMetadata): UpsertConnectProductsDto {
    if (metadata.type !== 'body') {
      return value as UpsertConnectProductsDto
    }
    const dto = plainToInstance(UpsertConnectProductsDto, value, {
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
        'CONNECT_PRODUCTS_BODY_INVALID',
        messages.join('; '),
      )
    }
    return dto
  }
}
