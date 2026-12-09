import { test as base } from '@playwright/test';
import { OfficerSurveyPage } from '../pages/OfficerSurveyPage';
import { type SurveyView } from '../data/officerSurvey.data';
import { uniqueTag } from '../utils/text';

/**
 * `makeSurveyTest(view)` — a `test` for one view of the Officer Teamwork Survey (officer or principal view).
 *
 * `reviews` — the Officer Teamwork Survey page, already opened AS `view.impersonate` (impersonate, Back To Application,
 *             tab clicked BY NAME) and loaded.
 * `tag`     — a per-test unique string; put it in the answers you create so the run log shows which test made what.
 *
 * Teardown deletes the current-period survey of every officer the test submitted for (`reviews.created`), even when the
 * test failed half way, so staging is left as found. The table does not show the answers, so cleanup goes by officer.
 * If cleanup itself fails, the officers are printed so the rows can be removed by hand.
 */
export function makeSurveyTest(view: SurveyView) {
  return base.extend<{ reviews: OfficerSurveyPage; tag: string }>({
    // eslint-disable-next-line no-empty-pattern
    tag: async ({}, use) => {
      await use(uniqueTag());
    },

    reviews: async ({ page }, use, testInfo) => {
      const reviews = new OfficerSurveyPage(page, view);
      await reviews.goto();

      await use(reviews);

      try {
        await reviews.deleteSurveysCreated({ reload: testInfo.status !== testInfo.expectedStatus });
      } catch (error) {
        console.warn(`Teardown could not delete the surveys of ${[...reviews.created].join(' | ')} (as ${view.impersonate}) — remove them manually.\n${error}`);
      }
    },
  });
}
