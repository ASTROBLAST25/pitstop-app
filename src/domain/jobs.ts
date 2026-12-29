/**
 * "Cosa hai fatto?": l'elenco dei lavori da spuntare nel modulo dell'intervento (v1.1, SPEC.md P43).
 *
 * Al posto di "categoria" + "piani eseguiti", l'utente spunta i lavori fatti:
 * - in vista i più comuni: Tagliando, Freni, Gomme, Carrozzeria e vetri, Altro lavoro;
 * - sotto "Mostra altri lavori" il resto: le manutenzioni (piani) a sé, le categorie senza
 *   manutenzioni (Batteria, le categorie dell'utente…) e, finché il Tagliando non è spuntato, i
 *   pezzi del tagliando da soli (per esempio "solo l'olio").
 * - Spuntando "Tagliando" si apre sotto l'elenco dei suoi pezzi, già spuntati quelli che toccano
 *   questa volta. Il controllo dei freni, che si fa a ogni tagliando, è tra questi (scelta
 *   dell'utente del 13/12/2026); pastiglie, dischi e liquido restano sotto "Freni", che si spunta
 *   da solo solo quando uno di loro tocca questa volta.
 * - Spuntando "Freni" (o un'altra categoria con manutenzioni, come Gomme) si apre l'elenco dei suoi
 *   pezzi, nessuno spuntato.
 * - "Altro lavoro" chiede cosa è stato fatto; «Ricordamelo di nuovo» (domain/reminder.ts) può crearne la scadenza.
 * - In fondo agli altri lavori «Revisione» e, per le auto a GPL, «Collaudo serbatoio GPL» (21/12/2026, P82):
 *   salvando, l'intervento segna fatta la loro scadenza e prepara la prossima.
 *
 * - «Candele» e «Cinghia di distribuzione» (26/12/2026) stanno tra gli altri lavori se l'auto non ha la
 *   loro scadenza: l'intervento va in «Motore».
 *
 * Al salvataggio: le manutenzioni spuntate ripartono da questo intervento; la categoria (per i
 * Costi) è quella del primo lavoro spuntato; il titolo si scrive da solo ("Tagliando + Pastiglie freni").
 *
 * Solo calcoli: nessun accesso ai dati.
 */
import { DEADLINE_JOB_LABELS, MOTOR_CATEGORY, MOTOR_JOBS, type DeadlineJobCategory, type MotorJobKey } from './service';
import { isInTagliando } from './tagliando';
import { findTagliandoPlan, type ServiceSlot } from './standard-plans';

export interface JobPlan {
  id: string;
  name: string;
  category: string;
  serviceSlot: ServiceSlot;
  active: boolean;
  position: number;
  templateItemKey: string | null;
  /** L'icona scelta per il lavoro (null o assente = quella di partenza). */
  icon?: string | null;
}

export interface JobCategory {
  key: string;
  label: string;
  /** Tolta dai moduli dall'utente, o non adatta all'alimentazione dell'auto. */
  hidden: boolean;
}

/** Una manutenzione da spuntare. */
export interface PlanJob {
  kind: 'plan';
  plan: JobPlan;
}

/** Un lavoro di una categoria: senza pezzi (Carrozzeria) o con i suoi pezzi sotto (Freni, Tagliando). */
export interface CategoryJob {
  kind: 'category';
  /** Il gruppo; per Revisione, collaudo e i lavori di «Motore» la chiave della voce. */
  category: string;
  /** Il gruppo dell'intervento, se la voce non è un gruppo («Candele» va in «Motore»). */
  group?: string;
  label: string;
  /** Solo per il Tagliando: il piano "È il tagliando", spuntato insieme alla voce. */
  headPlan: JobPlan | null;
  /** I pezzi che si aprono sotto quando la voce è spuntata. */
  children: JobPlan[];
}

export interface AltroJob {
  kind: 'altro';
}

export type Job = PlanJob | CategoryJob | AltroJob;

export interface JobList {
  /** Sempre in vista. */
  common: Job[];
  /** Sotto "Mostra altri lavori". */
  more: Job[];
}

const COMMON_CATEGORIES = ['tagliando', 'freni', 'gomme', 'carrozzeria'] as const;

