import { Module } from '@nestjs/common';

import { AvailabilityStoryModule } from '../availability-story/availability-story.module';
import { RenderJobsController, VideosController } from './videos.controller';
import { VideosService } from './videos.service';

@Module({
  imports: [AvailabilityStoryModule],
  controllers: [VideosController, RenderJobsController],
  providers: [VideosService],
  exports: [VideosService],
})
export class VideosModule {}
