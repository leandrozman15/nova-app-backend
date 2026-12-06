import type { PrismaService } from '../prisma/prisma.service';

/**
 * Competencias vivas de un club (las del fixture real en Prisma, las mismas que
 * alimentan las tarjetas de partidos): tabla y fixture listos para la pantalla
 * de familias, sin que el padre toque los endpoints de administración de ligas.
 */

type Row = {
  id: string;
  teamId: string;
  teamName: string;
  teamLogo: string;
  isInternal: boolean;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
};

export type LiveCompetition = {
  id: string;
  name: string;
  divisionName: string;
  format: string;
  live: true;
  leagueId: string;
  tournamentId: string | null;
  createdAt: string;
  /** Equipos del club en esta competencia (para "mis próximos partidos"). */
  clubTeamIds: string[];
  standings: Row[];
  matches: Array<{
    id: string;
    round: number | null;
    phase: string | null;
    date: string;
    status: string;
    homeParticipantId: string;
    awayParticipantId: string;
    homeParticipantName: string;
    awayParticipantName: string;
    homeParticipantLogo: string;
    awayParticipantLogo: string;
    homeScore: number;
    awayScore: number;
    notes: string | null;
    busDepartureTime: null;
  }>;
};

export async function loadLiveClubCompetitions(
  prisma: PrismaService,
  companyId: string,
  clubId: string,
): Promise<LiveCompetition[]> {
  const teams = await prisma.team.findMany({
    where: { companyId, clubId },
    select: { id: true },
  });
  if (teams.length === 0) return [];
  const clubTeamIds = new Set(teams.map((t) => t.id));

  const matches = await prisma.match.findMany({
    where: {
      companyId,
      OR: [
        { homeTeamId: { in: [...clubTeamIds] } },
        { awayTeamId: { in: [...clubTeamIds] } },
      ],
    },
    include: {
      homeTeam: { select: { id: true, name: true } },
      awayTeam: { select: { id: true, name: true } },
      tournament: {
        select: { id: true, name: true, category: true, formatType: true, createdAt: true },
      },
      league: { select: { id: true, name: true, season: true, createdAt: true } },
    },
    orderBy: { scheduledAt: 'asc' },
  });
  if (matches.length === 0) return [];

  type M = (typeof matches)[number];
  const grupos = new Map<string, M[]>();
  for (const m of matches) {
    const key = `${m.leagueId}:${m.tournamentId ?? ''}`;
    grupos.set(key, [...(grupos.get(key) ?? []), m]);
  }

  const out: LiveCompetition[] = [];
  for (const lista of grupos.values()) {
    const first = lista[0];
    // Tabla: solo fase liga/grupos jugada, con todos los equipos que aparecen en el fixture.
    const tabla = new Map<string, Row>();
    const fila = (id: string, name: string): Row => {
      const f = tabla.get(id) ?? {
        id,
        teamId: id,
        teamName: name,
        teamLogo: '',
        isInternal: false,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        points: 0,
      };
      tabla.set(id, f);
      return f;
    };
    for (const m of lista) {
      fila(m.homeTeamId, m.homeTeam.name);
      fila(m.awayTeamId, m.awayTeam.name);
    }
    for (const m of lista) {
      if (m.status !== 'played') continue;
      if (m.stage === 'knockout' || m.stage === 'third_place') continue;
      const h = fila(m.homeTeamId, m.homeTeam.name);
      const a = fila(m.awayTeamId, m.awayTeam.name);
      h.played += 1;
      a.played += 1;
      h.goalsFor += m.homeScore;
      h.goalsAgainst += m.awayScore;
      a.goalsFor += m.awayScore;
      a.goalsAgainst += m.homeScore;
      if (m.homeScore > m.awayScore) {
        h.won += 1;
        a.lost += 1;
        h.points += 3;
      } else if (m.homeScore < m.awayScore) {
        a.won += 1;
        h.lost += 1;
        a.points += 3;
      } else {
        h.drawn += 1;
        a.drawn += 1;
        h.points += 1;
        a.points += 1;
      }
    }

    const nombre = first.tournament?.name ?? first.league.name;
    const division = [first.tournament?.category, first.league.season]
      .filter(Boolean)
      .join(' · ');
    out.push({
      id: `live:${first.leagueId}:${first.tournamentId ?? 'liga'}`,
      name: nombre,
      divisionName: division || first.league.name,
      format: first.tournament?.formatType ?? 'league',
      live: true,
      leagueId: first.leagueId,
      tournamentId: first.tournamentId ?? null,
      createdAt: (first.tournament?.createdAt ?? first.league.createdAt).toISOString(),
      clubTeamIds: [
        ...new Set(
          lista
            .flatMap((m) => [m.homeTeamId, m.awayTeamId])
            .filter((id) => clubTeamIds.has(id)),
        ),
      ],
      standings: [...tabla.values()].sort(
        (x, y) =>
          y.points - x.points ||
          y.goalsFor - y.goalsAgainst - (x.goalsFor - x.goalsAgainst),
      ),
      matches: lista.map((m) => ({
        id: m.id,
        round: m.round ?? null,
        phase: m.stage ?? null,
        date: m.scheduledAt.toISOString(),
        status: m.status,
        homeParticipantId: m.homeTeamId,
        awayParticipantId: m.awayTeamId,
        homeParticipantName: m.homeTeam.name,
        awayParticipantName: m.awayTeam.name,
        homeParticipantLogo: '',
        awayParticipantLogo: '',
        homeScore: m.homeScore,
        awayScore: m.awayScore,
        notes: null,
        busDepartureTime: null,
      })),
    });
  }
  return out;
}
