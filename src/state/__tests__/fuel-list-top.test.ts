import { askFuelListTop, takeFuelListTop } from '../fuel-list-top';

test("l'elenco torna in cima una volta sola dopo un rifornimento nuovo", () => {
  expect(takeFuelListTop()).toBe(false);
  askFuelListTop();
  expect(takeFuelListTop()).toBe(true);
  expect(takeFuelListTop()).toBe(false);
});
