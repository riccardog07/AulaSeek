/**
 * Calendario festività nazionali italiane, patrono di Napoli (San Gennaro)
 * e sospensioni didattiche UNINA (Natale, Pasqua, pausa estiva).
 */

const FIXED_HOLIDAYS: Record<string, string> = {
  "01-01": "Capodanno",
  "01-06": "Epifania",
  "04-25": "Festa della Liberazione",
  "05-01": "Festa dei Lavoratori",
  "06-02": "Festa della Repubblica",
  "08-15": "Ferragosto",
  "09-19": "San Gennaro",
  "11-01": "Ognissanti",
  "12-08": "Immacolata Concezione",
  "12-25": "Natale",
  "12-26": "Santo Stefano",
};

/** Calcolo della Domenica di Pasqua (calendario gregoriano, algoritmo di Meeus/Jones/Butcher). */
function getEasterSundayUTC(year: number): number {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3=Mar, 4=Apr
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return Date.UTC(year, month - 1, day);
}

/**
 * Restituisce il nome della festività o sospensione didattica UNINA per `YYYY-MM-DD`,
 * oppure `null` se è un giorno lavorativo/didattico normale.
 */
export function getHolidayName(dateStr: string): string | null {
  if (!dateStr || dateStr.length < 10) return null;
  const [y, m, d] = dateStr.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;

  const mmdd = `${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

  // 1. Festività fisse (nazionali + San Gennaro)
  if (FIXED_HOLIDAYS[mmdd]) {
    return FIXED_HOLIDAYS[mmdd];
  }

  // 2. Vacanze di Natale UNINA (24 dicembre – 6 gennaio inclusi)
  if ((m === 12 && d >= 24) || (m === 1 && d <= 6)) {
    return "Vacanze di Natale";
  }

  // 3. Pausa estiva UNINA (tutto agosto)
  if (m === 8) {
    return "Pausa estiva";
  }

  // 4. Pasqua e sospensione pasquale UNINA (Giovedì Santo – Martedì dopo Pasqua)
  const targetMs = Date.UTC(y, m - 1, d);
  const easterMs = getEasterSundayUTC(y);
  const deltaDays = Math.round((targetMs - easterMs) / 86_400_000);
  if (deltaDays === 0) return "Pasqua";
  if (deltaDays === 1) return "Lunedì dell'Angelo";
  if (deltaDays >= -3 && deltaDays <= 2) return "Vacanze di Pasqua";

  return null;
}

export function isUniversityHoliday(dateStr: string): boolean {
  return getHolidayName(dateStr) !== null;
}

/** Riconosce eventuali eventi-segnaposto di EasyAcademy tipo "Festività: Natale". */
export function isHolidayCourseName(courseName: string): boolean {
  if (!courseName) return false;
  return /^\s*(festivit[àa]\b|chiusura\s+(ateneo|festiv|nataliz|estiv))/i.test(courseName);
}
