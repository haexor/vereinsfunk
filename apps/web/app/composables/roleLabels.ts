export const roleLabels: Record<string, string> = {
  organization_owner: 'Vereinsinhaber',
  organization_admin: 'Vereinsadmin',
  social_manager: 'Social Managerin',
  billing_admin: 'Abrechnung',
  organization_viewer: 'Betrachterin',
  department_admin: 'Abteilungsadmin',
  editor: 'Redakteurin',
  approver: 'Prüferin',
  contributor: 'Mitwirkende',
  viewer: 'Betrachterin',
  team_manager: 'Teamleitung',
  player: 'Spielerin/Spieler',
}

/** Was jemand mit dieser Aufgabe darf, in einem Satz. */
export const roleDescriptions: Record<string, string> = {
  organization_owner: 'Führt den Verein und darf alles.',
  organization_admin: 'Verwaltet den ganzen Verein, nur nicht die Abrechnung.',
  social_manager: 'Schreibt, prüft und veröffentlicht Beiträge und verwaltet die Kanäle.',
  billing_admin: 'Kümmert sich um Tarif und Rechnungen.',
  organization_viewer: 'Sieht die Auswertung und ändert nichts.',
  department_admin: 'Leitet die Abteilung mit Mitgliedern, Mannschaften, Training und Beiträgen.',
  editor: 'Schreibt Beiträge und reicht sie zur Prüfung ein.',
  approver: 'Prüft Beiträge und gibt sie frei.',
  contributor: 'Schlägt Beiträge vor.',
  viewer: 'Sieht die Auswertung und ändert nichts.',
  team_manager: 'Leitet die Mannschaft mit Kader, Training und Beiträgen.',
  player: 'Sieht Trainings, Punkte und Rangliste der Mannschaft.',
}
