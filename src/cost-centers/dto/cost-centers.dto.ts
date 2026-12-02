import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateCostCenterDto {
  @IsString()
  clubId!: string;

  @IsString()
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  color?: string;
}

export class UpdateCostCenterDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  color?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
