/**
 * Dopo un rifornimento nuovo l'elenco dei Rifornimenti riparte dalla cima, dove si vede quello appena
 * salvato. Lo chiede la pagina «Nuovo rifornimento»; la scheda lo legge una volta sola quando torna
 * davanti, anche se si era partiti dalla Home. Dopo una modifica invece si resta dov'era.
 */
let wanted = false;

export function askFuelListTop(): void {
  wanted = true;
}

/** Vero se va riportato in cima; dalla volta dopo è di nuovo falso. */
export function takeFuelListTop(): boolean {
  const result = wanted;
  wanted = false;
  return result;
}
