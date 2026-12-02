import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';

import { Roles } from '../common/decorators/roles.decorator';
import { requireCompanyId } from '../common/http/request-context';
import {
  ChangeClubProjectStatusDto,
  ClubProjectAttachmentDto,
  ClubProjectLineDto,
  ClubProjectNoteDto,
  CreateClubProjectDto,
  UpdateClubProjectDto,
  UpdateClubProjectLineDto,
} from './dto/club-projects.dto';
import { ClubProjectsService } from './club-projects.service';

const CLUB_STAFF = ['admin', 'club_admin', 'manager', 'coordinator'] as const;

function author(req: unknown): string | undefined {
  return (req as { auth?: { email?: string } })?.auth?.email;
}

@Controller('club-projects')
@Roles(...CLUB_STAFF)
export class ClubProjectsController {
  constructor(private readonly service: ClubProjectsService) {}

  @Get()
  list(
    @Req() req: unknown,
    @Query('clubId') clubId: string,
    @Query('status') status?: string,
  ) {
    return this.service.list(requireCompanyId(req), clubId, status);
  }

  @Post()
  create(@Req() req: unknown, @Body() dto: CreateClubProjectDto) {
    return this.service.create(requireCompanyId(req), dto, author(req));
  }

  @Get(':id')
  detail(@Req() req: unknown, @Param('id') id: string) {
    return this.service.detail(requireCompanyId(req), id);
  }

  @Patch(':id')
  update(
    @Req() req: unknown,
    @Param('id') id: string,
    @Body() dto: UpdateClubProjectDto,
  ) {
    return this.service.update(requireCompanyId(req), id, dto);
  }

  @Post(':id/status')
  changeStatus(
    @Req() req: unknown,
    @Param('id') id: string,
    @Body() dto: ChangeClubProjectStatusDto,
  ) {
    return this.service.changeStatus(
      requireCompanyId(req),
      id,
      dto,
      author(req),
    );
  }

  @Post(':id/notes')
  addNote(
    @Req() req: unknown,
    @Param('id') id: string,
    @Body() dto: ClubProjectNoteDto,
  ) {
    return this.service.addNote(
      requireCompanyId(req),
      id,
      dto.note,
      author(req),
    );
  }

  @Delete(':id')
  remove(@Req() req: unknown, @Param('id') id: string) {
    return this.service.remove(requireCompanyId(req), id);
  }

  @Post(':id/attachments')
  addAttachment(
    @Req() req: unknown,
    @Param('id') id: string,
    @Body() dto: ClubProjectAttachmentDto,
  ) {
    return this.service.addAttachment(
      requireCompanyId(req),
      id,
      dto,
      author(req),
    );
  }

  @Delete(':id/attachments/:attachmentId')
  removeAttachment(
    @Req() req: unknown,
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
  ) {
    return this.service.removeAttachment(
      requireCompanyId(req),
      id,
      attachmentId,
    );
  }

  @Post(':id/lines')
  addLine(
    @Req() req: unknown,
    @Param('id') id: string,
    @Body() dto: ClubProjectLineDto,
  ) {
    return this.service.addLine(requireCompanyId(req), id, dto);
  }

  @Patch(':id/lines/:lineId')
  updateLine(
    @Req() req: unknown,
    @Param('id') id: string,
    @Param('lineId') lineId: string,
    @Body() dto: UpdateClubProjectLineDto,
  ) {
    return this.service.updateLine(requireCompanyId(req), id, lineId, dto);
  }

  @Delete(':id/lines/:lineId')
  removeLine(
    @Req() req: unknown,
    @Param('id') id: string,
    @Param('lineId') lineId: string,
  ) {
    return this.service.removeLine(requireCompanyId(req), id, lineId);
  }
}
