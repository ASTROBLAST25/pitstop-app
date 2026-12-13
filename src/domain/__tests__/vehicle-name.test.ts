import { sameVehicleName } from '../vehicle';

describe('sameVehicleName (avviso «Nome già usato», P55)', () => {
  test('uguali anche con maiuscole e spazi diversi', () => {
    expect(sameVehicleName('Grande Punto', 'grande  punto ')).toBe(true);
    expect(sameVehicleName('Città', 'CITTÀ')).toBe(true);
  });

  test('nomi diversi non sono uguali', () => {
    expect(sameVehicleName('Grande Punto', 'Grande Punto 2')).toBe(false);
    expect(sameVehicleName('Rio', 'Rio GPL')).toBe(false);
  });

  test('un nome vuoto non è mai uguale', () => {
    expect(sameVehicleName('', '')).toBe(false);
    expect(sameVehicleName('  ', '')).toBe(false);
  });
});