/** Lo stato delle spunte. */
export interface JobSelection {
  /** Voci di categoria spuntate (comprese 'altro' e le categorie senza pezzi). */
  categories: string[];
  /** Manutenzioni spuntate. */
  planIds: string[];
  /** "Cosa è stato fatto?" per Altro lavoro. */
  altroText: string;
}

export const EMPTY_SELECTION: JobSelection = { categories: [], planIds: [], altroText: '' };

function byPosition(a: JobPlan, b: JobPlan): number {
  return a.position - b.position;
}

/** Il piano "È il tagliando" dell'auto, se c'è (tra quelli mostrati). */
function tagliandoHead(plans: readonly JobPlan[]): JobPlan | null {
  return findTagliandoPlan(plans.filter((p) => p.active));
}

/** I pezzi del tagliando: i piani "a ogni tagliando" e "quando tocca". */
function tagliandoMembers(plans: readonly JobPlan[], head: JobPlan | null): JobPlan[] {
  if (!head) return [];
  return plans.filter((p) => p.id !== head.id && isInTagliando(p.serviceSlot));
}

/**
 * Un pezzo del tagliando che nell'elenco sta sotto "Freni" invece che sotto "Tagliando": i freni
 * "quando tocca" (pastiglie, dischi, liquido). Il controllo freni "a ogni tagliando" sta sotto il Tagliando.
 */
function isBrakePart(p: JobPlan): boolean {
  return p.category === 'freni' && p.serviceSlot !== 'ogni';
}

/** true se tra le scadenze c'è già quel lavoro: dalla sua voce consigliata, o con quel nome. */
function hasMotorPlan(plans: readonly JobPlan[], key: MotorJobKey): boolean {
  const name = key === 'candele' ? /\bcandele\b/i : /\bdistribuzione\b/i;
  return plans.some((p) => p.templateItemKey === key || name.test(p.name));
}

/**
 * Costruisce l'elenco dei lavori.
 * @param plans le manutenzioni da mostrare: attive, più quelle già collegate all'intervento
 * @param categories tutte le categorie nell'ordine dell'app
 * @param tagliandoTicked se il Tagliando è spuntato (i suoi pezzi spariscono da "altri lavori")
 * @param motorJobs i lavori di «Motore» adatti all'auto, da mostrare se non ha la loro scadenza
 */
export function buildJobList(
  plans: readonly JobPlan[],
  categories: readonly JobCategory[],
  tagliandoTicked: boolean,
  deadlineJobs: readonly DeadlineJobCategory[] = [],
  motorJobs: readonly MotorJobKey[] = [],
): JobList {
  const order = (key: string) => {
    const i = categories.findIndex((c) => c.key === key);
    return i < 0 ? categories.length : i;
  };
  const sorted = [...plans].sort(byPosition);
  const head = tagliandoHead(sorted);
  // I pezzi del tagliando in ordine di parte (olio e filtri, candele, …), come nelle Scadenze.
  const members = tagliandoMembers(sorted, head).sort((a, b) => order(a.category) - order(b.category) || byPosition(a, b));
  const labelOf = (key: string) => categories.find((c) => c.key === key)?.label ?? key;
  const hiddenOf = (key: string) => categories.find((c) => c.key === key)?.hidden ?? true;
  const plansOf = (key: string) => sorted.filter((p) => p.category === key && p.id !== head?.id);

  const common: Job[] = [];
  for (const key of COMMON_CATEGORIES) {
    if (key === 'tagliando') {
      if (!head && hiddenOf(key)) continue;
      common.push({
        kind: 'category',
        category: key,
        label: labelOf(key),
        headPlan: head,
        // Il controllo freni in fondo, dopo gli altri pezzi del tagliando.
        children: [...members.filter((p) => p.category !== 'freni'), ...members.filter((p) => p.category === 'freni' && !isBrakePart(p))],
      });
      continue;
    }
    // Sotto Freni non c'è il controllo freni del tagliando: sta sotto il Tagliando, o da solo negli altri lavori.
    const children = plansOf(key).filter((p) => !(members.includes(p) && !isBrakePart(p)));
    if (children.length === 0 && hiddenOf(key)) continue;
    common.push({ kind: 'category', category: key, label: labelOf(key), headPlan: null, children });
  }
  common.push({ kind: 'altro' });

  // Altri lavori: le manutenzioni delle altre categorie (i pezzi del tagliando solo se il
  // Tagliando non è spuntato), in ordine di categoria; poi le categorie senza manutenzioni.
  const commonKeys = new Set<string>(COMMON_CATEGORIES);
  const singles = sorted
    .filter((p) => p.id !== head?.id && (!commonKeys.has(p.category) || p.category === 'tagliando' || (members.includes(p) && !isBrakePart(p))))
    .filter((p) => !(tagliandoTicked && members.includes(p)))
    // Un piano della categoria Tagliando che non è un pezzo del tagliando (un secondo tagliando?) resta a sé.
    .sort((a, b) => order(a.category) - order(b.category) || byPosition(a, b));
  const more: Job[] = singles.map((plan) => ({ kind: 'plan', plan }));
  for (const c of categories) {
    if (commonKeys.has(c.key) || c.key === 'altro' || c.hidden) continue;
    if (sorted.some((p) => p.category === c.key)) continue;
    more.push({ kind: 'category', category: c.key, label: c.label, headPlan: null, children: [] });
  }
  // Candele e cinghia dopo le scadenze (e dopo la voce «Motore», se c'è).
  const motor = motorJobs
    .filter((key) => !hasMotorPlan(sorted, key))
    .map((key): Job => ({ kind: 'category', category: key, group: MOTOR_CATEGORY, label: MOTOR_JOBS[key].label, headPlan: null, children: [] }));
  const motorAt = more.findIndex((j) => j.kind === 'category' && j.category !== MOTOR_CATEGORY);
  more.splice(motorAt < 0 ? more.length : motorAt, 0, ...motor);
  // In fondo: Revisione e Collaudo serbatoio GPL, che chiudono la loro scadenza (P82).
  for (const key of deadlineJobs) {
    more.push({ kind: 'category', category: key, label: DEADLINE_JOB_LABELS[key], headPlan: null, children: [] });
  }
  return { common, more };
}

