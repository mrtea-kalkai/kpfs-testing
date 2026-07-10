// Departemente und Verwaltungseinheiten Konfiguration
// Quelle: KPFS_Departemente-VE_20260423.xlsx (Sheet "Import", IMPORT-Tabelle)
// Basis: SR 172.010.1 - Regierungs- und Verwaltungsorganisationsverordnung (RVOV)

export interface Departement {
  kuerzel: string;
  name: string;
}

export interface Verwaltungseinheit {
  kuerzel: string;
  name: string;
  departementKuerzel: string;
}

// Liste aller Departemente (gemäss IMPORT-Tabelle)
export const DEPARTEMENTE: Departement[] = [
  { kuerzel: "B&G", name: "Bundesbehörden und Gerichte" },
  { kuerzel: "EDA", name: "Eidgenössisches Departement für auswärtige Angelegenheiten" },
  { kuerzel: "EDI", name: "Eidgenössisches Department des Innern" },
  { kuerzel: "EFD", name: "Eidgenössisches Finanzdepartement" },
  { kuerzel: "EJPD", name: "Eidgenössisches Justiz- und Polizeidepartment" },
  { kuerzel: "UVEK", name: "Eidgenössisches Department für Umwelt, Verkehr, Energie und Kommunikation" },
  { kuerzel: "VBS", name: "Eidgenössisches Department für Verteidigung, Bevölkerungsschutz und Sport" },
  { kuerzel: "WBF", name: "Eidgenössisches Departement für Wirtschaft, Bildung und Forschung" },
];

