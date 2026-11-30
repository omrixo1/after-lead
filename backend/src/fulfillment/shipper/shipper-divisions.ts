export type ShipperDivision = {
  id: number;
  name: string;
  level: number;
  parent_id: number | null;
};

export type DivisionMatch = {
  division: ShipperDivision;
  confident: boolean;
};

export function foldName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]/g, "")
    .replace(
      /\b(gouvernorat|governorate|delegation|délégation|cite|cité)\b/g,
      "",
    )
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = i - 1;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return row[b.length] ?? 0;
}

export function matchDivision(
  name: string | null | undefined,
  options: ShipperDivision[],
): DivisionMatch | null {
  const raw = (name ?? "").trim();
  if (!raw || options.length === 0) return null;
  const exact = options.find((d) => d.name === raw);
  if (exact) return { division: exact, confident: true };
  const folded = foldName(raw);
  const foldedHit = options.find((d) => foldName(d.name) === folded);
  if (foldedHit) return { division: foldedHit, confident: true };

  let best: { division: ShipperDivision; distance: number } | null = null;
  for (const option of options) {
    const distance = levenshtein(folded, foldName(option.name));
    if (!best || distance < best.distance)
      best = { division: option, distance };
  }
  if (!best) return null;
  const target = foldName(best.division.name);
  const limit = target.length <= 5 ? 1 : 2;
  if (best.distance <= limit)
    return { division: best.division, confident: true };
  return { division: best.division, confident: false };
}

/**
 * Our official délégation names (open-admin-data) that Shipper spells differently. Keys: folded gouvernorat |
 * folded délégation; values: Shipper's exact name. Only unambiguous one-to-one (or merged-name) cases: a délégation
 * Shipper has no equivalent for stays out and is asked to the user (« Délégation à préciser »), never guessed.
 */
const SHIPPER_DELEGATION_ALIASES: Record<string, string> = {
  "ariana|ariana medina": "Ariana Ville",
  "ariana|kalaat el andalous": "Kalaat Landlous",
  "ariana|soukra": "La Soukra",
  "ben arous|boumhel": "Bou Mhel El Bassatine",
  "gabes|hamma": "El Hamma",
  "gabes|matmata nouvelle": "Nouvelle Matmata",
  "gabes|metouia": "El Metouia",
  "gafsa|guetar": "El Guettar",
  "gafsa|ksar": "El Ksar",
  "gafsa|mdhilla": "El Mdhilla",
  "kairouan|alaa": "El Ala",
  "kasserine|ayoun": "El Ayoun",
  "kasserine|ezzouhour": "Ezzouhour (Kasserine)",
  "kebili|douz nord": "Douz",
  "kebili|douz sud": "Douz",
  "kebili|faouar": "El Faouar",
  "le kef|kalaa khesba": "Kalaa El Khasba",
  "le kef|kef est": "Le Kef Est",
  "le kef|kef ouest": "Le Kef Ouest",
  "le kef|ksour": "El Ksour",
  "mahdia|chebba": "La Chebba",
  "medenine|djerba ajim": "Ajim",
  "medenine|djerba midoun": "Midoun",
  "medenine|houmt souk": "Houmet Essouk",
  "nabeul|hammam ghezaz": "Hammam El Ghezaz",
  "nabeul|haouaria": "El Haouaria",
  "sfax|el ghraiba": "Ghraiba",
  "sfax|hencha": "El Hencha",
  "sfax|sfax medina": "Sfax Ville",
  "sidi bouzid|bir el hfay": "Bir El Haffey",
  "siliana|bourouis": "Sidi Bou Rouis",
  "sousse|kalaa kebira": "Kalaa El Kebira",
  "sousse|sousse medina": "Sousse Ville",
  "tunis|bardo": "Le Bardo",
  "tunis|ezzouhour": "Ezzouhour (Tunis)",
  "tunis|hrairia": "El Hrairia",
  "tunis|kabaria": "El Kabbaria",
  "tunis|medina": "La Medina",
  "tunis|omrane": "El Omrane",
  "tunis|omrane superieur": "El Omrane Superieur",
  "zaghouan|fahs": "El Fahs",
  "zaghouan|zriba": "Hammam Zriba",
};

/** Shipper's gouvernorat spellings that differ from ours (folded key → Shipper name). */
const SHIPPER_GOVERNORATE_ALIASES: Record<string, string> = {
  manouba: "La Manouba",
};

function aliasMatch(
  name: string | null | undefined,
  options: ShipperDivision[],
  wanted: string | undefined,
): DivisionMatch | null {
  if (!name || !wanted) return null;
  const hit = options.find((d) => d.name === wanted);
  return hit ? { division: hit, confident: true } : null;
}

export type AddressResolution = {
  division1: string | null;
  division2: string | null;
  needsDelegation: boolean;
};

export function resolveShipperAddress(args: {
  governorate: string | null | undefined;
  city: string | null | undefined;
  storedDivision2?: string | null;
  level1: ShipperDivision[];
  level2ByParent: Map<number, ShipperDivision[]>;
}): AddressResolution {
  const gov =
    aliasMatch(
      args.governorate,
      args.level1,
      SHIPPER_GOVERNORATE_ALIASES[foldName(args.governorate ?? "")],
    ) ?? matchDivision(args.governorate, args.level1);
  if (!gov?.confident) {
    return { division1: null, division2: null, needsDelegation: true };
  }
  const children = args.level2ByParent.get(gov.division.id) ?? [];
  const stored = matchDivision(args.storedDivision2, children);
  if (stored?.confident) {
    return {
      division1: gov.division.name,
      division2: stored.division.name,
      needsDelegation: false,
    };
  }
  const aliasKey = `${foldName(args.governorate ?? "")}|${foldName(args.city ?? "")}`;
  const city =
    aliasMatch(args.city, children, SHIPPER_DELEGATION_ALIASES[aliasKey]) ??
    matchDivision(args.city, children);
  if (city?.confident) {
    return {
      division1: gov.division.name,
      division2: city.division.name,
      needsDelegation: false,
    };
  }
  return {
    division1: gov.division.name,
    division2: null,
    needsDelegation: true,
  };
}
