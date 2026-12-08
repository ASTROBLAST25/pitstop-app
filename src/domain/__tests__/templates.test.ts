/**
 * Prove dei modelli di veicolo (SPEC.md §5.5 Fiat Grande Punto, §5.6 Kia Rio IV).
 */
import { isServiceCategory } from '../service';
import { describeTemplate, findTemplate, KIA_RIO_IV_GPL, VEHICLE_TEMPLATES } from '../templates';

describe('modelli di veicolo', () => {
  it.each(VEHICLE_TEMPLATES.map((t) => [t.label, t] as const))('%s: piani validi', (_label, template) => {
    const keys = template.plans.map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const plan of template.plans) {
      expect(isServiceCategory(plan.category)).toBe(true);
      expect(plan.intervalKm !== null || plan.intervalMonths !== null).toBe(true);
    }
    expect(template.shortName.length).toBeGreaterThan(0);
  });

  it('chiavi diverse e ritrovabili', () => {
    const keys = VEHICLE_TEMPLATES.map((t) => t.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(findTemplate(KIA_RIO_IV_GPL.key)).toBe(KIA_RIO_IV_GPL);
    expect(findTemplate('sconosciuto')).toBeNull();
  });

  it('Kia Rio IV: valori della SPEC §5.6', () => {
    const byKey = Object.fromEntries(KIA_RIO_IV_GPL.plans.map((p) => [p.key, [p.intervalKm, p.intervalMonths]]));
    expect(byKey).toEqual({
      tagliando: [15_000, 12],
      olio: [15_000, 12],
      'filtro-gpl': [15_000, 12],
      'filtro-abitacolo': [30_000, 24],
      'filtro-aria': [60_000, 48],
      'liquido-freni': [30_000, 24],
      'cinghia-servizi': [30_000, 24],
      candele: [150_000, null],
      'liquido-refrigerante': [210_000, 120],
    });
    expect(KIA_RIO_IV_GPL.vehicle).toEqual({ make: 'Kia', model: 'Rio 1.2 Eco GPL', fuelType: 'benzina_gpl' });
    expect(KIA_RIO_IV_GPL.deadlines.map((d) => d.type)).toEqual(['assicurazione', 'bollo', 'revisione', 'serbatoio_gpl']);
  });

  it('spiegazione del modello nel modulo', () => {
    expect(describeTemplate(KIA_RIO_IV_GPL)).toMatch(
      /^Compila marca, modello e alimentazione e crea 9 piani di manutenzione e le scadenze di assicurazione, bollo, revisione e serbatoio GPL\./,
    );
    expect(describeTemplate(null)).toContain('Con un modello');
  });
});