// Liste aller Verwaltungseinheiten (gemäss IMPORT-Tabelle)
export const VERWALTUNGSEINHEITEN: Verwaltungseinheit[] = [
  // B&G - Bundesbehörden und Gerichte
  { kuerzel: "AB-BA", name: "Aufsichtsbehörde über die Bundesanwaltschaft", departementKuerzel: "B&G" },
  { kuerzel: "BA", name: "Bundesanwaltschaft", departementKuerzel: "B&G" },
  { kuerzel: "BGer", name: "Bundesgericht", departementKuerzel: "B&G" },
  { kuerzel: "BK", name: "Bundeskanzlei", departementKuerzel: "B&G" },
  { kuerzel: "BPatGer", name: "Bundespatentgericht", departementKuerzel: "B&G" },
  { kuerzel: "BR", name: "Bundesrat", departementKuerzel: "B&G" },
  { kuerzel: "BStGer", name: "Bundesstrafgericht", departementKuerzel: "B&G" },
  { kuerzel: "BVers", name: "Bundesversammlung", departementKuerzel: "B&G" },
  { kuerzel: "BVGer", name: "Bundesverwaltungsgericht", departementKuerzel: "B&G" },

  // EDA - Eidgenössisches Departement für auswärtige Angelegenheiten
  { kuerzel: "GS-EDA", name: "Generalsekretariat EDA", departementKuerzel: "EDA" },
  { kuerzel: "STS-EDA", name: "Staatssekretariat EDA", departementKuerzel: "EDA" },
  { kuerzel: "DV", name: "Direktion für Völkerrecht", departementKuerzel: "EDA" },
  { kuerzel: "DEZA", name: "Direktion für Entwicklung und Zusammenarbeit", departementKuerzel: "EDA" },
  { kuerzel: "DR", name: "Direktion für Ressourcen", departementKuerzel: "EDA" },
  { kuerzel: "KD", name: "Konsularische Direktion", departementKuerzel: "EDA" },

  // EDI - Eidgenössisches Department des Innern
  { kuerzel: "BAG", name: "Bundesamt für Gesundheit", departementKuerzel: "EDI" },
  { kuerzel: "BAK", name: "Bundesamt für Kultur", departementKuerzel: "EDI" },
  { kuerzel: "BAR", name: "Schweizerisches Bundesarchiv", departementKuerzel: "EDI" },
  { kuerzel: "BFS", name: "Bundesamt für Statistik", departementKuerzel: "EDI" },
  { kuerzel: "BLV", name: "Bundesamt für Lebensmittelsicherheit und Veterinärwesen", departementKuerzel: "EDI" },
  { kuerzel: "BSV", name: "Bundesamt für Sozialversicherungen", departementKuerzel: "EDI" },
  { kuerzel: "EBG", name: "Eidgenössisches Büro für die Gleichstellung von Frau und Mann", departementKuerzel: "EDI" },
  { kuerzel: "GS-EDI", name: "Generalsekretariat EDI", departementKuerzel: "EDI" },
  { kuerzel: "MeteoSchweiz", name: "Bundesamt für Meteorologie und Klimatologie", departementKuerzel: "EDI" },
  { kuerzel: "SNM", name: "Schweizerisches Nationalmuseum", departementKuerzel: "EDI" },
  { kuerzel: "Compenswiss", name: "Ausgleichsfonds AHV/IV/EO", departementKuerzel: "EDI" },
  { kuerzel: "Swissmedic", name: "Schweizerisches Heilmittelinstitut", departementKuerzel: "EDI" },

  // EFD - Eidgenössisches Finanzdepartement
  { kuerzel: "BAZG", name: "Bundesamt für Zoll und Grenzsicherheit", departementKuerzel: "EFD" },
  { kuerzel: "BBL", name: "Bundesamt für Bauten und Logistik", departementKuerzel: "EFD" },
  { kuerzel: "BIT", name: "Bundesamt für Informatik und Telekommunikation", departementKuerzel: "EFD" },
  { kuerzel: "EFK", name: "Eidgenössische Finanzkontrolle", departementKuerzel: "EFD" },
  { kuerzel: "EFV", name: "Eidgenössische Finanzverwaltung", departementKuerzel: "EFD" },
  { kuerzel: "EPA", name: "Eidgenössisches Personalamt", departementKuerzel: "EFD" },
  { kuerzel: "ESTV", name: "Eidgenössische Steuerverwaltung", departementKuerzel: "EFD" },
  { kuerzel: "FINMA", name: "Eidgenössische Finanzmarktaufsicht", departementKuerzel: "EFD" },
  { kuerzel: "GS-EFD", name: "Generalsekretariat EFD", departementKuerzel: "EFD" },
  { kuerzel: "PUBLICA", name: "Pensionskasse des Bundes", departementKuerzel: "EFD" },
  { kuerzel: "SIF", name: "Staatssekretariat für internationale Finanzfragen", departementKuerzel: "EFD" },

  // EJPD - Eidgenössisches Justiz- und Polizeidepartment
  { kuerzel: "BJ", name: "Bundesamt für Justiz", departementKuerzel: "EJPD" },
  { kuerzel: "fedpol", name: "Bundesamt für Polizei", departementKuerzel: "EJPD" },
  { kuerzel: "GS-EJPD", name: "Generalsekretariat EJPD", departementKuerzel: "EJPD" },
  { kuerzel: "IGE", name: "Eidgenössisches Institut für Geistiges Eigentum", departementKuerzel: "EJPD" },
  { kuerzel: "METAS", name: "Eidgenössisches Institut für Metrologie", departementKuerzel: "EJPD" },
  { kuerzel: "RAB", name: "Eidgenössische Revisionsaufsichtsbehörde", departementKuerzel: "EJPD" },
  { kuerzel: "SEM", name: "Staatssekretariat für Migration", departementKuerzel: "EJPD" },
  { kuerzel: "ÜPF", name: "Dienst Überwachung Post- und Fernmeldeverkehr", departementKuerzel: "EJPD" },
  { kuerzel: "SIR", name: "Schweizerisches Institut für Rechtsvergleichung", departementKuerzel: "EJPD" },

  // UVEK - Eidgenössisches Department für Umwelt, Verkehr, Energie und Kommunikation
  { kuerzel: "ARE", name: "Bundesamt für Raumentwicklung", departementKuerzel: "UVEK" },
  { kuerzel: "ASTRA", name: "Bundesamt für Strassen", departementKuerzel: "UVEK" },
  { kuerzel: "BAFU", name: "Bundesamt für Umwelt", departementKuerzel: "UVEK" },
  { kuerzel: "BAKOM", name: "Bundesamt für Kommunikation", departementKuerzel: "UVEK" },
  { kuerzel: "BAV", name: "Bundesamt für Verkehr", departementKuerzel: "UVEK" },
  { kuerzel: "BAZL", name: "Bundesamt für Zivilluftfahrt", departementKuerzel: "UVEK" },
  { kuerzel: "BFE", name: "Bundesamt für Energie", departementKuerzel: "UVEK" },
  { kuerzel: "ENSI", name: "Eidgenössisches Nuklearsicherheitsinspektorat", departementKuerzel: "UVEK" },
  { kuerzel: "STENFO", name: "Stilllegungs- und Entsorgungsfonds für Kernanlagen", departementKuerzel: "UVEK" },
  { kuerzel: "GS-UVEK", name: "Generalsekretariat UVEK", departementKuerzel: "UVEK" },
  { kuerzel: "TVS", name: "Schweizerische Trassenvergabestelle", departementKuerzel: "UVEK" },

  // VBS - Eidgenössisches Department für Verteidigung, Bevölkerungsschutz und Sport
  { kuerzel: "AB-ND", name: "Unabhängige Aufsichtsbehörde über die nachrichtendienstlichen Tätigkeiten", departementKuerzel: "VBS" },
  { kuerzel: "armasuisse", name: "Bundesamt für Rüstung", departementKuerzel: "VBS" },
  { kuerzel: "BABS", name: "Bundesamt für Bevölkerungsschutz", departementKuerzel: "VBS" },
  { kuerzel: "BACS", name: "Bundesamt für Cybersicherheit", departementKuerzel: "VBS" },
  { kuerzel: "BASPO", name: "Bundesamt für Sport", departementKuerzel: "VBS" },
  { kuerzel: "GS-VBS", name: "Generalsekretariat VBS", departementKuerzel: "VBS" },
  { kuerzel: "NDB", name: "Nachrichtendienst des Bundes", departementKuerzel: "VBS" },
  { kuerzel: "SEPOS", name: "Staatssekretariat für Sicherheitspolitik", departementKuerzel: "VBS" },
  { kuerzel: "swisstopo", name: "Bundesamt für Landestopografie", departementKuerzel: "VBS" },
  { kuerzel: "OA", name: "Oberauditorat", departementKuerzel: "VBS" },
  { kuerzel: "A Stab", name: "Armeestab", departementKuerzel: "VBS" },
  { kuerzel: "Kdo Op", name: "Kommando Operationen", departementKuerzel: "VBS" },
  { kuerzel: "LBA", name: "Logistikbasis der Armee", departementKuerzel: "VBS" },
  { kuerzel: "Kdo Cy", name: "Kommando Cyber", departementKuerzel: "VBS" },
  { kuerzel: "Kdo Ausb", name: "Kommando Ausbildung", departementKuerzel: "VBS" },

  // WBF - Eidgenössisches Departement für Wirtschaft, Bildung und Forschung
  { kuerzel: "BLW", name: "Bundesamt für Landwirtschaft", departementKuerzel: "WBF" },
  { kuerzel: "BWL", name: "Bundesamt für wirtschaftliche Landesversorgung", departementKuerzel: "WBF" },
  { kuerzel: "BWO", name: "Bundesamt für Wohnungswesen", departementKuerzel: "WBF" },
  { kuerzel: "EHB", name: "Eidgenössische Hochschule für Berufsbildung", departementKuerzel: "WBF" },
  { kuerzel: "ETHL", name: "Eidgenössische Technische Hochschule Lausanne", departementKuerzel: "WBF" },
  { kuerzel: "ETH-Bereich", name: "Bereich der Eidgenössischen Technischen Hochschulen", departementKuerzel: "WBF" },
  { kuerzel: "ETHZ", name: "Eidgenössische Technische Hochschule Zürich", departementKuerzel: "WBF" },
  { kuerzel: "GS-WBF", name: "Generalsekretariat WBF", departementKuerzel: "WBF" },
  { kuerzel: "Innosuisse", name: "Schweizerische Agentur für Innovationsförderung", departementKuerzel: "WBF" },
  { kuerzel: "SBFI", name: "Staatssekretariat für Bildung, Forschung und Innovation", departementKuerzel: "WBF" },
  { kuerzel: "SECO", name: "Staatssekretariat für Wirtschaft", departementKuerzel: "WBF" },
  { kuerzel: "WSL", name: "Eidgenössische Forschungsanstalt für Wald, Schnee und Landschaft", departementKuerzel: "WBF" },
  { kuerzel: "ZIVI", name: "Bundesamt für Zivildienst", departementKuerzel: "WBF" },
  { kuerzel: "PUE", name: "Preisüberwachung", departementKuerzel: "WBF" },
  { kuerzel: "ST", name: "Schweiz Tourismus", departementKuerzel: "WBF" },
  { kuerzel: "SGH", name: "Schweizerische Gesellschaft für Hotelkredit", departementKuerzel: "WBF" },
  { kuerzel: "SERV", name: "Schweizerische Exportrisikoversicherung", departementKuerzel: "WBF" },
  { kuerzel: "PSI", name: "Paul-Scherrer-Institut", departementKuerzel: "WBF" },
  { kuerzel: "EMPA", name: "Eidgenössische Materialprüfungs- und Forschungsanstalt", departementKuerzel: "WBF" },
  { kuerzel: "EAWAG", name: "Eidgenössische Anstalt für Wasserversorgung, Abwasserreinigung und Gewässerschutz", departementKuerzel: "WBF" },
  { kuerzel: "SIFEM AG", name: "Swiss Investment Fund for Emerging Markets", departementKuerzel: "WBF" },
];