/** Le voci del Tagliando e dei Freni, se ci sono. */
function findCategoryJob(list: JobList, key: string): CategoryJob | null {
  const job = list.common.find((j) => j.kind === 'category' && j.category === key);
  return job && job.kind === 'category' ? job : null;
}

/**
 * Spunta o toglie una voce di categoria.
 * - Tagliando: spunta anche il piano del tagliando e i pezzi da fare questa volta (quelli "a ogni
 *   tagliando" e quelli "quando tocca" che toccano). Pastiglie, dischi o liquido dei freni che
 *   toccano aprono anche "Freni"; il solo controllo freni no.
 *   Togliendolo, si tolgono il tagliando e tutti i suoi pezzi.
 * - Le altre con pezzi: togliendole si tolgono anche i pezzi.
 */
export function toggleCategoryJob(
  selection: JobSelection,
  job: CategoryJob,
  plans: readonly JobPlan[],
  isDueThisTime: (plan: JobPlan) => boolean,
): JobSelection {
  const on = selection.categories.includes(job.category);
  const categories = new Set(selection.categories);
  const planIds = new Set(selection.planIds);

  if (job.category === 'tagliando' && job.headPlan) {
    const members = tagliandoMembers(plans, job.headPlan).filter((p) => p.active);
    if (on) {
      categories.delete('tagliando');
      planIds.delete(job.headPlan.id);
      // I pezzi dei freni "quando tocca" restano: sono sotto Freni e l'utente li può aver spuntati lui.
      for (const p of members) if (p.category !== 'freni' || p.serviceSlot === 'ogni') planIds.delete(p.id);
      // Freni rimasto senza pezzi spuntati: si chiude anche lui, se l'aveva aperto il tagliando.
      const brakes = plans.filter((p) => p.category === 'freni');
      if (brakes.length > 0 && !brakes.some((p) => planIds.has(p.id))) categories.delete('freni');
    } else {
      categories.add('tagliando');
      planIds.add(job.headPlan.id);
      for (const p of members) {
        if (p.serviceSlot === 'ogni' || isDueThisTime(p)) {
          planIds.add(p.id);
          if (isBrakePart(p)) categories.add('freni');
        }
      }
    }
  } else if (on) {
    categories.delete(job.category);
    for (const p of job.children) planIds.delete(p.id);
  } else {
    categories.add(job.category);
  }

  return { ...selection, categories: [...categories], planIds: [...planIds] };
}

