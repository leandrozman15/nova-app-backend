/**
 * Recalcula a mano el ranking de pádel (ELO, partidos, ascensos) de un torneo puntual, para
 * partidos que ya tienen resultado cargado pero que en su momento no sumaron nada porque algún
 * integrante todavía no tenía declarada su categoría de pádel (ver PR #126: onMatchWon se salta
 * en silencio si a alguien le falta el perfil de ranking).
 *
 * Reproduce la MISMA lógica que onMatchWon()/win()/lose()/final() en
 * src/padel-ranking/padel-ranking.service.ts — mismas funciones de padel-categories.ts, mismo
 * orden de ronda — así que lo que aplica es indistinguible de si el resultado se hubiera cargado
 * bien desde el principio.
 *
 * Seguridad contra contar dos veces: antes de tocar un partido, si alguno de los cuatro
 * integrantes ya tiene un punto de historial de ELO (PadelEloHistory, razón "win" o "loss") para
 * ESE torneo, se salta el partido entero y avisa — se asume que ya se contó.
 *
 * Uso (dry-run por defecto: no escribe nada, solo muestra qué haría):
 *   npx ts-node scripts/backfill-padel-match-results.ts --club="Club La Trinidad" --tournament="Copa Padel Libre"
 *
 * Para aplicar de verdad:
 *   npx ts-node scripts/backfill-padel-match-results.ts --club="Club La Trinidad" --tournament="Copa Padel Libre" --apply
 */
import { PrismaClient } from '@prisma/client';

import {
  applyLoss,
  categoryOfElo,
  eloDelta,
  FINALS_WINDOW_DAYS,
  isBetter,
  isCategory,
  oneUp,
  shouldPromote,
  startingElo,
} from '../src/padel-ranking/padel-categories';
import type { PadelCategory } from '../src/padel-ranking/padel-categories';

const prisma = new PrismaClient();

function parseArgs(argv: string[]) {
  const get = (name: string) => argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  return { club: get('club'), tournament: get('tournament'), apply: argv.includes('--apply') };
}

const asCategory = (code: string): PadelCategory => (isCategory(code) ? code : '8VA');

type TeamPlayer = { name: string; playerId?: string | null };

/** Copia de PadelRankingService.profilesOfTeam(): perfiles de los integrantes de una pareja. */
async function profilesOfTeam(teamId: string) {
  const team = await prisma.tournamentTeam.findUnique({
    where: { id: teamId },
    select: { entryId: true, players: true },
  });
  if (!team) return [];
  const hashes = new Set<string>();
  const userIds = new Set<string>();
  if (team.entryId) {
    const entry = await prisma.tournamentEntry.findUnique({
      where: { id: team.entryId },
      select: { userId: true, partnerDniHash: true },
    });
    if (entry) {
      userIds.add(entry.userId);
      if (entry.partnerDniHash) hashes.add(entry.partnerDniHash);
    }
  }
  const playerIds = (Array.isArray(team.players) ? (team.players as TeamPlayer[]) : [])
    .map((p) => p.playerId)
    .filter((v): v is string => Boolean(v));
  if (playerIds.length) {
    const rows = await prisma.player.findMany({ where: { id: { in: playerIds } }, select: { dniHash: true } });
    for (const r of rows) if (r.dniHash) hashes.add(r.dniHash);
  }
  if (!hashes.size && !userIds.size) return [];
  return prisma.padelProfile.findMany({
    where: { OR: [{ userId: { in: [...userIds] } }, { dniHash: { in: [...hashes] } }] },
  });
}

async function alreadyCounted(tournamentId: string, profileIds: string[]) {
  if (!profileIds.length) return false;
  const count = await prisma.padelEloHistory.count({
    where: { tournamentId, profileId: { in: profileIds }, reason: { in: ['win', 'loss'] } },
  });
  return count > 0;
}

async function win(id: string, name: string, delta: number, tournamentId: string, apply: boolean) {
  const p = await prisma.padelProfile.findUniqueOrThrow({ where: { id } });
  const elo = p.elo + delta;
  const played = p.matchesPlayed + 1;
  const reached = categoryOfElo(elo);
  const climb = isBetter(reached, p.category);
  console.log(`    GANA ${name}: ELO ${p.elo} -> ${elo} · partidos ${p.matchesPlayed} -> ${played}${climb ? ` · sube a ${reached}` : ''}`);
  if (!apply) return;
  await prisma.padelProfile.update({
    where: { id },
    data: {
      elo,
      matchesPlayed: played,
      matchesWon: { increment: 1 },
      isProvisional: p.isProvisional && played < 3,
      ...(climb && {
        category: reached,
        floorCategory: reached,
        lastCategoryChangeAt: new Date(),
        changes: { create: { fromCategory: p.category, toCategory: reached, reason: 'elo' } },
      }),
      eloHistory: { create: { elo, reason: 'win', tournamentId } },
    },
  });
}

async function lose(id: string, name: string, delta: number, tournamentId: string, apply: boolean) {
  const p = await prisma.padelProfile.findUniqueOrThrow({ where: { id } });
  const played = p.matchesPlayed + 1;
  const elo = applyLoss(p.elo, delta, asCategory(p.floorCategory));
  console.log(`    PIERDE ${name}: ELO ${p.elo} -> ${elo} · partidos ${p.matchesPlayed} -> ${played}`);
  if (!apply) return;
  await prisma.padelProfile.update({
    where: { id },
    data: {
      elo,
      matchesPlayed: played,
      isProvisional: p.isProvisional && played < 3,
      eloHistory: { create: { elo, reason: 'loss', tournamentId } },
    },
  });
}

