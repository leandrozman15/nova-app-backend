import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsInt,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class EventOrderItemDto {
  @IsString()
  ticketTypeId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  quantity!: number;
}

export class CreateEventOrderDto {
  @IsString()
  eventId!: string;

  @ValidateNested({ each: true })
  @Type(() => EventOrderItemDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  items!: EventOrderItemDto[];
}

export class SyncEventOrderDto {
  @IsString()
  paymentId!: string;
}

export class ScanTicketDto {
  @IsString()
  qrToken!: string;
}