/**
 * Le spunte di partenza per «Ho fatto questo lavoro» (pagina del lavoro e P67).
 * - Il piano del tagliando: il Tagliando con i pezzi da fare questa volta.
 * - Un pezzo del tagliando: solo quel pezzo (compare in «Altri lavori», che si apre da solo).
 *   Prima si spuntava il Tagliando e poi si toglieva proprio quel pezzo (corretto il 14/12/2026).
 * - Un pezzo di un'altra voce (es. le pastiglie sotto Freni): la voce aperta con quel pezzo.
 * - Altrimenti: solo quel lavoro.
 */
export function selectionForPlan(
  list: JobList,
  plans: readonly JobPlan[],
  planId: string,
  isDueThisTime: (plan: JobPlan) => boolean,
): JobSelection {
  const group = list.common.find(
    (j): j is CategoryJob => j.kind === 'category' && (j.headPlan?.id === planId || j.children.some((c) => c.id === planId)),
  );
  if (group && group.headPlan?.id === planId) return toggleCategoryJob(EMPTY_SELECTION, group, plans, isDueThisTime);
  if (group && group.category !== 'tagliando') {
    return togglePlanJob(toggleCategoryJob(EMPTY_SELECTION, group, plans, isDueThisTime), planId);
  }
  return togglePlanJob(EMPTY_SELECTION, planId);
}

export function togglePlanJob(selection: JobSelection, planId: string): JobSelection {
  const planIds = selection.planIds.includes(planId)
    ? selection.planIds.filter((id) => id !== planId)
    : [...selection.planIds, planId];
  return { ...selection, planIds };
}

export function toggleAltro(selection: JobSelection): JobSelection {
  const categories = selection.categories.includes('altro')
    ? selection.categories.filter((c) => c !== 'altro')
    : [...selection.categories, 'altro'];
  return { ...selection, categories };
}

export function isJobTicked(selection: JobSelection, job: Job): boolean {
  if (job.kind === 'plan') return selection.planIds.includes(job.plan.id);
  if (job.kind === 'altro') return selection.categories.includes('altro');
  return selection.categories.includes(job.category);
}

export const MAX_TITLE_LENGTH = 80;

function shorten(text: string): string {
  return text.length <= MAX_TITLE_LENGTH ? text : `${text.slice(0, MAX_TITLE_LENGTH - 1).trimEnd()}…`;
}

/** Le parti del titolo e la categoria di ogni lavoro spuntato, nell'ordine dell'elenco. */
function tickedParts(list: JobList, selection: JobSelection, plans: readonly JobPlan[]): { text: string; category: string }[] {
  const parts: { text: string; category: string }[] = [];
  const tagliando = findCategoryJob(list, 'tagliando');
  const tagliandoOn = tagliando !== null && selection.categories.includes('tagliando');
  // Nel titolo bastano "Tagliando": i pezzi che si fanno a ogni tagliando non si ripetono.
  const members = tagliandoOn ? tagliandoMembers(plans, tagliando.headPlan).filter((p) => p.serviceSlot === 'ogni') : [];

  // "Altro lavoro" per ultimo: prima i lavori con un nome preciso.
  const ordered = [...list.common.filter((j) => j.kind !== 'altro'), ...list.more, ...list.common.filter((j) => j.kind === 'altro')];
  for (const job of ordered) {
    if (!isJobTicked(selection, job)) continue;
    if (job.kind === 'altro') {
      parts.push({ text: selection.altroText.trim() || 'Altro', category: 'altro' });
    } else if (job.kind === 'plan') {
      parts.push({ text: job.plan.name, category: job.plan.category });
    } else if (job.category === 'tagliando') {
      parts.push({ text: job.label, category: job.category });
    } else if (job.children.length === 0) {
      parts.push({ text: job.label, category: job.group ?? job.category });
    } else {
      // Freni, Gomme…: i pezzi spuntati, senza quelli già fatti col tagliando.
      const ticked = job.children.filter((p) => selection.planIds.includes(p.id));
      const extra = ticked.filter((p) => !members.includes(p));
      if (ticked.length === 0) parts.push({ text: job.label, category: job.category });
      else if (extra.length === 0) continue;
      else if (extra.length <= 2) for (const p of extra) parts.push({ text: p.name, category: job.category });
      else parts.push({ text: job.label, category: job.category });
    }
  }
  return parts;
}

export interface JobSummary {
  /** Categoria dell'intervento (per i Costi): quella del primo lavoro spuntato; null se nessuno. */
  category: string | null;
  /** Titolo scritto da solo, al massimo 80 caratteri. */
  title: string;
  /** Le manutenzioni che ripartono da questo intervento. */
  planIds: string[];
}

