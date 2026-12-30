/**
 * Novità di ogni versione (v1.1, SPEC.md §4.3 e §6.2 S21): l'elenco e quali mostrare.
 *
 * Dopo un aggiornamento, alla prima apertura si vede una pagina con le novità di tutte le
 * versioni saltate, dalla più recente. Non si vede alla prima installazione né dopo un
 * ripristino fatto dal benvenuto. Da Impostazioni → Informazioni → Novità si rileggono tutte.
 *
 * Ogni nuova versione aggiunge in cima a RELEASE_NOTES le sue voci, in parole semplici.
 */
import type { IconName } from '@/components/ui';
import type { AccentName } from '@/theme/colors';

export interface ReleaseNoteItem {
  icon: IconName;
  accent: AccentName;
  title: string;
  text: string;
}

export interface ReleaseNotes {
  /** Versione dell'app, es. "1.1.0" (la stessa di app.config.ts). */
  version: string;
  items: readonly ReleaseNoteItem[];
}

/**
 * L'ultima versione senza la pagina delle novità: chi aveva già finito il primo avvio e non ha
 * mai visto la pagina viene da qui (v1.0).
 */
export const VERSION_BEFORE_WHATS_NEW = '1.0.0';

/** Dalla più recente alla più vecchia. */
export const RELEASE_NOTES: readonly ReleaseNotes[] = [
  {
    version: '1.8.0',
    items: [
      {
        icon: 'fact_check',
        accent: 'blue',
        title: "Scheda tecnica dell'auto",
        text: "Tocca la «i» accanto al nome dell'auto, in Home: misura e pressione delle gomme, olio, batteria, lampadine e spazzole. Scrivi solo quello che sai. Dal gommista o dal ricambista la mandi con «Condividi», senza targa.",
      },
      {
        icon: 'show_chart',
        accent: 'teal',
        title: 'Andamento dei consumi',
        text: "Nei Rifornimenti tocca «Consumi» per vedere il grafico. Se l'auto comincia a consumare più del solito, PitStop ti avvisa. Per le auto a GPL c'è solo il grafico.",
      },
      {
        icon: 'undo',
        accent: 'indigo',
        title: '«Annulla» dopo aver eliminato',
        text: "Hai eliminato un intervento, un rifornimento, una scadenza o un'auto per sbaglio? Per 8 secondi puoi toccare «Annulla» e torna tutto com'era.",
      },
      {
        icon: 'schedule',
        accent: 'purple',
        title: 'Quanto dura un pezzo',
        text: 'Nella pagina di un lavoro, sotto ogni intervento, leggi quanti km e quanto tempo è durato il pezzo, e da quanto usi quello di adesso.',
      },
      {
        icon: 'local_gas_station',
        accent: 'brown',
        title: 'Consumi più giusti per le auto a GPL',
        text: 'Il GPL si calcola anche se in mezzo hai messo benzina. Nei totali vedi quanto hai speso per il GPL e quanto per la benzina.',
      },
      {
        icon: 'event',
        accent: 'sky',
        title: 'Scadenze giuste per la tua auto',
        text: 'Se cambi alimentazione o tipo di distribuzione, PitStop propone di eliminare le scadenze che non servono più. Per le auto a GPL ricorda anche il serbatoio.',
      },
      {
        icon: 'category',
        accent: 'pink',
        title: 'Icone nuove e a tua scelta',
        text: "Molti lavori hanno un disegno nuovo. Per le scadenze «Altro» e gli interventi con «Altro lavoro» l'icona la scegli tu, toccandola.",
      },
      {
        icon: 'touch_app',
        accent: 'teal',
        title: 'Piccoli miglioramenti',
        text: "La Home è più compatta: per modificare l'auto tocca il nome con la matita. Il bollo propone l'ultimo importo. L'icona delle notifiche si vede meglio. Con le scritte molto grandi si legge meglio.",
      },
      {
        icon: 'warning',
        accent: 'brown',
        title: 'I backup della 1.8 vanno aperti con la 1.8',
        text: 'Per ripristinarli su un altro telefono, installa lì PitStop 1.8 o più nuova. I backup vecchi si aprono come prima.',
      },
    ],
  },
  {
    version: '1.7.0',
    items: [
      {
        icon: 'show_chart',
        accent: 'teal',
        title: 'Spesa prevista',
        text: "Nei Costi tocca «Spesa prevista»: vedi quanto potresti spendere nei prossimi 12 mesi, tra scadenze, lavori e carburante. Se di una voce PitStop non conosce il prezzo, te lo dice.",
      },
      {
        icon: 'event',
        accent: 'indigo',
        title: 'Scadenze più chiare',
        text: 'Lo stato si legge meglio e, se manca la data di qualche voce, vedi quali sono. Toccando una riga in Home o nel widget si apre subito quella scadenza.',
      },
      {
        icon: 'cloud_sync',
        accent: 'blue',
        title: 'Backup automatico su misura',
        text: 'Ogni giorno, ogni settimana, ogni mese o mai: in Impostazioni → Backup e ripristino, «Backup automatico». Parte solo se i dati sono cambiati. Serve Google Drive collegato.',
      },
      {
        icon: 'photo_camera',
        accent: 'pink',
        title: "Foto già in «Nuova auto»",
        text: "Quando aggiungi un'auto puoi scattare o scegliere subito la sua foto.",
      },
      {
        icon: 'category',
        accent: 'purple',
        title: 'Candele e cinghia in «Motore»',
        text: 'Candele, candelette e cinghia di distribuzione ora stanno nel gruppo «Motore». Tra le icone da scegliere ce ne sono cinque nuove, come il disco freno e la batteria.',
      },
      {
        icon: 'local_gas_station',
        accent: 'brown',
        title: 'Meno errori nei rifornimenti',
        text: 'Se il consumo sembra impossibile, PitStop ti chiede di controllare km e litri. Se il consumo manca, ti dice perché.',
      },
      {
        icon: 'touch_app',
        accent: 'sky',
        title: 'Piccoli miglioramenti',
        text: 'Dopo «Salva» un avviso conferma che è andato tutto bene. Officine e distributori già usati compaiono appena tocchi la casella. Nella scelta del tema ci sono le icone, e «Come il telefono» ora si chiama «Di sistema». Tante scritte sono più semplici.',
      },
      {
        icon: 'warning',
        accent: 'brown',
        title: 'I backup della 1.7 vanno aperti con la 1.7',
        text: 'Per ripristinarli su un altro telefono, installa lì PitStop 1.7 o più nuova. I backup vecchi si aprono come prima.',
      },
    ],
  },
  {
    version: '1.6.0',
    items: [
      {
        icon: 'school',
        accent: 'blue',
        title: "Un giro nell'app",
        text: "Il tutorial è nuovo: ti mostra le schermate una cosa alla volta, con un'auto di esempio. Lo rivedi da Impostazioni → Informazioni, «Rivedi il tutorial».",
      },
      {
        icon: 'show_chart',
        accent: 'teal',
        title: 'Storico dei km',
        text: 'Tocca i km in Home: vedi il grafico, i km fatti ogni anno e ogni mese e tutte le letture. Quelle che sembrano sbagliate sono segnate «Da controllare».',
      },
      {
        icon: 'campaign',
        accent: 'pink',
        title: "Il tuo anno con l'auto",
        text: "Nei Costi tocca «Il tuo 2026»: km, spese, rifornimenti e consumo, da condividere come immagine senza targa. Il 31 dicembre ti arriva un avviso. Sotto le spese vedi anche il confronto con l'anno prima.",
      },
      {
        icon: 'event',
        accent: 'indigo',
        title: 'Scadenze più semplici',
        text: "Per aggiungerne una c'è solo il pulsante «+». Con «Ricordamelo di nuovo», in un nuovo intervento, la prossima si crea da sola. Se un avviso non ti serve per un po', «Metti in pausa».",
      },
      {
        icon: 'build',
        accent: 'brown',
        title: 'Revisione tra gli interventi',
        text: 'La revisione e il collaudo del serbatoio GPL ora si registrano anche come interventi, con km e costo, e nei Costi contano una volta sola.',
      },
      {
        icon: 'verified_user',
        accent: 'purple',
        title: 'Correggi una scadenza già fatta',
        text: 'Hai sbagliato data o importo? Apri la scadenza, tocca la riga nello Storico e poi la matita in alto.',
      },
      {
        icon: 'touch_app',
        accent: 'sky',
        title: 'Schermate più comode',
        text: "Per modificare c'è la matita in alto a destra. Nei moduli «Salva» resta sempre in basso, e i rifornimenti si aprono in una pagina da leggere.",
      },
      {
        icon: 'warning',
        accent: 'brown',
        title: 'I backup della 1.6 vanno aperti con la 1.6',
        text: 'Per ripristinarli su un altro telefono, installa lì PitStop 1.6 o più nuova. «Crea backup e condividi» non conta più come backup fatto: valgono «Salva sul telefono» e Google Drive.',
      },
    ],
  },
  {
    version: '1.5.0',
    items: [
      {
        icon: 'attach_file',
        accent: 'blue',
        title: 'File allegati',
        text: "Allega a un intervento la fattura o il preventivo, in PDF o come immagine (fino a 10 MB): nel modulo dell'intervento, «Allega un file». Toccandolo si apre. Vanno anche nel backup.",
      },
      {
        icon: 'notifications',
        accent: 'pink',
        title: 'Avviso di nuova versione',
        text: "Quando esce una versione nuova di PitStop arriva una notifica, anche se non apri l'app. Toccala per vedere le novità e aggiornare.",
      },
      {
        icon: 'cloud_sync',
        accent: 'indigo',
        title: 'Backup su Drive anche ad app chiusa',
        text: 'Se hai collegato Google Drive, il backup automatico si fa anche con PitStop chiusa, con le regole di sempre: una volta alla settimana, se i dati sono cambiati.',
      },
      {
        icon: 'local_gas_station',
        accent: 'teal',
        title: 'Più ordine',
        text: "Nei Rifornimenti ogni anno si apre e si chiude toccandolo. «Olio e filtri» ora si chiama «Motore»; il filtro abitacolo sta nel nuovo gruppo «Clima e abitacolo». I lavori che avevi spostato restano dove sono.",
      },
      {
        icon: 'warning',
        accent: 'brown',
        title: 'I backup della 1.5 vanno aperti con la 1.5',
        text: 'Da questa versione il backup contiene anche i file allegati: per ripristinarlo su un altro telefono, installa lì PitStop 1.5 o più nuova.',
      },
      {
        icon: 'verified_user',
        accent: 'slate',
        title: 'Più sicura e precisa',
        text: "Con il blocco attivo nessuna domanda resta aperta sopra la schermata di blocco. Il grafico dei Costi finisce sempre con l'anno in corso; il Feedback non perde il testo scritto.",
      },
    ],
  },
  {
    version: '1.4.0',
    items: [
      {
        icon: 'photo_camera',
        accent: 'blue',
        title: "Foto dell'auto",
        text: "Dai una foto alla tua auto: la vedi in Home, nel widget e nel report PDF. Tocca il cerchio accanto al nome in Home, oppure Modifica veicolo → «Foto dell'auto».",
      },
      {
        icon: 'mail',
        accent: 'pink',
        title: 'Feedback',
        text: "Hai trovato un problema o hai un'idea? Impostazioni → Informazioni, «Invia un feedback»: scrivi il messaggio, aggiungi se vuoi uno screenshot e si apre la posta già pronta.",
      },
      {
        icon: 'touch_app',
        accent: 'teal',
        title: "Scorciatoie dall'icona",
        text: "Tieni premuta l'icona di PitStop per aprire subito «+ Rifornimento», «+ Intervento», «Aggiorna km» o «Scadenze».",
      },
      {
        icon: 'backup',
        accent: 'indigo',
        title: 'Backup prima di aggiornare',
        text: "Quando arriva una versione nuova, se l'ultimo backup è di più di un giorno fa PitStop ti propone «Fai un backup e aggiorna».",
      },
      {
        icon: 'warning',
        accent: 'brown',
        title: 'I backup della 1.4 vanno aperti con la 1.4',
        text: "Da questa versione il backup contiene anche la foto dell'auto: per ripristinarlo su un altro telefono, installa lì PitStop 1.4 o più nuova.",
      },
      {
        icon: 'tune',
        accent: 'slate',
        title: 'Piccoli miglioramenti',
        text: "Il promemoria «Aggiorna i km» si spegne in Impostazioni → Notifiche e, toccandolo, di solito apre subito «Aggiorna km». Cambiando la data di un lavoro, PitStop ti invita a registrare l'intervento. Gli errori dell'app restano in Impostazioni → Informazioni e puoi allegarli al feedback.",
      },
    ],
  },
  {
    version: '1.3.0',
    items: [
      {
        icon: 'school',
        accent: 'blue',
        title: 'Tutorial',
        text: "5 pagine che spiegano in breve le schede dell'app. Lo rivedi quando vuoi da Impostazioni → Informazioni, «Rivedi il tutorial».",
      },
      {
        icon: 'system_update',
        accent: 'teal',
        title: 'Aggiornamenti da GitHub',
        text: "Quando esce una versione nuova, PitStop te lo dice e la scarica per te: tocchi «Aggiorna» e confermi. Puoi anche controllare da Impostazioni → Informazioni, «Cerca aggiornamenti».",
      },
    ],
  },
  {
    version: '1.2.0',
    items: [
      {
        icon: 'show_chart',
        accent: 'teal',
        title: 'Prezzo al litro',
        text: 'Nei Rifornimenti tocca «Prezzo al litro»: vedi quanto hai pagato il carburante nel tempo e quali distributori ti costano meno.',
      },
      {
        icon: 'notifications',
        accent: 'blue',
        title: 'Controllo del mese',
        text: "Se vuoi, il primo sabato del mese PitStop ti ricorda di controllare gomme, olio, lavavetri e refrigerante. Si accende in Impostazioni → Notifiche.",
      },
      {
        icon: 'build',
        accent: 'brown',
        title: 'Controllo freni nel tagliando',
        text: 'Nel nuovo intervento il controllo dei freni è tra i pezzi del tagliando. Pastiglie e dischi restano sotto «Freni».',
      },
      {
        icon: 'tune',
        accent: 'indigo',
        title: 'Piccoli miglioramenti',
        text: "Scritte più chiare nelle Scadenze, l'icona a scelta anche per i gruppi creati da te e un avviso se dai a due auto lo stesso nome.",
      },
    ],
  },
  {
    version: '1.1.0',
    items: [
      {
        icon: 'build',
        accent: 'brown',
        title: 'Registrare un lavoro è più semplice',
        text: 'Nel nuovo intervento spunti quello che hai fatto: tagliando, freni, gomme, carrozzeria o altro. Le scadenze si aggiornano da sole, e in ogni manutenzione trovi il pulsante "Ho fatto questo lavoro".',
      },
      {
        icon: 'event',
        accent: 'blue',
        title: 'Scadenze più chiare',
        text: 'Le scadenze sono divise in "Da fare ora", "Prossimamente" e "Tutto a posto", con un pallino colorato. Il tagliando ha la sua pagina, con olio, filtri e gli altri pezzi.',
      },
      {
        icon: 'local_gas_station',
        accent: 'teal',
        title: 'Manutenzioni su misura per la tua auto',
        text: 'Aggiungendo un\'auto ti proponiamo le manutenzioni giuste per la sua alimentazione (benzina, GPL, diesel) e per le sue parti, come la cinghia o l\'AdBlue.',
      },
      {
        icon: 'search',
        accent: 'indigo',
        title: 'Cerca e filtra',
        text: 'Negli Interventi e nei Rifornimenti cerca una parola (officina, distributore, note) e filtra per periodo, anno, categoria o carburante. Cercando "filtro aria" trovi anche il tagliando in cui l\'hai cambiato.',
      },
      {
        icon: 'home',
        accent: 'sky',
        title: 'Home e pagine più ordinate',
        text: 'In Home le prossime scadenze sono come nella scheda Scadenze, con un solo avviso per i km. Manutenzioni e scadenze si cambiano con il pulsante "Modifica", come gli interventi.',
      },
      {
        icon: 'chat_bubble',
        accent: 'pink',
        title: 'Finestre nuove',
        text: 'Le richieste di conferma e i messaggi hanno lo stile di PitStop, con un\'icona chiara. Quando va tutto bene, un avviso in basso sparisce da solo.',
      },
      {
        icon: 'widgets',
        accent: 'blue',
        title: 'Widget "Prossime scadenze"',
        text: 'Le scadenze della tua auto sulla schermata Home del telefono. Tieni premuto su uno spazio vuoto, poi Widget → PitStop. La spiegazione è anche in Impostazioni → Informazioni.',
      },
      {
        icon: 'picture_as_pdf',
        accent: 'pink',
        title: 'Report PDF',
        text: 'Tutta la storia di un\'auto in un PDF da stampare, inviare o salvare sul telefono. Lo trovi in Impostazioni → Esporta, insieme alle tabelle per Excel.',
      },
      {
        icon: 'event',
        accent: 'teal',
        title: 'Aggiungi al calendario',
        text: 'Nelle scadenze (assicurazione, bollo, revisione…) un pulsante mette la data nel calendario del telefono.',
      },
      {
        icon: 'category',
        accent: 'purple',
        title: 'Gruppi e icone',
        text: 'Ogni lavoro ha la sua icona: la cambi toccandola accanto al nome, in «Modifica». Il colore lo dà il gruppo (Freni, Gomme…): lo scegli tu, sposti i lavori da un gruppo all\'altro e crei i tuoi gruppi. Impostazioni → Gruppi.',
      },
      {
        icon: 'ac_unit',
        accent: 'slate',
        title: 'Cambio gomme',
        text: 'Promemoria per montare le gomme invernali e quelle estive. Da Scadenze: + Scadenza → Cambio gomme.',
      },
      {
        icon: 'dark_mode',
        accent: 'indigo',
        title: 'Scegli il tema',
        text: 'Chiaro, scuro o come il telefono, in Impostazioni → Tema.',
      },
      {
        icon: 'visibility_off',
        accent: 'olive',
        title: 'Più riservatezza',
        text: 'Con il blocco attivo, nell\'elenco delle app aperte non si vede il contenuto di PitStop.',
      },
      {
        icon: 'campaign',
        accent: 'sky',
        title: 'Questa pagina',
        text: 'Dopo ogni aggiornamento ti mostriamo le novità. Puoi rileggerle in Impostazioni → Informazioni → Novità.',
      },
    ],
  },
];

