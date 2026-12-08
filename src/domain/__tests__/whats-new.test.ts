import {
  compareVersions,
  decideWhatsNew,
  notesBetween,
  notesUpTo,
  RELEASE_NOTES,
  type ReleaseNotes,
} from '@/domain/whats-new';

const item = { icon: 'build', accent: 'blue', title: 't', text: 'x' } as const;
const NOTES: ReleaseNotes[] = [
  { version: '1.3.0', items: [item] },
  { version: '1.2.0', items: [item] },
  { version: '1.1.0', items: [item] },
];

describe('compareVersions', () => {
  it('confronta numero per numero, non come testo', () => {
    expect(compareVersions('1.10.0', '1.9.0')).toBeGreaterThan(0);
    expect(compareVersions('1.1', '1.1.0')).toBe(0);
    expect(compareVersions('1.0.0', '1.1.0')).toBeLessThan(0);
  });
});

describe('notesBetween', () => {
  it('mostra tutte le versioni saltate, dalla più recente', () => {
    expect(notesBetween('1.1.0', '1.3.0', NOTES).map((n) => n.version)).toEqual(['1.3.0', '1.2.0']);
  });
  it('non mostra versioni più nuove di quella installata', () => {
    expect(notesBetween('1.0.0', '1.2.0', NOTES).map((n) => n.version)).toEqual(['1.2.0', '1.1.0']);
  });
  it('notesUpTo dà tutto lo storico fino alla versione installata', () => {
    expect(notesUpTo('1.2.0', NOTES).map((n) => n.version)).toEqual(['1.2.0', '1.1.0']);
  });
});

describe('decideWhatsNew', () => {
  const base = { onboardingDone: true, setupThisSession: false, seenVersion: null, currentVersion: '1.1.0', notes: NOTES };

  it('chi aggiorna dalla v1.0 (mai vista la pagina) vede le novità della 1.1', () => {
    const d = decideWhatsNew(base);
    expect(d.kind).toBe('show');
    if (d.kind === 'show') expect(d.notes.map((n) => n.version)).toEqual(['1.1.0']);
  });
  it('dopo averla vista non ricompare', () => {
    expect(decideWhatsNew({ ...base, seenVersion: '1.1.0' })).toEqual({ kind: 'nothing' });
  });
  it('salto di versioni: le vede tutte', () => {
    const d = decideWhatsNew({ ...base, seenVersion: '1.1.0', currentVersion: '1.3.0' });
    expect(d.kind === 'show' && d.notes.map((n) => n.version)).toEqual(['1.3.0', '1.2.0']);
  });
  it('primo avvio non finito: niente', () => {
    expect(decideWhatsNew({ ...base, onboardingDone: false })).toEqual({ kind: 'nothing' });
  });
  it('prima installazione o ripristino dal benvenuto: si segna come vista, senza mostrarla', () => {
    expect(decideWhatsNew({ ...base, setupThisSession: true })).toEqual({ kind: 'mark-seen', version: '1.1.0' });
  });
  it('una versione senza voci si segna come vista senza mostrare nulla', () => {
    const d = decideWhatsNew({ ...base, seenVersion: '1.3.0', currentVersion: '1.3.1' });
    expect(d).toEqual({ kind: 'mark-seen', version: '1.3.1' });
  });
});

describe('RELEASE_NOTES', () => {
  it('è dalla più recente, con versioni diverse e almeno una voce', () => {
    const versions = RELEASE_NOTES.map((n) => n.version);
    expect([...versions].sort((a, b) => compareVersions(b, a))).toEqual(versions);
    expect(new Set(versions).size).toBe(versions.length);
    for (const n of RELEASE_NOTES) expect(n.items.length).toBeGreaterThan(0);
  });
});
