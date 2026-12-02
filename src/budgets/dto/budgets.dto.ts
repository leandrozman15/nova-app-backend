import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsString, Max, MaxLength, Min } from 'class-validator';

export class UpsertBudgetDto {
  @IsString()
  clubId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  month!: number;

  @IsIn(['income', 'expense'])
  type!: 'income' | 'expense';

  @IsString()
  @MaxLength(80)
  category!: string;

  /** 0 o menos borra el presupuesto de esa categoría/mes. */
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  plannedAmount!: number;
}

export class CopyPreviousBudgetDto {
  @IsString()
  clubId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  month!: number;
}
