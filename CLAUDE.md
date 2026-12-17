# PitStop: istruzioni per chi lavora in questa cartella

Questa è la cartella del **codice** di PitStop. Le istruzioni complete del progetto
(regole di lavoro, cos'è l'app, regole fisse dell'utente, skill da usare) sono in
`C:\Users\giuse\Desktop\App Garage\CLAUDE.md`: **leggilo per intero prima di iniziare.**
La specifica è `C:\Users\giuse\Desktop\App Garage\SPEC.md` (parti da «Stato attuale» in cima).

## Le regole che non si saltano mai
- App Android personale, solo italiano, dati solo sul telefono, nessun server
  (unica eccezione: Google Drive, facoltativo).
- Build **solo in locale** (Gradle sul PC). **Non usare EAS** né altri servizi in cloud,
  anche se `AGENTS.md` li suggerisce: per questo progetto vale questa regola.
- Le novità si provano solo in «PitStop (dev)» (`it.miogarage.app.dev`); l'app vera si
  aggiorna solo quando lo dice l'utente.
- Prima di costruire una funzione nuova, intervista l'utente sui dettagli.
- Commit solo con l'OK dell'utente. Si lavora sul ramo `sviluppo`.
- La targa dell'auto non va mai nel codice, nei test o negli esempi.
- Non eseguire `npx prettier` sui file: non c'è configurazione e riscrive tutto.
- Messaggi all'utente sempre in italiano.
