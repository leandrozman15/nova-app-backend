import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export const VIDEO_TEMPLATES = [
  'promo',
  'resultado',
  'proximo_partido',
  'evento',
] as const;
export type VideoTemplate = (typeof VIDEO_TEMPLATES)[number];

/**
 * Pedido de un video al Estudio de Video.
 *
 * `autoFill` deja que el backend arme el contenido con datos reales del club en vez de
 * que el club tipee todo a mano:
 *  - template "promo": "availability" (canchas libres hoy/mañana) o el id de un torneo
 *    publicado con inscripción abierta.
 *  - template "resultado" / "proximo_partido": el id de un partido del club (`matchId`
 *    dentro de `data`).
 *  - template "evento": el id de un evento del club (`eventId` dentro de `data`).
 *
 * Sin `autoFill`, se usa lo que venga en `data` (carga manual desde el form).
 */
export class CreateVideoDto {
  @IsString()
  clubId!: string;

  @IsIn(VIDEO_TEMPLATES)
  template!: VideoTemplate;

  /** "availability" | <tournamentId> | <matchId> | <eventId>, según la plantilla. */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  autoFill?: string;

  /** Datos cargados a mano (o que pisan los del autoFill) — se valida por plantilla en el service. */
  @IsOptional()
  @IsObject()
  data?: Record<string, unknown>;
}

export class ReportFailureDto {
  @IsString()
  @MaxLength(2000)
  error!: string;
}

export class ListVideosQueryDto {
  @IsString()
  clubId!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  take?: number;
}
