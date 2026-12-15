/** Feedback (v1.3, SPEC.md P61): controlli del modulo, oggetto e testo dell'email. */
import { closeAfterMail, feedbackBody, feedbackSubject, phoneModelText, QUICK_RETURN_MS, validateFeedback } from '../feedback';

describe('controlli', () => {
  test('tipo e testo obbligatori', () => {
    expect(validateFeedback(null, '')).toEqual({ kind: "Scegli se è un problema o un'idea.", text: 'Scrivi il messaggio.' });
    expect(validateFeedback('idea', '   ')).toEqual({ text: 'Scrivi il messaggio.' });
  });
  test('troppo corto o troppo lungo', () => {
    expect(validateFeedback('idea', 'ciao').text).toBe('Scrivi qualche parola in più.');
    expect(validateFeedback('idea', 'x'.repeat(2001)).text).toBe('Al massimo 2000 caratteri.');
    expect(validateFeedback('problema', 'Il grafico non si apre')).toEqual({});
  });
});

test('oggetto con versione corta e tipo', () => {
  expect(feedbackSubject('problema', '1.3.0')).toBe('PitStop 1.3 – Problema');
  expect(feedbackSubject('idea', '1.3.1')).toBe('PitStop 1.3.1 – Idea');
});

test('testo: messaggio, poi versione, telefono, Android e screenshot', () => {
  const body = feedbackBody('  Il grafico non si apre  ', { appVersion: '1.3.0', phoneModel: 'Samsung SM-G973F', androidVersion: '14' }, true);
  expect(body).toBe(
    'Il grafico non si apre\n\n—\nVersione di PitStop: 1.3.0\nTelefono: Samsung SM-G973F\nAndroid: 14\nScreenshot: in allegato',
  );
  expect(feedbackBody('Idea bella davvero', { appVersion: '1.3.0', phoneModel: null, androidVersion: null }, false)).toBe(
    'Idea bella davvero\n\n—\nVersione di PitStop: 1.3.0\nTelefono: non indicato\nAndroid: non indicato',
  );
});

test('modello del telefono senza ripetere la marca', () => {
  expect(phoneModelText('samsung', 'SM-G973F')).toBe('Samsung SM-G973F');
  expect(phoneModelText('Google', 'Google Pixel 8')).toBe('Google Pixel 8');
  expect(phoneModelText(null, 'Pixel 8')).toBe('Pixel 8');
  expect(phoneModelText('Xiaomi', null)).toBe('Xiaomi');
  expect(phoneModelText(null, '  ')).toBeNull();
});

it('con gli errori registrati allegati (P65)', () => {
  const body = feedbackBody('Si chiude', { appVersion: '1.4.0', phoneModel: null, androidVersion: null }, false, 2);
  expect(body.endsWith('Errori registrati: 2, in allegato (errori-pitstop.txt)')).toBe(true);
  expect(feedbackBody('Si chiude', { appVersion: '1.4.0', phoneModel: null, androidVersion: null }, false)).not.toContain('Errori');
});

test('ritorno dalla posta: la pagina si chiude solo se la posta è stata usata (P69)', () => {
  expect(closeAfterMail(800)).toBe(false); // scelta dell'app di posta chiusa con Indietro
  expect(closeAfterMail(QUICK_RETURN_MS - 1)).toBe(false);
  expect(closeAfterMail(QUICK_RETURN_MS)).toBe(true);
  expect(closeAfterMail(45_000)).toBe(true);
  expect(closeAfterMail(-5)).toBe(false); // orologio cambiato nel frattempo: meglio restare
});
