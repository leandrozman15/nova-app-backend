import { BadRequestException, Controller, Get, Query } from '@nestjs/common';

import { NoTenant } from '../common/decorators/no-tenant.decorator';
import { WeatherService } from './weather.service';

/**
 * El clima no es dato de ningún tenant (viene de OpenWeatherMap por
 * coordenadas), así que no exige X-Company-Id: los padres del portal de
 * familias no tienen empresa activa y también lo necesitan.
 */
@NoTenant()
@Controller('weather')
export class WeatherController {
  constructor(private readonly service: WeatherService) {}

  /** Pronóstico para unas coordenadas (las del club). Cualquier usuario autenticado. */
  @Get()
  forecast(@Query('lat') lat?: string, @Query('lng') lng?: string) {
    if (lat === undefined || lng === undefined)
      throw new BadRequestException('Faltan lat y lng');
    return this.service.forecast(Number(lat), Number(lng));
  }

  /**
   * Pronóstico para un momento puntual (la fecha y hora de un partido): qué
   * probabilidad de lluvia, temperatura y viento se espera ese día a esa hora.
   * Devuelve { hour: null } si el momento cae fuera del alcance del pronóstico (~5 días).
   */
  @Get('at')
  async forecastAt(
    @Query('lat') lat?: string,
    @Query('lng') lng?: string,
    @Query('time') time?: string,
  ) {
    if (lat === undefined || lng === undefined || !time)
      throw new BadRequestException('Faltan lat, lng y time');
    const hour = await this.service.forecastAt(
      Number(lat),
      Number(lng),
      new Date(time),
    );
    return { hour };
  }
}
