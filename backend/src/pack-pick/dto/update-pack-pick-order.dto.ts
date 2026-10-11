import { IsDateString, IsIn, IsOptional, IsString, MaxLength } from 'class-validator'

export class MarkPackedDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  packingNotes?: string
}

export class AssignDriverDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  assignedDriverId?: string

  @IsString()
  @MaxLength(160)
  assignedDriverName!: string
}

export class MarkDeliveredDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  deliverySignature?: string

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  deliveryNotes?: string
}

export class HandToCarrierDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  carrierName?: string

  @IsOptional()
  @IsString()
  @MaxLength(160)
  trackingNumber?: string
}

export class CancelPackPickOrderDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  deliveryNotes?: string

  @IsOptional()
  @IsIn(['returned', 'cancelled'])
  internalDeliveryStatus?: 'returned' | 'cancelled'
}

export class ScheduleDeliveryDto {
  @IsDateString()
  scheduledDeliveryAt!: string

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  deliveryNotes?: string
}

export class MarkDeliveryFailedDto {
  @IsString()
  @MaxLength(120)
  reasonId!: string

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string
}
