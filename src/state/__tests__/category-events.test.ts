/** "+ Nuova" nei moduli (v1.1, P38): la categoria nuova va solo al modulo da cui è partita. */
import { announceCategoryCreated, newCategoryRequest, onCategoryCreated } from '../category-events';

describe('categoria creata da un modulo', () => {
  test('con due moduli aperti uno sopra l\'altro, la riceve solo quello che l\'ha chiesta', () => {
    const plan = newCategoryRequest();
    const service = newCategoryRequest();
    const got: string[] = [];
    const stopPlan = onCategoryCreated(plan, (key) => got.push(`piano:${key}`));
    const stopService = onCategoryCreated(service, (key) => got.push(`intervento:${key}`));
    announceCategoryCreated(service, 'c_1');
    expect(got).toEqual(['intervento:c_1']);
    stopService();
    announceCategoryCreated(service, 'c_2');
    expect(got).toEqual(['intervento:c_1']);
    stopPlan();
  });
});
