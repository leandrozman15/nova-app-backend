import { Module } from '@nestjs/common';

import { ClubProjectsController } from './club-projects.controller';
import { ClubProjectsService } from './club-projects.service';

@Module({
  controllers: [ClubProjectsController],
  providers: [ClubProjectsService],
})
export class ClubProjectsModule {}