/** Confronta due versioni "1.2.3": negativo se a < b, 0 se uguali, positivo se a > b. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((part) => Number.parseInt(part, 10) || 0);
  const pb = b.split('.').map((part) => Number.parseInt(part, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** Le novità tra la versione già vista (esclusa) e quella installata (compresa), dalla più recente. */
export function notesBetween(
  seenVersion: string,
  currentVersion: string,
  notes: readonly ReleaseNotes[] = RELEASE_NOTES,
): ReleaseNotes[] {
  return notes
    .filter((n) => compareVersions(n.version, seenVersion) > 0 && compareVersions(n.version, currentVersion) <= 0)
    .sort((a, b) => compareVersions(b.version, a.version));
}

/** Tutte le novità fino alla versione installata, dalla più recente (per Informazioni → Novità). */
export function notesUpTo(currentVersion: string, notes: readonly ReleaseNotes[] = RELEASE_NOTES): ReleaseNotes[] {
  return notesBetween('0', currentVersion, notes);
}

/**
 * Cosa fare all'avvio, quando l'app è pronta.
 * - `setupThisSession`: in questa apertura si è passati dal benvenuto (primo avvio o ripristino):
 *   le novità non servono, si segna come vista la versione installata.
 * - Primo avvio non finito: niente.
 * - Mai vista la pagina: si parte dalla v1.0, l'ultima versione senza novità.
 */
export type WhatsNewDecision =
  | { kind: 'nothing' }
  | { kind: 'mark-seen'; version: string }
  | { kind: 'show'; notes: ReleaseNotes[] };

export function decideWhatsNew(input: {
  onboardingDone: boolean;
  setupThisSession: boolean;
  seenVersion: string | null;
  currentVersion: string;
  notes?: readonly ReleaseNotes[];
}): WhatsNewDecision {
  const { onboardingDone, setupThisSession, seenVersion, currentVersion } = input;
  if (!onboardingDone) return { kind: 'nothing' };
  if (setupThisSession) {
    return seenVersion !== null && compareVersions(seenVersion, currentVersion) >= 0
      ? { kind: 'nothing' }
      : { kind: 'mark-seen', version: currentVersion };
  }
  const from = seenVersion ?? VERSION_BEFORE_WHATS_NEW;
  if (compareVersions(from, currentVersion) >= 0) return { kind: 'nothing' };
  const notes = notesBetween(from, currentVersion, input.notes ?? RELEASE_NOTES);
  // Una versione senza voci (es. solo correzioni): si segna come vista senza mostrare nulla.
  return notes.length > 0 ? { kind: 'show', notes } : { kind: 'mark-seen', version: currentVersion };
}
