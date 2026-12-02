import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { MediaStorageService } from '../firebase/media-storage.service';

import { PrismaService } from '../prisma/prisma.service';
import {
  ChangeClubProjectStatusDto,
  ClubProjectLineDto,
  CreateClubProjectDto,
  UpdateClubProjectDto,
  UpdateClubProjectLineDto,
} from './dto/club-projects.dto';
import {
  approvalBlocker,
  budgetTotals,
  canMoveProject,
  isClosed,
  parseAttachmentDataUrl,
} from './club-projects-rules';

@Injectable()
export class ClubProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaStorageService,
  ) {}

  private async club(companyId: string, id: string) {
    const c = await this.prisma.club.findFirst({
      where: { id, companyId },
      select: { id: true },
    });
    if (!c) throw new NotFoundException('Club not found');
  }

  private async project(companyId: string, id: string) {
    const p = await this.prisma.clubProject.findFirst({
      where: { id, companyId },
      include: { lines: { orderBy: { createdAt: 'asc' } } },
    });
    if (!p) throw new NotFoundException('Project not found');
    return p;
  }

  private assertOpen(status: string) {
    if (isClosed(status))
      throw new ConflictException(
        'El proyecto está cerrado y no se puede modificar',
      );
  }

  // ── Proyectos ──

  async list(companyId: string, clubId: string, status?: string) {
    await this.club(companyId, clubId);
    const rows = await this.prisma.clubProject.findMany({
      where: { companyId, clubId, ...(status && { status }) },
      include: {
        lines: { select: { plannedAmount: true, spentAmount: true } },
      },
      orderBy: [{ updatedAt: 'desc' }],
    });
    return rows.map(({ lines, ...p }) => ({
      ...p,
      budget: budgetTotals(lines),
    }));
  }

  async create(companyId: string, dto: CreateClubProjectDto, author?: string) {
    await this.club(companyId, dto.clubId);
    if (
      dto.startDate &&
      dto.endDate &&
      new Date(dto.endDate) < new Date(dto.startDate)
    ) {
      throw new BadRequestException('La fecha de fin es anterior al inicio');
    }
    return this.prisma.clubProject.create({
      data: {
        companyId,
        clubId: dto.clubId,
        name: dto.name.trim(),
        description: dto.description,
        category: dto.category,
        priority: dto.priority,
        responsible: dto.responsible,
        facility: dto.facility,
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
        endDate: dto.endDate ? new Date(dto.endDate) : undefined,
        events: {
          create: {
            kind: 'status',
            toStatus: 'draft',
            note: 'Proyecto creado',
            author,
          },
        },
      },
    });
  }

  async detail(companyId: string, id: string) {
    const p = await this.project(companyId, id);
    const events = await this.prisma.clubProjectEvent.findMany({
      where: { projectId: id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const attachments = await this.prisma.clubProjectAttachment.findMany({
      where: { projectId: id },
      orderBy: { createdAt: 'desc' },
    });
    const { lines, ...rest } = p;
    return { ...rest, lines, events, attachments, budget: budgetTotals(lines) };
  }

  async update(companyId: string, id: string, dto: UpdateClubProjectDto) {
    const p = await this.project(companyId, id);
    this.assertOpen(p.status);
    const start = dto.startDate ? new Date(dto.startDate) : p.startDate;
    const end = dto.endDate ? new Date(dto.endDate) : p.endDate;
    if (start && end && end < start)
      throw new BadRequestException('La fecha de fin es anterior al inicio');
    return this.prisma.clubProject.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        description: dto.description,
        category: dto.category,
        priority: dto.priority,
        responsible: dto.responsible,
        facility: dto.facility,
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
        endDate: dto.endDate ? new Date(dto.endDate) : undefined,
      },
    });
  }

  async changeStatus(
    companyId: string,
    id: string,
    dto: ChangeClubProjectStatusDto,
    author?: string,
  ) {
    const p = await this.project(companyId, id);
    if (!canMoveProject(p.status, dto.status)) {
      throw new ConflictException(
        `No se puede pasar de ${p.status} a ${dto.status}`,
      );
    }
    const blocker = approvalBlocker(dto.status, p.lines);
    if (blocker) throw new BadRequestException(blocker);
    const [updated] = await this.prisma.$transaction([
      this.prisma.clubProject.update({
        where: { id },
        data: { status: dto.status },
      }),
      this.prisma.clubProjectEvent.create({
        data: {
          projectId: id,
          kind: 'status',
          fromStatus: p.status,
          toStatus: dto.status,
          note: dto.note,
          author,
        },
      }),
    ]);
    return updated;
  }

  async addNote(companyId: string, id: string, note: string, author?: string) {
    await this.project(companyId, id);
    return this.prisma.clubProjectEvent.create({
      data: { projectId: id, kind: 'note', note, author },
    });
  }

  async remove(companyId: string, id: string) {
    const p = await this.project(companyId, id);
    if (p.status !== 'draft' && p.status !== 'cancelled') {
      throw new ConflictException(
        'Solo se pueden borrar proyectos en borrador o cancelados',
      );
    }
    await this.prisma.clubProject.delete({ where: { id } });
    return { ok: true };
  }

  // ── Adjuntos ──

  async addAttachment(
    companyId: string,
    id: string,
    dto: { name: string; kind: string; dataUrl: string },
    author?: string,
  ) {
    await this.project(companyId, id);
    let parsed;
    try {
      parsed = parseAttachmentDataUrl(dto.dataUrl);
    } catch (e) {
      throw new BadRequestException(
        e instanceof Error ? e.message : 'Archivo inválido',
      );
    }
    const count = await this.prisma.clubProjectAttachment.count({
      where: { projectId: id },
    });
    if (count >= 40)
      throw new ConflictException('El proyecto ya tiene 40 archivos');
    const url = await this.media.uploadBuffer(
      parsed.buffer,
      parsed.contentType,
      parsed.ext,
      `club-projects/${companyId}/${id}`,
    );
    return this.prisma.clubProjectAttachment.create({
      data: {
        projectId: id,
        kind: dto.kind,
        name: dto.name,
        url,
        contentType: parsed.contentType,
        size: parsed.buffer.length,
        author,
      },
    });
  }

  async removeAttachment(companyId: string, id: string, attachmentId: string) {
    await this.project(companyId, id);
    const a = await this.prisma.clubProjectAttachment.findFirst({
      where: { id: attachmentId, projectId: id },
    });
    if (!a) throw new NotFoundException('Attachment not found');
    await this.prisma.clubProjectAttachment.delete({
      where: { id: attachmentId },
    });
    return { ok: true };
  }

  // ── Presupuesto ──

  async addLine(companyId: string, id: string, dto: ClubProjectLineDto) {
    const p = await this.project(companyId, id);
    this.assertOpen(p.status);
    return this.prisma.clubProjectLine.create({
      data: {
        projectId: id,
        concept: dto.concept.trim(),
        category: dto.category,
        plannedAmount: dto.plannedAmount,
        spentAmount: dto.spentAmount ?? 0,
      },
    });
  }

  async updateLine(
    companyId: string,
    id: string,
    lineId: string,
    dto: UpdateClubProjectLineDto,
  ) {
    const p = await this.project(companyId, id);
    this.assertOpen(p.status);
    if (!p.lines.some((l) => l.id === lineId))
      throw new NotFoundException('Line not found');
    return this.prisma.clubProjectLine.update({
      where: { id: lineId },
      data: {
        concept: dto.concept?.trim(),
        category: dto.category,
        plannedAmount: dto.plannedAmount,
        spentAmount: dto.spentAmount,
      },
    });
  }

  async removeLine(companyId: string, id: string, lineId: string) {
    const p = await this.project(companyId, id);
    this.assertOpen(p.status);
    if (!p.lines.some((l) => l.id === lineId))
      throw new NotFoundException('Line not found');
    await this.prisma.clubProjectLine.delete({ where: { id: lineId } });
    return { ok: true };
  }
}
