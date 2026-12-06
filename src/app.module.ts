import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';

import { CompanyGuard } from './common/guards/company.guard';
import { FirebaseAuthGuard } from './common/guards/firebase-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { FirebaseModule } from './firebase/firebase.module';
import { FinanceTransactionsModule } from './finance-transactions/finance-transactions.module';
import { CostCentersModule } from './cost-centers/cost-centers.module';
import { BudgetsModule } from './budgets/budgets.module';
import { FacilitiesModule } from './facilities/facilities.module';
import { HealthModule } from './health/health.module';
import { InjuriesModule } from './injuries/injuries.module';
import { JoinRequestsModule } from './join-requests/join-requests.module';
import { ActivitiesModule } from './activities/activities.module';
import { TournamentsModule } from './tournaments/tournaments.module';
import { EventsModule } from './events/events.module';
import { PlatformModule } from './platform/platform.module';
import { SubscriptionsModule } from './subscriptions/subscriptions.module';
import { StoreModule } from './store/store.module';
import { PlayerImportModule } from './player-import/player-import.module';
import { StaffImportModule } from './staff-import/staff-import.module';
import { RosterModule } from './roster/roster.module';
import { DocStoreModule } from './docstore/docstore.module';
import { PlayerDocumentsModule } from './player-documents/player-documents.module';
import { AccessControlModule } from './access-control/access-control.module';
import { PadelRankingModule } from './padel-ranking/padel-ranking.module';
import { BankReconciliationModule } from './bank-reconciliation/bank-reconciliation.module';
import { SuspendedClubGuard } from './subscriptions/suspended-club.guard';
import { PlanPackGuard } from './subscriptions/plan-pack.guard';
import { ClubsModule } from './clubs/clubs.module';
import { LeaguesModule } from './leagues/leagues.module';
import { MatchesModule } from './matches/matches.module';
import { MunicipalitiesModule } from './municipalities/municipalities.module';
import { MunicipalProgramsModule } from './municipal-programs/municipal-programs.module';
import { MunicipalDemoModule } from './municipal-demo/municipal-demo.module';
import { WeatherModule } from './weather/weather.module';
import { InstagramModule } from './instagram/instagram.module';
import { AvailabilityStoryModule } from './availability-story/availability-story.module';
import { BookingRemindersModule } from './booking-reminders/booking-reminders.module';
import { CoachesModule } from './coaches/coaches.module';
import { EmailModule } from './email/email.module';
import { FacebookModule } from './facebook/facebook.module';
import { InvoicingModule } from './invoicing/invoicing.module';
import { TiktokModule } from './tiktok/tiktok.module';
import { MunicipalProjectsModule } from './municipal-projects/municipal-projects.module';
import { ClubProjectsModule } from './club-projects/club-projects.module';
import { MunicipalOpsModule } from './municipal-ops/municipal-ops.module';
import { SwimmingModule } from './swimming/swimming.module';
import { PlayerPaymentsModule } from './player-payments/player-payments.module';
import { PlayersModule } from './players/players.module';
import { PaymentsModule } from './payments/payments.module';
import { PrismaModule } from './prisma/prisma.module';
import { PublicModule } from './public/public.module';
import { StandingsModule } from './standings/standings.module';
import { ShopModule } from './shop/shop.module';
import { VideosModule } from './videos/videos.module';
import { SalesAgentsModule } from './sales-agents/sales-agents.module';
import { SuppliersModule } from './suppliers/suppliers.module';
import { TeamsModule } from './teams/teams.module';
import { TrainingSessionsModule } from './training-sessions/training-sessions.module';
import { BuffetModule } from './buffet/buffet.module';
import { AttendanceModule } from './attendance/attendance.module';
import { UsersModule } from './users/users.module';
import { PushModule } from './push/push.module';
import { ClubAccessModule } from './club-access/club-access.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Límite de pedidos para endpoints públicos (se aplica con ThrottlerGuard por controlador).
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 60 }]),
    PrismaModule,
    FirebaseModule,
    HealthModule,
    UsersModule,
    ClubsModule,
    MunicipalitiesModule,
    MunicipalProgramsModule,
    SwimmingModule,
    MunicipalOpsModule,
    MunicipalProjectsModule,
    ClubProjectsModule,
    MunicipalDemoModule,
    WeatherModule,
    InstagramModule,
    AvailabilityStoryModule,
    BookingRemindersModule,
    CoachesModule,
    EmailModule,
    FacebookModule,
    TiktokModule,
    InvoicingModule,
    LeaguesModule,
    TeamsModule,
    PlayersModule,
    MatchesModule,
    StandingsModule,
    ShopModule,
    VideosModule,
    SalesAgentsModule,
    SuppliersModule,
    FinanceTransactionsModule,
    CostCentersModule,
    BudgetsModule,
    FacilitiesModule,
    PlayerPaymentsModule,
    TrainingSessionsModule,
    BuffetModule,
    AttendanceModule,
    InjuriesModule,
    JoinRequestsModule,
    ActivitiesModule,
    TournamentsModule,
    EventsModule,
    PlatformModule,
    SubscriptionsModule,
    StoreModule,
    PlayerImportModule,
    StaffImportModule,
    RosterModule,
    DocStoreModule,
    PlayerDocumentsModule,
    BankReconciliationModule,
    PadelRankingModule,
    AccessControlModule,
    PushModule,
    ClubAccessModule,
    PublicModule,
    PaymentsModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: FirebaseAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: CompanyGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      // Club suspendido: consola en solo lectura (va después de autenticar).
      provide: APP_GUARD,
      useExisting: SuspendedClubGuard,
    },
    {
      // Buffet e integraciones: solo con el pack contratado (si el club tiene suscripción).
      provide: APP_GUARD,
      useExisting: PlanPackGuard,
    },
  ],
})
export class AppModule {}
