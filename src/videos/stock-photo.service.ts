import { Injectable, Logger } from '@nestjs/common';

/**
 * Fondos de archivo (Pexels/Pixabay) para cuando el club no tiene foto propia (portada,
 * cancha, evento). Pensado para Reels verticales: pide orientación "portrait"/"vertical" y
 * traduce el deporte a un término de búsqueda que funcione bien en inglés (Pexels indexa
 * mejor en inglés) y en español (Pixabay entiende bastante bien los dos).
 */
const SPORT_QUERY_EN: Record<string, string> = {
  futbol: 'soccer field stadium',
  futbol_5: 'five a side soccer turf field',
  futsal: 'futsal indoor court',
  padel: 'padel court',
  tenis: 'tennis court',
  basquet: 'basketball court',
  voley: 'volleyball court',
  natacion: 'swimming pool lanes',
  hockey: 'field hockey pitch',
  rugby: 'rugby field',
  handball: 'handball court',
  polideportivo: 'sports complex arena',
};

function translateSport(sport?: string | null): string | null {
  if (!sport) return null;
  const key = sport.trim().toLowerCase();
  return SPORT_QUERY_EN[key] ?? `${key.replace(/_/g, ' ')} sports field`;
}

@Injectable()
export class StockPhotoService {
  private readonly logger = new Logger(StockPhotoService.name);

  /** Arma una consulta "bien buscada": deporte + lo que se está promocionando, en inglés. */
  queryFor(opts: { sport?: string | null; hint?: string | null; fallback: string }) {
    const sportTerm = translateSport(opts.sport);
    if (sportTerm && opts.hint) return `${sportTerm} ${opts.hint}`;
    if (sportTerm) return sportTerm;
    if (opts.hint) return opts.hint;
    return opts.fallback;
  }

  /** Primera foto vertical que encuentre en Pexels; si no hay clave o no hay resultados, prueba Pixabay. */
  async find(query: string): Promise<string | null> {
    const pexels = await this.fromPexels(query);
    if (pexels) return pexels;
    return this.fromPixabay(query);
  }

  private async fromPexels(query: string): Promise<string | null> {
    const key = process.env.PEXELS_API_KEY?.trim();
    if (!key) return null;
    try {
      const res = await fetch(
        `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&orientation=portrait&size=large&per_page=6`,
        { headers: { Authorization: key }, signal: AbortSignal.timeout(6000) },
      );
      if (!res.ok) return null;
      const json: any = await res.json();
      const photo = (json.photos ?? [])[0];
      return photo?.src?.large2x ?? photo?.src?.large ?? photo?.src?.original ?? null;
    } catch (err: any) {
      this.logger.warn(`Pexels falló para "${query}": ${err?.message ?? err}`);
      return null;
    }
  }

  private async fromPixabay(query: string): Promise<string | null> {
    const key = process.env.PIXABAY_API_KEY?.trim();
    if (!key) return null;
    try {
      const res = await fetch(
        `https://pixabay.com/api/?key=${key}&q=${encodeURIComponent(query)}&image_type=photo&orientation=vertical&safesearch=true&per_page=6`,
        { signal: AbortSignal.timeout(6000) },
      );
      if (!res.ok) return null;
      const json: any = await res.json();
      const hit = (json.hits ?? [])[0];
      return hit?.largeImageURL ?? hit?.webformatURL ?? null;
    } catch (err: any) {
      this.logger.warn(`Pixabay falló para "${query}": ${err?.message ?? err}`);
      return null;
    }
  }
}