export function getVerwaltungseinheitenByDepartement(departementKuerzel: string): Verwaltungseinheit[] {
  return VERWALTUNGSEINHEITEN.filter(ve => ve.departementKuerzel === departementKuerzel);
}

export function getDepartementName(kuerzel: string): string {
  const dep = DEPARTEMENTE.find(d => d.kuerzel === kuerzel);
  return dep ? dep.name : kuerzel;
}

export function getVerwaltungseinheitName(kuerzel: string): string {
  const ve = VERWALTUNGSEINHEITEN.find(v => v.kuerzel === kuerzel);
  return ve ? ve.name : kuerzel;
}

export function getDepartementOptions(): { value: string; label: string }[] {
  return DEPARTEMENTE.map(d => ({
    value: d.kuerzel,
    label: `${d.kuerzel} – ${d.name}`,
  }));
}

export function getVerwaltungseinheitOptions(
  departementKuerzel?: string
): { value: string; label: string }[] {
  const filtered = departementKuerzel
    ? VERWALTUNGSEINHEITEN.filter(ve => ve.departementKuerzel === departementKuerzel)
    : VERWALTUNGSEINHEITEN;

  return filtered.map(ve => ({
    value: ve.kuerzel,
    label: `${ve.kuerzel} – ${ve.name}`,
  }));
}