/** Riassume le spunte per il salvataggio. */
export function summarizeJobs(list: JobList, selection: JobSelection, plans: readonly JobPlan[]): JobSummary {
  const parts = tickedParts(list, selection, plans);
  const known = new Set(plans.map((p) => p.id));
  const planIds = selection.planIds.filter((id) => known.has(id));
  return {
    category: parts[0]?.category ?? null,
    title: shorten(parts.map((p) => p.text).join(' + ')),
    planIds,
  };
}

/**
 * Le spunte di un intervento già salvato: dalle manutenzioni collegate e dalla sua categoria.
 * Il titolo che non è quello scritto da solo (interventi di prima, con la descrizione) finisce in
 * "Altro lavoro", così non si perde.
 */
export function selectionFromRecord(
  record: { category: string; title: string },
  linkedPlanIds: readonly string[],
  plans: readonly JobPlan[],
  categories: readonly JobCategory[],
  deadlineJobs: readonly DeadlineJobCategory[] = [],
  motorJobs: readonly MotorJobKey[] = [],
): JobSelection {
  const head = tagliandoHead(plans);
  const cats = new Set<string>();
  const linked = plans.filter((p) => linkedPlanIds.includes(p.id));
  if (head && linkedPlanIds.includes(head.id)) cats.add('tagliando');
  const members = tagliandoMembers(plans, head);
  for (const p of linked) {
    if (p.category === 'gomme') cats.add(p.category);
    // Il controllo freni del tagliando sta sotto il Tagliando, non apre Freni.
    if (p.category === 'freni' && !(members.includes(p) && !isBrakePart(p))) cats.add(p.category);
  }
  // Un intervento di categoria Freni con il solo controllo freni del tagliando (fatto da solo) non apre Freni.
  const onlyBrakeCheck = (key: string) =>
    key === 'freni' && linked.some((p) => p.category === 'freni') && linked.filter((p) => p.category === 'freni').every((p) => members.includes(p) && !isBrakePart(p));
  const withPlans = (key: string) => plans.some((p) => p.category === key);
  // Un lavoro di categoria Altro collegato (nato da «Ricordamelo di nuovo», 21/12/2026) dà già la
  // categoria Altro all'intervento: «Altro lavoro» si spunta solo se il titolo ha un testo in più.
  if (record.category === 'altro') {
    if (!linked.some((p) => p.category === 'altro')) cats.add('altro');
  } else if (COMMON_CATEGORIES.includes(record.category as (typeof COMMON_CATEGORIES)[number])) {
    if ((record.category !== 'tagliando' || !head || cats.has('tagliando')) && !onlyBrakeCheck(record.category)) cats.add(record.category);
  } else if (record.category === MOTOR_CATEGORY) {
    // «Candele» e «Cinghia» si riconoscono dal titolo, solo se così il titolo resta com'è. Un altro testo
    // (per esempio dei gruppi tolti il 26/12/2026) va in «Altro lavoro», e il gruppo lo tiene keptCategory.
    const parts = record.title.split(' + ');
    const motor = motorJobs.filter((key) => parts.includes(MOTOR_JOBS[key].label) && !hasMotorPlan(plans, key));
    if (motor.length > 0) {
      const list = buildJobList(plans, categories, cats.has('tagliando'), deadlineJobs, motorJobs);
      const title = summarizeJobs(list, { categories: [...cats, ...motor], planIds: [...linkedPlanIds], altroText: '' }, plans).title;
      if (record.title === title || record.title.startsWith(`${title} + `)) for (const key of motor) cats.add(key);
    }
    const label = categories.find((c) => c.key === MOTOR_CATEGORY)?.label;
    if (!withPlans(MOTOR_CATEGORY) && label !== undefined && parts.includes(label)) cats.add(MOTOR_CATEGORY);
  } else if (!withPlans(record.category)) cats.add(record.category);

  let selection: JobSelection = { categories: [...cats], planIds: [...linkedPlanIds], altroText: '' };
  const list = buildJobList(plans, categories, cats.has('tagliando'), deadlineJobs, motorJobs);
  const withoutAltro = summarizeJobs(list, { ...selection, categories: selection.categories.filter((c) => c !== 'altro') }, plans).title;

  if (record.title === withoutAltro && !cats.has('altro')) return selection;
  // Un intervento salvato col solo nome del gruppo (per esempio "Freni" con tre pezzi, prima del 13/12/2026): niente Altro.
  if (record.title === categories.find((c) => c.key === record.category)?.label && cats.has(record.category)) return selection;
  if (withoutAltro && record.title.startsWith(`${withoutAltro} + `)) {
    selection = { ...selection, categories: [...new Set([...selection.categories, 'altro'])], altroText: record.title.slice(withoutAltro.length + 3) };
  } else if (record.title !== withoutAltro) {
    const text = record.category === 'altro' && record.title === 'Altro' ? '' : record.title;
    selection = { ...selection, categories: [...new Set([...selection.categories, 'altro'])], altroText: text };
  }
  return selection;
}

