import { Module } from '@nestjs/common'

import { ShippingModule } from '../shipping/shipping.module'
import { GeoController } from './geo.controller'
import { GeoCoverageService } from './geo-coverage.service'

@Module({
  imports: [ShippingModule],
  controllers: [GeoController],
  providers: [GeoCoverageService],
})
export class GeoModule {}