async function final(
  id: string,
  name: string,
  tournamentId: string,
  kind: 'champion' | 'finalist',
  teamsCount: number,
  apply: boolean,
) {
  console.log(`    ${kind === 'champion' ? 'CAMPEÓN/A' : 'FINALISTA'}: ${name}`);
  if (!apply) return;
  try {
    await prisma.padelResult.create({ data: { profileId: id, tournamentId, kind, teamsCount } });
  } catch {
    console.log('      (ya tenía este resultado de final registrado, no se duplica)');
    return;
  }
  if (kind === 'champion') await prisma.padelProfile.update({ where: { id }, data: { tournamentsWon: { increment: 1 } } });
  const since = new Date(Date.now() - FINALS_WINDOW_DAYS * 86_400_000);
  const finalsInWindow = await prisma.padelResult.count({ where: { profileId: id, createdAt: { gte: since } } });
  const why = shouldPromote({ kind, teamsCount, finalsInWindow });
  if (!why) return;
  const p = await prisma.padelProfile.findUniqueOrThrow({ where: { id } });
  const to = oneUp(asCategory(p.category));
  if (to === p.category) return;
  const elo = Math.max(p.elo, startingElo(to));
  await prisma.padelProfile.update({
    where: { id },
    data: {
      category: to,
      floorCategory: to,
      elo,
      lastCategoryChangeAt: new Date(),
      changes: {
        create: {
          fromCategory: p.category,
          toCategory: to,
          reason: 'promotion',
          note: why === 'champion' ? `Campeón con ${teamsCount} parejas` : 'Dos finales en 60 días',
        },
      },
    },
  });
}

async function run() {
  const { club, tournament, apply } = parseArgs(process.argv.slice(2));
  if (!club || !tournament) {
    console.error('Uso: npx ts-node scripts/backfill-padel-match-results.ts --club="Nombre del club" --tournament="Nombre del torneo" [--apply]');
    process.exit(1);
  }

  const row = await prisma.clubTournament.findFirst({
    where: { sport: 'padel', name: { equals: tournament, mode: 'insensitive' }, club: { name: { equals: club, mode: 'insensitive' } } },
    select: { id: true, name: true, club: { select: { name: true } } },
  });
  if (!row) {
    console.error(`No encontré un torneo de pádel llamado "${tournament}" en "${club}". Revisá el nombre exacto.`);
    process.exit(1);
  }

  console.log(`Torneo: ${row.name} (${row.club.name}) — id ${row.id}`);
  console.log(apply ? '>>> MODO: aplicando cambios de verdad.\n' : '>>> MODO: dry-run, no se escribe nada. Agregá --apply cuando lo verifiques.\n');

  const [matches, teams] = await Promise.all([
    prisma.tournamentMatch.findMany({
      where: { tournamentId: row.id },
      orderBy: [{ round: 'asc' }, { position: 'asc' }],
      select: { id: true, round: true, position: true, teamAId: true, teamBId: true, winnerId: true },
    }),
    prisma.tournamentTeam.findMany({ where: { tournamentId: row.id }, select: { id: true, name: true } }),
  ]);
  const teamName = new Map(teams.map((t) => [t.id, t.name]));
  const maxRound = matches.reduce((m, x) => Math.max(m, x.round), 0);

  for (const m of matches) {
    if (!m.winnerId || !m.teamAId || !m.teamBId) continue; // bye o todavía sin resultado
    const loserTeamId = m.winnerId === m.teamAId ? m.teamBId : m.teamAId;
    console.log(`Ronda ${m.round}, partido ${m.position + 1}: ${teamName.get(m.winnerId) ?? m.winnerId} vs ${teamName.get(loserTeamId) ?? loserTeamId}`);

    const [winners, losers] = await Promise.all([profilesOfTeam(m.winnerId), profilesOfTeam(loserTeamId)]);
    if (!winners.length || !losers.length) {
      console.log('  Sigue sin poder contar: a alguno de los dos integrantes le falta el perfil de ranking.');
      continue;
    }

    const already = await alreadyCounted(row.id, [...winners, ...losers].map((p) => p.id));
    if (already) {
      console.log('  Ya hay un punto de historial de ELO para este torneo en alguno de los perfiles — lo salto para no contar dos veces. Revisar a mano.');
      continue;
    }

    const avg = (list: { elo: number }[]) => list.reduce((n, p) => n + p.elo, 0) / list.length;
    const delta = eloDelta(avg(winners), avg(losers));
    for (const p of winners) await win(p.id, p.displayName, delta, row.id, apply);
    for (const p of losers) await lose(p.id, p.displayName, delta, row.id, apply);

    if (m.round === maxRound) {
      const teamsCount = teams.length;
      for (const p of winners) await final(p.id, p.displayName, row.id, 'champion', teamsCount, apply);
      for (const p of losers) await final(p.id, p.displayName, row.id, 'finalist', teamsCount, apply);
    }
  }

  console.log(apply ? '\nListo, aplicado.' : '\nDry-run terminado: no se escribió nada. Si está bien, corré de nuevo agregando --apply.');
  await prisma.$disconnect();
}

run().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
