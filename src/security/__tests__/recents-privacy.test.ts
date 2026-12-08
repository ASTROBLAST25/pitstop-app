/** Anteprima nelle app recenti (P29): il ponte verso il pezzo nativo non deve mai far fallire l'app. */

function load(native: unknown) {
  jest.resetModules();
  jest.doMock('expo', () => ({ requireOptionalNativeModule: () => native }));
  // Il modulo va ricaricato dopo il mock di 'expo', quindi serve require.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('../recents-privacy') as typeof import('../recents-privacy');
}

afterEach(() => {
  jest.dontMock('expo');
});

test('passa la scelta al pezzo nativo', () => {
  const setHidden = jest.fn();
  const { setRecentsPreviewHidden } = load({ setHidden });
  setRecentsPreviewHidden(true);
  setRecentsPreviewHidden(false);
  expect(setHidden.mock.calls).toEqual([[true], [false]]);
});

test('senza pezzo nativo (web, test) non fa niente', () => {
  const { setRecentsPreviewHidden } = load(null);
  expect(() => setRecentsPreviewHidden(true)).not.toThrow();
});

test('un errore del pezzo nativo non arriva all\'app', () => {
  const { setRecentsPreviewHidden } = load({
    setHidden: () => {
      throw new Error('Activity non disponibile');
    },
  });
  expect(() => setRecentsPreviewHidden(true)).not.toThrow();
});