/**
 * Il gruppo da tenere salvando un intervento di «Motore» già registrato: se le spunte sono quelle con cui
 * si è aperto, resta «Motore», anche quando la descrizione è finita in «Altro lavoro» (che da solo darebbe
 * «Altro»). null = vale il gruppo delle spunte.
 */
export function keptCategory(record: { category: string }, start: JobSelection, now: JobSelection): string | null {
  if (record.category !== MOTOR_CATEGORY) return null;
  return sameJobs(start, now) ? record.category : null;
}

/** true se sono spuntati gli stessi lavori (il testo di «Altro lavoro» non conta). */
function sameJobs(a: JobSelection, b: JobSelection): boolean {
  const same = (x: readonly string[], y: readonly string[]) => x.length === y.length && x.every((v) => y.includes(v));
  return same(a.categories, b.categories) && same(a.planIds, b.planIds);
}

/**
 * L'icona da salvare con l'intervento (P122): si sceglie solo con «Altro lavoro» spuntato, altrimenti
 * null (quella del gruppo). undefined = non cambia: un intervento salvato con «Ricordamelo di nuovo» si
 * riapre con spuntato il lavoro creato e non «Altro lavoro», e modificandone il costo l'icona deve restare.
 * @param chosen l'icona del modulo (null = quella di partenza)
 * @param start le spunte con cui si è aperto l'intervento da modificare; null se è nuovo
 */
export function serviceIcon<T extends string>(chosen: T | null, start: JobSelection | null, now: JobSelection): T | null | undefined {
  if (now.categories.includes('altro')) return chosen;
  return start !== null && sameJobs(start, now) ? undefined : null;
}

/* ---------- Gomme montate (v1.1, scelta dell'utente del 09/12/2026) ---------- */

/** Una scadenza delle gomme aperta, che l'intervento "Gomme" può chiudere. */
export interface OpenTyreDeadline {
  id: string;
  type: 'gomme_estive' | 'gomme_invernali';
  dueDate: string | null;
}

/** "No, altro lavoro": l'intervento Gomme non chiude nessuna scadenza. */
export const NO_TYRE_CHANGE = 'no';

const TYRE_CHOICE_LABELS: Record<OpenTyreDeadline['type'], string> = {
  gomme_estive: 'Montate le estive',
  gomme_invernali: 'Montate le invernali',
};

function byDueDate(a: OpenTyreDeadline, b: OpenTyreDeadline): number {
  if (a.dueDate === b.dueDate) return 0;
  if (a.dueDate === null) return 1;
  if (b.dueDate === null) return -1;
  return a.dueDate < b.dueDate ? -1 : 1;
}

/**
 * Le scelte sotto "Gomme" ("Hai cambiato le gomme?"): prima la scadenza che arriva prima, poi
 * l'altra, poi "No, altro lavoro". Vuoto se l'auto non ha scadenze delle gomme aperte (4 stagioni).
 */
export function tyreChoices(open: readonly OpenTyreDeadline[]): { value: string; label: string }[] {
  if (open.length === 0) return [];
  return [
    ...[...open].sort(byDueDate).map((d) => ({ value: d.id, label: TYRE_CHOICE_LABELS[d.type] })),
    { value: NO_TYRE_CHANGE, label: 'No, altro lavoro' },
  ];
}

/** La scelta di partenza: le gomme che vanno montate per prime. */
export function defaultTyreChoice(open: readonly OpenTyreDeadline[]): string {
  return tyreChoices(open)[0]?.value ?? NO_TYRE_CHANGE;
}
