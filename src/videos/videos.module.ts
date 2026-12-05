import { Module } from '@nestjs/common';

import { AvailabilityStoryModule } from '../availability-story/availability-story.module';
import { RenderJobsController, VideosController } from './videos.controller';
import { StockPhotoService } from './stock-photo.service';
import { VideosService } from './videos.service';

@Module({
  imports: [AvailabilityStoryModule],
  controllers: [VideosController, RenderJobsController],
  providers: [VideosService, StockPhotoService],
  exports: [VideosService],
})
export class VideosModule {}
