import { Module } from '@nestjs/common';

import { PlatformModule } from '../platform/platform.module';
import { LeagueFixtureService } from './league-fixture.service';
import { LeaguesController } from './leagues.controller';
import { LeaguesService } from './leagues.service';
import { PlatformLeaguesController } from './platform-leagues.controller';

@Module({
  imports: [PlatformModule],
  controllers: [LeaguesController, PlatformLeaguesController],
  providers: [LeaguesService, LeagueFixtureService],
})
export class LeaguesModule {}
