import {
  IsBoolean,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator'

export const CALENDAR_EVENT_COLORS = [
  'blue',
  'pink',
  'purple',
  'green',
  'orange',
  'yellow',
  'gray',
] as const

export type CalendarEventColorDto = (typeof CALENDAR_EVENT_COLORS)[number]

export class CreateCalendarEventDto {
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  title!: string

  @ValidateIf((o) => !o.allDay)
  @IsISO8601()
  startAt?: string

  @ValidateIf((o) => !o.allDay)
  @IsISO8601()
  endAt?: string

  @ValidateIf((o) => o.allDay)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  startDate?: string

  @ValidateIf((o) => o.allDay)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  endDate?: string

  @IsBoolean()
  allDay!: boolean

  @IsIn([...CALENDAR_EVENT_COLORS])
  color!: CalendarEventColorDto

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string

  @IsOptional()
  @IsBoolean()
  archived?: boolean
}

export class UpdateCalendarEventDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  title?: string

  @IsOptional()
  @IsISO8601()
  startAt?: string

  @IsOptional()
  @IsISO8601()
  endAt?: string

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  startDate?: string

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  endDate?: string

  @IsOptional()
  @IsBoolean()
  allDay?: boolean

  @IsOptional()
  @IsIn([...CALENDAR_EVENT_COLORS])
  color?: CalendarEventColorDto

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string | null

  @IsOptional()
  @IsBoolean()
  archived?: boolean
}
