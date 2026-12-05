import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';

import { Public } from '../common/decorators/public.decorator';
import { requireCompanyId } from '../common/http/request-context';
import { Roles } from '../common/decorators/roles.decorator';
import { CreateVideoDto, ListVideosQueryDto, ReportFailureDto } from './dto/videos.dto';
import { VideosService } from './videos.service';

const CLUB_STAFF = ['admin', 'club_admin', 'manager', 'coordinator'] as const;

function bearerOrQuery(authHeader: string | undefined, queryToken: string | undefined) {
  if (authHeader?.startsWith('Bearer ')) return authHeader.slice('Bearer '.length).trim();
  return queryToken;
}

/** Estudio de Video: alta de pedidos y consulta del club autenticado. */
@Controller('videos')
@Roles(...CLUB_STAFF)
export class VideosController {
  constructor(private readonly videos: VideosService) {}

  @Post()
  create(@Req() req: unknown, @Body() dto: CreateVideoDto) {
    return this.videos.create(requireCompanyId(req), dto.clubId, dto);
  }

  @Get('auto-fill')
  autoFill(@Req() req: unknown, @Query('clubId') clubId: string) {
    return this.videos.autoFillSources(requireCompanyId(req), clubId);
  }

  @Get()
  list(@Req() req: unknown, @Query() query: ListVideosQueryDto) {
    return this.videos.list(requireCompanyId(req), query.clubId, query.take);
  }

  @Get(':id')
  get(@Req() req: unknown, @Param('id') id: string, @Query('clubId') clubId: string) {
    return this.videos.get(requireCompanyId(req), clubId, id);
  }

  @Post('demo')
  demo() {
    return this.videos.triggerDemo();
  }
}

/**
 * Endpoints públicos que llama el runner de GitHub Actions (sin sesión de usuario):
 * autenticados por el token de un solo trabajo, no por Firebase/empresa.
 */
@Public()
@Controller('render-jobs')
export class RenderJobsController {
  constructor(private readonly videos: VideosService) {}

  @Get(':id/props')
  async props(
    @Param('id') id: string,
    @Headers('authorization') auth: string | undefined,
    @Query('token') qToken: string | undefined,
  ) {
    return this.videos.getProps(id, bearerOrQuery(auth, qToken));
  }

  @Get(':id/asset/:ref')
  async asset(
    @Param('id') id: string,
    @Param('ref') ref: string,
    @Headers('authorization') auth: string | undefined,
    @Query('token') qToken: string | undefined,
    @Res() res: Response,
  ) {
    const url = await this.videos.resolveAsset(id, bearerOrQuery(auth, qToken), ref);
    return res.redirect(302, url);
  }

  @Post(':id/result')
  async result(
    @Param('id') id: string,
    @Headers('authorization') auth: string | undefined,
    @Query('token') qToken: string | undefined,
    @Req() req: unknown,
  ) {
    const body = (req as { body?: unknown }).body;
    if (!Buffer.isBuffer(body)) {
      throw new ForbiddenException('Se esperaba el cuerpo como video/mp4 binario');
    }
    return this.videos.receiveResult(id, bearerOrQuery(auth, qToken), body);
  }

  @Post(':id/fail')
  async fail(
    @Param('id') id: string,
    @Headers('authorization') auth: string | undefined,
    @Query('token') qToken: string | undefined,
    @Body() dto: ReportFailureDto,
  ) {
    return this.videos.reportFailure(id, bearerOrQuery(auth, qToken), dto.error);
  }
}
