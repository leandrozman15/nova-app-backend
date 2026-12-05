import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';

import { AvailabilityStoryService } from '../availability-story/availability-story.service';
import { rangeLabel } from '../availability-story/story-rules';
import { displayWhatsapp } from '../clubs/whatsapp';
import { MediaStorageService } from '../firebase/media-storage.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateVideoDto, VideoTemplate } from './dto/videos.dto';
import { StockPhotoService } from './stock-photo.service';

const DEFAULT_REPO = 'leandrozman15/fluxion-sport';
const WORKFLOW_FILE = 'render-video.yml';
/** Pasados estos minutos sin terminar, el job se marca como error (runner caído, GH Actions sin correr, etc.). */
const STALE_MINUTES = 40;
const SWEEP_INTERVAL_MS = 15 * 60 * 1000;
const DEFAULT_BRAND_COLOR = '#16a34a';

function newToken() {
  return randomUUID() + randomBytes(8).toString('hex');
}

function tokensMatch(a: string | null | undefined, b: string | undefined) {
  if (!a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

function ddmmLabel(date: Date, timezone: string) {
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: timezone,
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

@Injectable()
export class VideosService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(VideosService.name);
  private sweepTimer?: ReturnType<typeof setInterval>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaStorageService,
    private readonly availability: AvailabilityStoryService,
    private readonly stockPhoto: StockPhotoService,
  ) {}

  /** Foto propia si hay, si no una de archivo bien buscada (deporte + lo que se promociona). */
  private async backgroundFor(
    own: string | null | undefined,
    opts: { sport?: string | null; hint?: string | null; fallback: string },
  ): Promise<string | null> {
    if (own) return own;
    const query = this.stockPhoto.queryFor(opts);
    return this.stockPhoto.find(query);
  }

  onModuleInit() {
    // Barrido cada 15 min: jobs colgados (runner caído, token perdido, etc.) hace más de 40 min
    // pasan a error para no quedar "rendering" para siempre.
    this.sweepTimer = setInterval(() => {
      this.sweepStale().catch((err) =>
        this.logger.warn(`sweepStale falló: ${err?.message ?? err}`),
      );
    }, SWEEP_INTERVAL_MS);
    this.sweepTimer.unref?.();
  }

  onModuleDestroy() {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
  }

  async sweepStale() {
    const cutoff = new Date(Date.now() - STALE_MINUTES * 60_000);
    const { count } = await this.prisma.renderJob.updateMany({
      where: { status: { in: ['queued', 'rendering'] }, createdAt: { lt: cutoff } },
      data: {
        status: 'error',
        error: 'Tiempo de espera agotado (el render no terminó).',
        finishedAt: new Date(),
        token: null,
      },
    });
    if (count) this.logger.warn(`${count} job(s) de video marcados como error por timeout`);
    return count;
  }

  // ─── Club / branding ───────────────────────────────────────────────────────

  private async club(companyId: string, clubId: string) {
    const club = await this.prisma.club.findFirst({
      where: { id: clubId, companyId },
      select: {
        id: true,
        name: true,
        logoUrl: true,
        coverUrl: true,
        brandColor: true,
        musicUrl: true,
        whatsapp: true,
        timezone: true,
        sport: true,
      },
    });
    if (!club) throw new NotFoundException('Club no encontrado');
    return club;
  }

  private brandOf(club: { name: string; logoUrl: string | null; brandColor: string | null; whatsapp: string | null; musicUrl: string | null }) {
    return {
      name: club.name,
      logoUrl: club.logoUrl ?? null,
      brandColor: club.brandColor ?? DEFAULT_BRAND_COLOR,
      whatsapp: club.whatsapp ?? null,
      whatsappLabel: displayWhatsapp(club.whatsapp) ?? null,
      musicUrl: club.musicUrl ?? null,
    };
  }

  // ─── Armado de props por plantilla ─────────────────────────────────────────

  private async buildPromoProps(
    companyId: string,
    clubId: string,
    club: Awaited<ReturnType<VideosService['club']>>,
    autoFill: string | undefined,
    data: Record<string, unknown> | undefined,
  ) {
    if (autoFill === 'availability') {
      const days = await this.availability.days(clubId);
      const withFree = days.filter((d) => d.facilities.some((f) => f.ranges.length));
      if (!withFree.length) {
        throw new BadRequestException(
          'No hay turnos libres para mostrar hoy ni mañana: cargá el video a mano o probá más tarde.',
        );
      }
      const bullets = withFree.flatMap((d) =>
        d.facilities
          .filter((f) => f.ranges.length)
          .map((f) => `${d.title.replace(/^Hoy · |^Mañana · /, '')} · ${f.name}: ${f.ranges.map(rangeLabel).join(', ')}`),
      );
      return {
        title: `Turnos libres en ${club.name}`,
        subtitle: withFree[0].title,
        bullets: bullets.slice(0, 6),
        backgroundUrl: await this.backgroundFor(club.coverUrl, {
          sport: club.sport,
          hint: 'empty court facility',
          fallback: 'sports club facility',
        }),
        ctaText: 'Reservá tu cancha',
      };
    }

    if (autoFill) {
      const sources = await this.availability.activitySources(companyId, clubId);
      const match = sources.find((s) => s.kind === 'tournament' && s.id === `torneo:${autoFill}`);
      if (!match) throw new NotFoundException('Torneo no encontrado o sin inscripción abierta');
      return {
        title: match.name,
        subtitle: match.audience ?? 'Inscripción abierta',
        bullets: (match.groups ?? []).flatMap((g) => g.lines ?? []).slice(0, 6),
        backgroundUrl: await this.backgroundFor(club.coverUrl, {
          sport: club.sport,
          hint: 'tournament championship',
          fallback: 'sports tournament',
        }),
        ctaText: 'Inscribite ahora',
      };
    }

    const title = String(data?.title ?? '').trim();
    if (!title) throw new BadRequestException('Falta el título del video');
    return {
      title,
      subtitle: data?.subtitle ? String(data.subtitle) : undefined,
      bullets: Array.isArray(data?.bullets) ? (data!.bullets as unknown[]).map(String).slice(0, 6) : [],
      backgroundUrl: data?.backgroundUrl
        ? String(data.backgroundUrl)
        : await this.backgroundFor(club.coverUrl, {
            sport: club.sport,
            hint: title,
            fallback: 'sports club facility',
          }),
      ctaText: data?.ctaText ? String(data.ctaText) : 'Más información',
    };
  }

  private async findClubMatch(companyId: string, clubId: string, matchId: string) {
    const match = await this.prisma.match.findFirst({
      where: {
        id: matchId,
        companyId,
        OR: [{ homeTeam: { clubId } }, { awayTeam: { clubId } }],
      },
      include: { homeTeam: true, awayTeam: true, league: true },
    });
    if (!match) throw new NotFoundException('Partido no encontrado para este club');
    return match;
  }

  private async buildResultadoProps(
    companyId: string,
    clubId: string,
    club: Awaited<ReturnType<VideosService['club']>>,
    autoFill: string | undefined,
    data: Record<string, unknown> | undefined,
  ) {
    const backgroundUrl = await this.backgroundFor(null, {
      sport: club.sport,
      hint: 'stadium match celebration',
      fallback: 'sports stadium',
    });
    if (autoFill) {
      const m = await this.findClubMatch(companyId, clubId, autoFill);
      return {
        homeTeamName: m.homeTeam.name,
        awayTeamName: m.awayTeam.name,
        homeScore: m.homeScore,
        awayScore: m.awayScore,
        competition: m.league?.name ?? null,
        venue: m.venue ?? null,
        dateLabel: ddmmLabel(m.scheduledAt, club.timezone),
        backgroundUrl,
      };
    }
    const required = ['homeTeamName', 'awayTeamName'];
    for (const key of required) {
      if (!data?.[key]) throw new BadRequestException(`Falta "${key}"`);
    }
    return {
      homeTeamName: String(data!.homeTeamName),
      awayTeamName: String(data!.awayTeamName),
      homeScore: Number(data?.homeScore ?? 0),
      awayScore: Number(data?.awayScore ?? 0),
      competition: data?.competition ? String(data.competition) : null,
      venue: data?.venue ? String(data.venue) : null,
      dateLabel: data?.dateLabel ? String(data.dateLabel) : null,
      backgroundUrl,
    };
  }

  private async buildProximoPartidoProps(
    companyId: string,
    clubId: string,
    club: Awaited<ReturnType<VideosService['club']>>,
    autoFill: string | undefined,
    data: Record<string, unknown> | undefined,
  ) {
    const backgroundUrl = await this.backgroundFor(null, {
      sport: club.sport,
      hint: 'stadium floodlights',
      fallback: 'sports stadium',
    });
    if (autoFill) {
      const m = await this.findClubMatch(companyId, clubId, autoFill);
      return {
        homeTeamName: m.homeTeam.name,
        awayTeamName: m.awayTeam.name,
        competition: m.league?.name ?? null,
        venue: m.venue ?? null,
        dateLabel: ddmmLabel(m.scheduledAt, club.timezone),
        ctaText: 'Te esperamos',
        backgroundUrl,
      };
    }
    const required = ['homeTeamName', 'awayTeamName', 'dateLabel'];
    for (const key of required) {
      if (!data?.[key]) throw new BadRequestException(`Falta "${key}"`);
    }
    return {
      homeTeamName: String(data!.homeTeamName),
      awayTeamName: String(data!.awayTeamName),
      competition: data?.competition ? String(data.competition) : null,
      venue: data?.venue ? String(data.venue) : null,
      dateLabel: String(data!.dateLabel),
      ctaText: data?.ctaText ? String(data.ctaText) : 'Te esperamos',
      backgroundUrl,
    };
  }

  private async buildEventoProps(
    companyId: string,
    clubId: string,
    club: Awaited<ReturnType<VideosService['club']>>,
    autoFill: string | undefined,
    data: Record<string, unknown> | undefined,
  ) {
    if (autoFill) {
      const ev = await this.prisma.clubEvent.findFirst({ where: { id: autoFill, companyId, clubId } });
      if (!ev) throw new NotFoundException('Evento no encontrado');
      return {
        title: ev.name,
        subtitle: ev.venueName ?? undefined,
        dateLabel: ddmmLabel(ev.startsAt, club.timezone),
        bullets: ev.description ? [ev.description].slice(0, 6) : [],
        backgroundUrl: await this.backgroundFor(ev.imageUrl ?? club.coverUrl, {
          sport: club.sport,
          hint: ev.name,
          fallback: 'club event celebration',
        }),
        ctaText: 'Conseguí tu entrada',
      };
    }
    const title = String(data?.title ?? '').trim();
    if (!title) throw new BadRequestException('Falta el título del video');
    return {
      title,
      subtitle: data?.subtitle ? String(data.subtitle) : undefined,
      dateLabel: data?.dateLabel ? String(data.dateLabel) : undefined,
      bullets: Array.isArray(data?.bullets) ? (data!.bullets as unknown[]).map(String).slice(0, 6) : [],
      backgroundUrl: data?.backgroundUrl
        ? String(data.backgroundUrl)
        : await this.backgroundFor(club.coverUrl, {
            sport: club.sport,
            hint: title,
            fallback: 'club event celebration',
          }),
      ctaText: data?.ctaText ? String(data.ctaText) : 'Más información',
    };
  }

  private async buildTemplateData(
    companyId: string,
    clubId: string,
    club: Awaited<ReturnType<VideosService['club']>>,
    template: VideoTemplate,
    autoFill: string | undefined,
    data: Record<string, unknown> | undefined,
  ) {
    switch (template) {
      case 'promo':
        return this.buildPromoProps(companyId, clubId, club, autoFill, data);
      case 'resultado':
        return this.buildResultadoProps(companyId, clubId, club, autoFill, data);
      case 'proximo_partido':
        return this.buildProximoPartidoProps(companyId, clubId, club, autoFill, data);
      case 'evento':
        return this.buildEventoProps(companyId, clubId, club, autoFill, data);
    }
  }

  // ─── Fuentes para autocompletar el form (el club elige, no tipea) ──────────

  async autoFillSources(companyId: string, clubId: string) {
    const [days, sources] = await Promise.all([
      this.availability.days(clubId),
      this.availability.activitySources(companyId, clubId),
    ]);
    const hasAvailability = days.some((d) => d.facilities.some((f) => f.ranges.length));
    const tournaments = sources
      .filter((s) => s.kind === 'tournament')
      .map((s) => ({ id: s.id.replace(/^torneo:/, ''), name: s.name, audience: s.audience }));
    const [upcomingMatches, events] = await Promise.all([
      this.prisma.match.findMany({
        where: {
          companyId,
          status: 'scheduled',
          OR: [{ homeTeam: { clubId } }, { awayTeam: { clubId } }],
        },
        orderBy: { scheduledAt: 'asc' },
        take: 10,
        include: { homeTeam: true, awayTeam: true },
      }),
      this.prisma.clubEvent.findMany({
        where: { companyId, clubId, status: { in: ['PUBLISHED'] } },
        orderBy: { startsAt: 'asc' },
        take: 10,
      }),
    ]);
    const finishedMatches = await this.prisma.match.findMany({
      where: {
        companyId,
        status: 'played',
        OR: [{ homeTeam: { clubId } }, { awayTeam: { clubId } }],
      },
      orderBy: { scheduledAt: 'desc' },
      take: 10,
      include: { homeTeam: true, awayTeam: true },
    });
    return {
      availability: hasAvailability,
      tournaments,
      upcomingMatches: upcomingMatches.map((m) => ({
        id: m.id,
        label: `${m.homeTeam.name} vs ${m.awayTeam.name}`,
        scheduledAt: m.scheduledAt,
      })),
      finishedMatches: finishedMatches.map((m) => ({
        id: m.id,
        label: `${m.homeTeam.name} ${m.homeScore}-${m.awayScore} ${m.awayTeam.name}`,
        scheduledAt: m.scheduledAt,
      })),
      events: events.map((e) => ({ id: e.id, name: e.name, startsAt: e.startsAt })),
    };
  }

  // ─── Alta del job + disparo del workflow ───────────────────────────────────

  async create(companyId: string, clubId: string, dto: CreateVideoDto) {
    const club = await this.club(companyId, clubId);
    const templateData = await this.buildTemplateData(
      companyId,
      clubId,
      club,
      dto.template,
      dto.autoFill,
      dto.data,
    );
    const props = {
      template: dto.template,
      club: this.brandOf(club),
      ...templateData,
    };

    const token = newToken();
    const job = await this.prisma.renderJob.create({
      data: {
        companyId,
        clubId,
        template: dto.template,
        props,
        token,
        status: 'queued',
      },
    });

    try {
      await this.dispatchWorkflow(job.id, token);
    } catch (err: any) {
      await this.prisma.renderJob.update({
        where: { id: job.id },
        data: {
          status: 'error',
          error: `No se pudo disparar el render: ${err?.message ?? err}`,
          token: null,
          finishedAt: new Date(),
        },
      });
      throw new BadRequestException(
        'No se pudo iniciar el render de video. Revisá que GITHUB_RENDER_TOKEN esté cargado en el servidor.',
      );
    }

    return { id: job.id, status: job.status, template: job.template, createdAt: job.createdAt };
  }

  async list(companyId: string, clubId: string, take = 20) {
    return this.prisma.renderJob.findMany({
      where: { companyId, clubId },
      orderBy: { createdAt: 'desc' },
      take: Math.min(take, 50),
      select: {
        id: true,
        template: true,
        status: true,
        error: true,
        video: true,
        createdAt: true,
        finishedAt: true,
      },
    });
  }

  async get(companyId: string, clubId: string, id: string) {
    const job = await this.prisma.renderJob.findFirst({
      where: { id, companyId, clubId },
      select: {
        id: true,
        template: true,
        status: true,
        error: true,
        video: true,
        createdAt: true,
        finishedAt: true,
      },
    });
    if (!job) throw new NotFoundException('Video no encontrado');
    return job;
  }

  // ─── Dispatch a GitHub Actions ──────────────────────────────────────────────

  private async dispatchWorkflow(jobId: string, token: string) {
    const ghToken = process.env.GITHUB_RENDER_TOKEN?.trim();
    if (!ghToken) {
      throw new Error('Falta la variable de entorno GITHUB_RENDER_TOKEN');
    }
    const repo = (process.env.GITHUB_RENDER_REPO || DEFAULT_REPO).trim();
    const apiUrl = (process.env.PUBLIC_API_URL || 'https://nova-app-backend.onrender.com').replace(/\/$/, '');
    const res = await fetch(
      `https://api.github.com/repos/${repo}/actions/workflows/${WORKFLOW_FILE}/dispatches`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${ghToken}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        body: JSON.stringify({
          ref: 'main',
          inputs: { job_id: jobId, token, api: apiUrl },
        }),
      },
    );
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`GitHub respondió ${res.status}: ${body.slice(0, 300)}`);
    }
  }

  /** Dispara un render "demo" (props de ejemplo, sube el resultado como artifact de GH Actions). */
  async triggerDemo() {
    await this.dispatchWorkflow('demo', '');
    return { dispatched: true };
  }

  // ─── Endpoints públicos (los llama el runner de GitHub Actions) ────────────

  private async jobByToken(id: string, token: string | undefined) {
    const job = await this.prisma.renderJob.findUnique({ where: { id } });
    if (!job || !tokensMatch(job.token, token)) {
      throw new ForbiddenException('Token inválido o el job ya terminó');
    }
    return job;
  }

  async getProps(id: string, token: string | undefined) {
    const job = await this.jobByToken(id, token);
    if (job.status === 'queued') {
      await this.prisma.renderJob.update({ where: { id }, data: { status: 'rendering' } });
    }
    return job.props;
  }

  /** Redirige a la URL pública real del asset (logo, foto, música) pedido por `ref`. */
  async resolveAsset(id: string, token: string | undefined, ref: string) {
    const job = await this.jobByToken(id, token);
    const props = job.props as Record<string, any>;
    const candidates: Record<string, string | null | undefined> = {
      logo: props.club?.logoUrl,
      background: props.backgroundUrl,
      music: props.club?.musicUrl,
    };
    const url = candidates[ref];
    if (!url) throw new NotFoundException(`Asset "${ref}" no existe para este job`);
    return url;
  }

  async receiveResult(id: string, token: string | undefined, buffer: Buffer) {
    const job = await this.jobByToken(id, token);
    if (!buffer?.length) throw new BadRequestException('Video vacío');
    const url = await this.media.uploadBuffer(buffer, 'video/mp4', 'mp4', `videos/${job.clubId}`);
    await this.prisma.renderJob.update({
      where: { id },
      data: { status: 'done', video: url, token: null, finishedAt: new Date() },
    });
    return { ok: true, video: url };
  }

  async reportFailure(id: string, token: string | undefined, error: string) {
    await this.jobByToken(id, token);
    await this.prisma.renderJob.update({
      where: { id },
      data: { status: 'error', error: error.slice(0, 2000), token: null, finishedAt: new Date() },
    });
    return { ok: true };
  }
}
