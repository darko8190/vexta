/**
 * Every kind of thing a person can own that a company works on, and what each one asks.
 *
 * The common fields map onto the asset record every company already reads (make, model, year,
 * serial, reference, usage); what only one kind has — the units of an apartment block, the
 * capacity of a water heater — is asked as a detail and kept in the notes.
 */
export interface AssetKind {
  name: string;
  group: string;
  /** An example name for the asset itself. */
  example: string;
  make?: boolean;
  model?: boolean;
  /** The label of the year field, when this kind has one. */
  year?: string;
  serial?: string;
  reference?: string;
  usageUnit?: "km" | "heures";
  details?: { label: string; placeholder?: string }[];
}

const vehicle = (name: string, example: string, extra: Partial<AssetKind> = {}): AssetKind => ({
  name,
  group: "Véhicules",
  example,
  make: true,
  model: true,
  year: "Année",
  serial: "NIV (numéro d'identification du véhicule)",
  reference: "Plaque d'immatriculation",
  usageUnit: "km",
  ...extra,
});

const building = (name: string, example: string, details: AssetKind["details"] = []): AssetKind => ({
  name,
  group: "Bâtiments et terrains",
  example,
  year: "Année de construction",
  reference: "Numéro de lot (cadastre)",
  details: [{ label: "Adresse", placeholder: "123, rue Principale, Sherbrooke" }, ...details],
});

const installed = (name: string, example: string, details: AssetKind["details"] = [], extra: Partial<AssetKind> = {}): AssetKind => ({
  name,
  group: "Équipements du bâtiment",
  example,
  make: true,
  model: true,
  year: "Année d'installation",
  serial: "Numéro de série",
  details: [...details, { label: "Emplacement", placeholder: "Sous-sol, toit, cour arrière…" }],
  ...extra,
});

const machine = (name: string, example: string, extra: Partial<AssetKind> = {}): AssetKind => ({
  name,
  group: "Machinerie et outils",
  example,
  make: true,
  model: true,
  year: "Année",
  serial: "Numéro de série",
  reference: "Numéro d'unité",
  usageUnit: "heures",
  ...extra,
});

const device = (name: string, example: string): AssetKind => ({
  name,
  group: "Appareils et électronique",
  example,
  make: true,
  model: true,
  year: "Année d'achat",
  serial: "Numéro de série",
});

export const assetKinds: AssetKind[] = [
  vehicle("Voiture", "Ma Civic"),
  vehicle("VUS ou fourgonnette", "Le RAV4"),
  vehicle("Camionnette (pick-up)", "Le F-150"),
  vehicle("Camion lourd", "Le 10 roues", { details: [{ label: "Poids nominal brut (kg)" }] }),
  vehicle("Moto", "Ma moto"),
  vehicle("VTT ou côte-à-côte", "Le quatre-roues"),
  vehicle("Motoneige", "La motoneige"),
  vehicle("Véhicule récréatif (VR)", "Le motorisé", { details: [{ label: "Longueur (pi)" }] }),
  vehicle("Roulotte ou caravane", "La roulotte", { usageUnit: undefined, serial: "NIV ou numéro de série", details: [{ label: "Longueur (pi)" }] }),
  vehicle("Remorque", "La remorque fermée", { usageUnit: undefined, serial: "NIV ou numéro de série", details: [{ label: "Capacité (kg)" }] }),
  vehicle("Bateau", "Le ponton", {
    serial: "Numéro de coque",
    reference: "Numéro d'immatriculation",
    usageUnit: "heures",
    details: [{ label: "Moteur", placeholder: "Mercury 115 HP" }, { label: "Longueur (pi)" }],
  }),
  vehicle("Motomarine", "Le Sea-Doo", { serial: "Numéro de coque", reference: "Numéro d'immatriculation", usageUnit: "heures" }),

  building("Maison", "La maison", [{ label: "Superficie habitable (pi²)" }, { label: "Étages" }]),
  building("Condo", "Le condo", [{ label: "Numéro d'unité" }, { label: "Superficie (pi²)" }]),
  building("Chalet", "Le chalet", [{ label: "Superficie (pi²)" }, { label: "Source d'eau", placeholder: "Puits, lac, aqueduc" }]),
  building("Duplex, triplex ou plex", "Le triplex", [{ label: "Logements" }, { label: "Étages" }]),
  building("Bloc appartements", "Le bloc de la rue Wellington", [{ label: "Logements" }, { label: "Étages" }, { label: "Stationnements" }]),
  building("Immeuble commercial", "Le local du centre-ville", [{ label: "Superficie (pi²)" }, { label: "Locaux" }]),
  building("Bâtiment industriel", "L'entrepôt", [{ label: "Superficie (pi²)" }, { label: "Portes de garage" }]),
  building("Bâtiment agricole", "La grange", [{ label: "Usage", placeholder: "Étable, grange, serre…" }, { label: "Superficie (pi²)" }]),
  building("Garage ou remise", "Le garage détaché", [{ label: "Superficie (pi²)" }]),
  building("Terrain", "Le terrain du lac", [{ label: "Superficie (pi² ou acres)" }]),

  installed("Thermopompe ou climatiseur", "La thermopompe murale", [{ label: "Capacité (BTU)" }]),
  installed("Fournaise ou chaudière", "La fournaise", [{ label: "Énergie", placeholder: "Électricité, mazout, gaz, bois" }]),
  installed("Chauffe-eau", "Le chauffe-eau", [{ label: "Capacité (gallons)" }, { label: "Énergie", placeholder: "Électricité, gaz" }]),
  installed("Échangeur d'air", "L'échangeur d'air"),
  installed("Piscine", "La piscine", [{ label: "Type", placeholder: "Creusée, hors-terre" }, { label: "Dimensions" }]),
  installed("Spa", "Le spa", [{ label: "Places" }]),
  installed("Génératrice", "La génératrice", [{ label: "Puissance (kW)" }], { usageUnit: "heures" }),
  installed("Panneau électrique", "Le panneau principal", [{ label: "Ampérage" }]),
  installed("Système d'alarme ou caméras", "Le système d'alarme"),
  installed("Foyer ou poêle à bois", "Le poêle à bois", [{ label: "Combustible", placeholder: "Bois, granules, gaz" }]),
  installed("Porte de garage", "La porte de garage"),
  installed("Ascenseur", "L'ascenseur", [{ label: "Capacité (kg)" }]),
  installed("Système septique ou puits", "La fosse septique", [{ label: "Type" }]),
  installed("Toiture", "Le toit", [{ label: "Revêtement", placeholder: "Bardeaux, membrane, tôle" }]),

  machine("Machinerie lourde", "La pelle mécanique"),
  machine("Tracteur ou équipement agricole", "Le tracteur"),
  machine("Chariot élévateur", "Le chariot élévateur"),
  machine("Tracteur à pelouse ou tondeuse", "Le tracteur à pelouse"),
  machine("Souffleuse à neige", "La souffleuse"),
  machine("Compresseur", "Le compresseur"),
  machine("Outillage", "La scie à table", { usageUnit: undefined, reference: undefined }),

  device("Électroménager", "Le réfrigérateur"),
  device("Ordinateur ou électronique", "Le portable"),
  device("Téléphone ou tablette", "Mon téléphone"),
  device("Instrument de musique", "Le piano"),

  {
    name: "Autre",
    group: "Autre",
    example: "Ce que c'est",
    make: true,
    model: true,
    year: "Année",
    serial: "Numéro de série",
    reference: "Autre numéro",
  },
];

export const assetKindGroups = Array.from(new Set(assetKinds.map((kind) => kind.group)));
