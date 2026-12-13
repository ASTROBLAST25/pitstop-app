/** Foto dell'auto (v1.4, SPEC.md P62): ritaglio quadrato al centro. */
import { squareCrop } from '../vehicle-photo';

test('foto orizzontale: quadrato al centro', () => {
  expect(squareCrop(4000, 3000)).toEqual({ originX: 500, originY: 0, width: 3000, height: 3000 });
});
test('foto verticale: quadrato al centro', () => {
  expect(squareCrop(1080, 1920)).toEqual({ originX: 0, originY: 420, width: 1080, height: 1080 });
});
test('già quadrata o con misure dispari', () => {
  expect(squareCrop(512, 512)).toEqual({ originX: 0, originY: 0, width: 512, height: 512 });
  expect(squareCrop(1001, 600)).toEqual({ originX: 200, originY: 0, width: 600, height: 600 });
});
