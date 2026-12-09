// Shared test suite for the "Officer Teamwork Survey" tab. The tab has two views with the same functionality but
// different wording (and review period): `defineOfficerSurveyTests(OFFICER_VIEW)` and `(PRINCIPAL_VIEW)` register the
// same tests for each view; the two spec files in tests/ just call this. Plan: specs/officer-teamwork-survey.md.
//
// STATUS: written from live dumps of staging (2026-12-09) and the user's screenshots; not yet run. The success/delete
// toast texts are matched by pattern (MESSAGES.submitted / deleted) until a run prints the real wording
// (`[save]   toast: ...` lines in the run log).
//
// The officers are NOT fixed: every data-changing test picks its officers at random (never someone who already has a
// survey, never the impersonated person) and prints the choice (`[pick] ...`).
//
// Layout
//   1. Page basics          — read-only (wording, options, headers, icons, validation)
//   2. Officers list        — read-only (the list on the right: "+", sort, filters)
//   3. Submit, edit, delete — each test creates its own surveys (the fixture deletes them)
//   4. Sorting and filters of My Submissions
//   5. Full cycle for 5 random officers
//   6. Extra checks         — persistence, unsaved form, special characters, long answer

import { expect, type Locator } from '@playwright/test';
import { makeSurveyTest } from '../fixtures/officerSurvey.fixture';
import { LIST_COLUMN, OFFICER_COLUMN, type OfficerSurveyPage } from '../pages/OfficerSurveyPage';
import { type Person } from '../pages/ReviewTabPage';
import {
  BANNER_LINK_HREF_PART,
  BANNER_LINK_TEXT,
  FILTERABLE_COLUMN_COUNT,
  LIST_HEADERS,
  OTHER_COMMENTS,
  MESSAGES,
  OFFICER_NAME_FORMAT,
  RATING_OPTIONS,
  RATING_PLACEHOLDER,
  SORTABLE_COLUMN_COUNT,
  bannerText,
  formLabelsFor,
  ratingPattern,
  type SurveyView,
} from '../data/officerSurvey.data';
import { NOT_SELECTED, REVIEW_PERIOD_FORMAT, STAGE, TAB_NAMES } from '../data/officeHeadReviews.data';
import { compareText, compareUsDates, isSorted, normalize, stamped, submittedDateCandidates } from '../utils/text';

const TAB_NAME = 'Officer Teamwork Survey';

/** The start of `${tag} ${filler…}` up to and including its `count`-th non-space character. */
function textWithChars(tag: string, filler: string, count: number): string {
  const source = `${tag} ${filler.repeat(Math.ceil((count * 2) / filler.length))}`;
  let seen = 0;
  for (let i = 0; i < source.length; i++) {
    if (!/\s/.test(source[i]) && ++seen === count) return source.slice(0, i + 1);
  }
  throw new Error('filler too short');
}

export function defineOfficerSurveyTests(view: SurveyView) {
  const test = makeSurveyTest(view);
  const suite = `Officer Teamwork Survey — ${view.title}`;

  // ---------------------------------------------------------------------------------------------------
  // Shared assertions (used by several tests)
  // ---------------------------------------------------------------------------------------------------

  /** Form is in "new survey" state: period preselected, nothing else chosen, answers empty, no Cancel button. */
  async function expectBlankForm(reviews: OfficerSurveyPage, { anonymous = true } = {}) {
    await expect(reviews.selectedValue(reviews.reviewPeriodSelect)).toHaveText(view.period());
    await expect(reviews.selectedValue(reviews.personSelect)).toHaveText(NOT_SELECTED);
    for (let q = 1; q <= 5; q++) {
      await expect(reviews.selectedValue(reviews.ratingSelect(q)), `question ${q}`).toHaveText(RATING_PLACEHOLDER);
    }
    for (let e = 0; e < 3; e++) await expect(reviews.editorAt(e), `editor ${e + 1}`).toHaveText('');
    if (anonymous) await expect(reviews.anonymousBox).toBeChecked();
    await expect(reviews.cancelButton).toBeHidden();
  }

  /** Form is in edit mode: period + officer locked, ratings / answers / Anonymous loaded and editable, Submit + Cancel shown. */
  async function expectEditMode(reviews: OfficerSurveyPage, person: Person, ratings: string[], comments: string, anonymous: boolean) {
    await expect(reviews.reviewPeriodSelect).toHaveClass(/ant-select-disabled/);
    await expect(reviews.personSelect).toHaveClass(/ant-select-disabled/);
    await expect(reviews.selectedValue(reviews.reviewPeriodSelect)).toHaveText(view.period());
    await expect(reviews.selectedValue(reviews.personSelect)).toHaveText(person.name);
    for (const [i, rating] of ratings.entries()) {
      await expect(reviews.ratingSelect(i + 1), `question ${i + 1} editable`).not.toHaveClass(/ant-select-disabled/);
      await expect(reviews.selectedValue(reviews.ratingSelect(i + 1)), `question ${i + 1}`).toHaveText(rating);
    }
    for (const [i, text] of reviews.answersFor(comments).entries()) await expect(reviews.editorAt(i), `editor ${i + 1}`).toHaveText(text);
    await expect(reviews.anonymousBox).toBeChecked({ checked: anonymous });
    await expect(reviews.submitButton).toBeVisible();
    await expect(reviews.cancelButton).toBeVisible();
  }

  /** A My Submissions row shows exactly what was submitted: the rating of each question in its own column. */
  async function expectRowValues(reviews: OfficerSurveyPage, row: Locator, person: Person, ratings: string[], anonymous: boolean) {
    await expect(reviews.cell(row, OFFICER_COLUMN.name)).toHaveText(person.name);
    await expect(reviews.cell(row, OFFICER_COLUMN.period)).toHaveText(view.period());
    for (const [i, rating] of ratings.entries()) {
      await expect(reviews.cell(row, OFFICER_COLUMN.q1 + i), `${view.tableHeaders[OFFICER_COLUMN.q1 + i]} column`).toHaveText(rating);
    }
    await expect(reviews.cell(row, OFFICER_COLUMN.anonymous)).toHaveText(anonymous ? 'Yes' : 'No');
    await expect(reviews.cell(row, OFFICER_COLUMN.date)).toHaveText(new RegExp(`^(${submittedDateCandidates().join('|')})$`));
  }

  /**
   * The eye icon's read-only pop-up ("Officer Teamwork Survey", Close button): each label with its value (period, officer,
   * the five questions with their ratings, Anonymous Feedback) and the three answers under their questions.
   * innerText is whitespace-normalised, so a label and its value read "Label : value".
   */
  async function expectViewModal(reviews: OfficerSurveyPage, row: Locator, person: Person, ratings: string[], comments: string, anonymous = true) {
    await reviews.openView(row);
    const text = normalize(await reviews.viewModal.innerText());
    expect(text).toContain(TAB_NAME);
    expect(text).toContain(`Review Period : ${view.period()}`);
    expect(text).toContain(`Officer Name : ${person.name}`);
    for (const [i, question] of view.questions.entries()) {
      expect(text, `question ${i + 1}`).toContain(`${question} : ${ratings[i]}`);
    }
    const [first, second, other] = reviews.answersFor(comments);
    expect(text, 'first answer under its question').toContain(`${view.answerQuestions[0]} ${normalize(first)}`);
    expect(text, 'second answer under its question').toContain(`${view.answerQuestions[1]} ${normalize(second)}`);
    expect(text, 'other comments').toContain(`${OTHER_COMMENTS} : ${normalize(other)}`);
    expect(text, 'anonymous').toContain(`Anonymous Feedback : ${anonymous ? 'Yes' : 'No'}`);
    await reviews.closeView();
  }

  const expectSubmittedToast = (reviews: OfficerSurveyPage) => expect(reviews.toastMatching(MESSAGES.submitted)).toBeVisible();

  // ===================================================================================================
  // 1. PAGE BASICS (read-only)
  // ===================================================================================================
  test.describe(`${suite} — page basics (read-only)`, () => {
    test('is reached by clicking its tab by name while impersonating; the other officer tabs are there too', async ({ reviews }) => {
      await expect(reviews.page).toHaveURL(/\/officerteamworksurvey$/);
      await expect(reviews.page.locator('.navbar-text')).toContainText(`Impersonated as: ${view.impersonate}`);
      await expect(reviews.tabLinks.filter({ hasText: TAB_NAME })).toHaveClass(/active/);
      // Position-independent: the tab is not always in the same place, so check by name only.
      for (const name of TAB_NAMES) await expect(reviews.tabLinks.filter({ hasText: name }), name).toHaveCount(1);
    });

    test('the blue notice shows the exact expected wording and its link opens the guidance in a new tab', async ({ reviews }) => {
      await expect(reviews.banner).toHaveCount(1);
      // The notice text arrives a moment after the box is drawn (the first run read it empty), so let the assertion retry.
      await expect(reviews.banner).toHaveText(bannerText()); // exact wording, whitespace-normalised

      const link = reviews.banner.getByRole('link');
      await expect(link).toHaveCount(1);
      await expect(link).toHaveText(BANNER_LINK_TEXT);
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('href', new RegExp(BANNER_LINK_HREF_PART)); // not clicked: it is a SharePoint document
    });

    test('form starts with the expected defaults', async ({ reviews }) => {
      await expect(reviews.selectedValue(reviews.reviewPeriodSelect)).toHaveText(view.period());
      await expect(reviews.selectedValue(reviews.personSelect)).toHaveText(NOT_SELECTED);
      for (let q = 1; q <= 5; q++) await expect(reviews.selectedValue(reviews.ratingSelect(q)), `question ${q}`).toHaveText(RATING_PLACEHOLDER);
      for (let e = 0; e < 3; e++) await expect(reviews.editorAt(e), `editor ${e + 1}`).toHaveText('');
      await expect(reviews.statusBars).toHaveCount(3);
      for (const bar of await reviews.statusBars.all()) {
        await expect(bar).toContainText(/chars:\s*0/i);
        await expect(bar).toContainText(/words:\s*0/i);
      }
      await expect(reviews.anonymousBox).toBeChecked(); // Anonymous Feedback is on by default
      await expect(reviews.submitButton).toBeEnabled();
      await expect(reviews.cancelButton).toBeHidden(); // Cancel exists in edit mode only
    });

    test('the form has exactly these fields and questions, in this order', async ({ reviews }) => {
      expect(await reviews.formLabels()).toEqual(formLabelsFor(view));
      await expect(reviews.form.locator('.ant-select:visible')).toHaveCount(7); // period, officer, 5 ratings
      await expect(reviews.form.locator('.jodit-wysiwyg')).toHaveCount(3);
      await expect(reviews.anonymousBox).toHaveCount(1);
    });

    test('Review Period offers exactly the survey period of this view', async ({ reviews }) => {
      const options = await reviews.readOptions(reviews.reviewPeriodSelect);
      expect(options).toEqual([view.period()]);
      for (const option of options) expect(option).toMatch(REVIEW_PERIOD_FORMAT);
    });

    for (let q = 1; q <= 5; q++) {
      test(`rating question ${q} offers -----Select-----, 1 to 5 (Strongly Disagree … Strongly Agree) and N/A, in that order`, async ({ reviews }) => {
        expect(await reviews.readRatingOptions(q)).toEqual(RATING_OPTIONS);
      });
    }

    test('Officer Name dropdown lists officers as "Last, First", each once, and includes everyone on the right-hand list', async ({ reviews }) => {
      const options = await reviews.readOfficerOptions();
      expect(options.length).toBeGreaterThan(0); // the list is not fixed, so only its shape is checked
      for (const option of options) expect(option).toMatch(OFFICER_NAME_FORMAT);
      expect(new Set(options).size, 'an officer appears twice').toBe(options.length);
      for (const listed of await reviews.listedOfficers()) {
        expect(options, `${listed} is on the right-hand list but missing from the dropdown`).toContain(listed);
      }
    });

    test('typing in the Officer Name dropdown narrows it to matching names', async ({ reviews }) => {
      const [person] = await reviews.randomOfficers(1);
      const typed = person.name.slice(0, 3);
      await reviews.personSelect.click();
      await reviews.page.keyboard.type(typed);

      const shown = reviews.page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option');
      await expect(shown.filter({ hasText: person.name })).toHaveCount(1);
      for (const text of await shown.allInnerTexts()) expect(normalize(text).toLowerCase()).toContain(typed.toLowerCase());

      // After typing, Escape only clears the text, so click away to close the list.
      await reviews.clickAway();
      await expect(shown).toHaveCount(0);
    });

    test('each answer editor has its own counter', async ({ reviews }) => {
      await reviews.setAnswer(0, 'sdgdfg');
      // The bar reads "Chars: 6Words: 1" with no gap, so `\b` can't end the number; (?!\d) can.
      await expect(reviews.statusBars.nth(0)).toContainText(/chars:\s*6(?!\d)/i);
      await expect(reviews.statusBars.nth(0)).toContainText(/words:\s*1(?!\d)/i);
      await expect(reviews.statusBars.nth(1)).toContainText(/chars:\s*0(?!\d)/i);
      await expect(reviews.statusBars.nth(2)).toContainText(/chars:\s*0(?!\d)/i);

      await reviews.setAnswer(2, 'hello world');
      // "hello world" is 11 characters, but the Jodit counter does not count the space → Chars: 10.
      await expect(reviews.statusBars.nth(2)).toContainText(/chars:\s*10(?!\d)/i);
      await expect(reviews.statusBars.nth(2)).toContainText(/words:\s*2(?!\d)/i);
      await expect(reviews.statusBars.nth(0)).toContainText(/chars:\s*6(?!\d)/i);
      await expect(reviews.statusBars.nth(1)).toContainText(/chars:\s*0(?!\d)/i);
    });

    test('My Submissions headers are exactly the expected ten', async ({ reviews }) => {
      expect(await reviews.headerTexts()).toEqual(view.tableHeaders);
    });

    test('My Submissions: sort arrows and filter funnels are on the right columns only', async ({ reviews }) => {
      const headers = view.tableHeaders;
      for (const [i, name] of headers.entries()) {
        const sortable = i < SORTABLE_COLUMN_COUNT;
        const filterable = i < FILTERABLE_COLUMN_COUNT;
        await expect(reviews.headerCell(name).locator('.ant-table-column-sorter'), `${name} sorter`).toHaveCount(sortable ? 1 : 0);
        await expect(reviews.filterTrigger(name), `${name} funnel`).toHaveCount(filterable ? 1 : 0);
      }
    });

    test('the officers list on the right has the expected headers; sort on Officer Name, filters on Officer Name and Matters', async ({ reviews }) => {
      expect(await reviews.listHeaderTexts()).toEqual(LIST_HEADERS);
      await expect(reviews.listHeader('Officer Name').locator('.ant-table-column-sorter')).toHaveCount(1);
      await expect(reviews.listHeader('Officer Name').locator('.ant-table-filter-trigger')).toHaveCount(1);
      await expect(reviews.listHeader('Matters').locator('.ant-table-column-sorter')).toHaveCount(0);
      await expect(reviews.listHeader('Matters').locator('.ant-table-filter-trigger')).toHaveCount(1);
      await expect(reviews.listHeader('Action').locator('.ant-table-filter-trigger')).toHaveCount(0);
    });

    // --- mandatory-field validation (nothing is saved: Submit is blocked client-side) ------------------
    test('Submit with everything empty shows "Officer Name is required." and "Required." for each of the five ratings', async ({ reviews }) => {
      await reviews.submitButton.click();
      await expect(reviews.errors).toHaveText([
        MESSAGES.officerRequired,
        MESSAGES.ratingRequired,
        MESSAGES.ratingRequired,
        MESSAGES.ratingRequired,
        MESSAGES.ratingRequired,
        MESSAGES.ratingRequired,
      ]);
      await expect(reviews.toastMatching(MESSAGES.submitted)).toBeHidden();
    });

    test('Submit with only the Officer Name missing shows just that error', async ({ reviews }) => {
      for (let q = 1; q <= 5; q++) await reviews.selectRating(q, ratingPattern(0)[q - 1]);
      await reviews.submitButton.click();
      await expect(reviews.errors).toHaveText([MESSAGES.officerRequired]);
    });

    for (let missing = 1; missing <= 5; missing++) {
      test(`Submit with only rating question ${missing} missing shows just one "Required."`, async ({ reviews }) => {
        const [person] = await reviews.randomOfficers(1);
        await reviews.selectPerson(person);
        for (let q = 1; q <= 5; q++) if (q !== missing) await reviews.selectRating(q, ratingPattern(0)[q - 1]);
        await reviews.submitButton.click();
        await expect(reviews.errors).toHaveText([MESSAGES.ratingRequired]);
      });
    }

    test('a required-field error clears once the field is filled', async ({ reviews }) => {
      await reviews.submitButton.click();
      await expect(reviews.errors).toHaveCount(6);

      await reviews.selectRating(1, '4 - Agree');
      await expect(reviews.errors).toHaveCount(5); // the error clears on change, not only on the next Submit

      const [person] = await reviews.randomOfficers(1);
      await reviews.selectPerson(person);
      await expect(reviews.errors).toHaveText([MESSAGES.ratingRequired, MESSAGES.ratingRequired, MESSAGES.ratingRequired, MESSAGES.ratingRequired]);
    });
  });

  // ===================================================================================================
  // 2. THE OFFICERS LIST ON THE RIGHT (read-only)
  // ===================================================================================================
  test.describe(`${suite} — officers list on the right (read-only)`, () => {
    test('lists each officer once as "Last, First", every one with a "+" or a pencil', async ({ reviews }) => {
      const names = await reviews.listedOfficers();
      expect(names.length).toBeGreaterThan(0);
      for (const name of names) expect(name).toMatch(OFFICER_NAME_FORMAT);
      expect(new Set(names).size, 'an officer is listed twice').toBe(names.length);
      for (const name of names) {
        await expect(reviews.listIcon(name), name).toHaveAttribute('data-icon', /^(plus|pen-to-square)$/);
      }
    });

    test('the "+" of an officer selects that officer in the Officer Name dropdown', async ({ reviews }) => {
      const [person] = await reviews.randomOfficers(1, 'list');
      await reviews.listButton(person.name).click();
      await expect(reviews.selectedValue(reviews.personSelect)).toHaveText(person.name);
      await expect(reviews.personSelect).not.toHaveClass(/ant-select-disabled/);
      await expect(reviews.cancelButton).toBeHidden(); // still a new survey
    });

    test('sorts by Officer Name: ascending, then descending', async ({ reviews }) => {
      await reviews.listHeader('Officer Name').click();
      await expect.poll(async () => isSorted(await reviews.listedOfficers(), 'asc', compareText)).toBe(true);
      await reviews.listHeader('Officer Name').click();
      await expect.poll(async () => isSorted(await reviews.listedOfficers(), 'desc', compareText)).toBe(true);
    });

    test('Officer Name filter: search, tick, OK narrows the list; Reset restores it', async ({ reviews }) => {
      const names = await reviews.listedOfficers();
      const total = names.length;
      const target = names[Math.min(1, names.length - 1)];

      await reviews.openListFilter('Officer Name');
      await expect(reviews.filterSearch()).toBeVisible();
      await expect(reviews.filterButton('OK')).toBeVisible();
      await expect(reviews.filterButton('Reset')).toBeVisible();
      await expect(reviews.filterOption(target)).toBeVisible();

      const search = target.slice(0, 3);
      await reviews.filterSearch().fill(search);
      await expect
        .poll(async () => (await reviews.filterOptions().allInnerTexts()).every((t) => normalize(t).toLowerCase().includes(search.toLowerCase())))
        .toBe(true);
      await reviews.filterSearch().fill('');

      await reviews.filterOption(target).click();
      await reviews.filterButton('OK').click();
      await expect(reviews.filterPopup).toBeHidden();
      await expect.poll(async () => (await reviews.listedOfficers()).join('|')).toBe(target);

      await reviews.openListFilter('Officer Name');
      await reviews.filterButton('Reset').click();
      await reviews.page.keyboard.press('Escape');
      await expect(reviews.filterPopup).toBeHidden();
      await expect(reviews.listRows).toHaveCount(total);
    });

    test('Matters search: a matter keeps only the officers who have it; Reset restores the list', async ({ reviews }) => {
      const total = await reviews.listRows.count();
      const matters = normalize(await reviews.listRows.first().locator('td').nth(LIST_COLUMN.matters).innerText());
      const term = matters.split(';')[0].trim();

      await reviews.openListFilter('Matters');
      await reviews.filterPopup.locator('input').first().fill(term);
      await reviews.filterPopup.getByRole('button', { name: 'Search', exact: true }).click();
      await expect
        .poll(async () => {
          const texts = await reviews.listRows.locator('td:nth-child(2)').allInnerTexts();
          return texts.length > 0 && texts.every((t) => normalize(t).toLowerCase().includes(term.toLowerCase()));
        })
        .toBe(true);

      await reviews.openListFilter('Matters');
      await reviews.filterPopup.getByRole('button', { name: 'Reset', exact: true }).click();
      await reviews.page.keyboard.press('Escape');
      await expect(reviews.filterPopup).toBeHidden();
      await expect(reviews.listRows).toHaveCount(total);
    });
  });

  // ===================================================================================================
  // 3. SUBMIT, EDIT, DELETE (each test creates its own surveys; the fixture deletes them)
  // ===================================================================================================
  test.describe(`${suite} — submit, edit, delete`, () => {
    test.describe.configure({ timeout: 150_000 });

    // --- submit ----------------------------------------------------------------------------------------
    test('Submit with only the required fields saves the survey: toast, ratings in the right columns, Anonymous Yes, blank form', async ({ reviews }) => {
      const [person] = await reviews.randomOfficers(1);
      reviews.ratings = ratingPattern(0);
      await reviews.fillAndSubmitRequiredOnly(person);

      await expectSubmittedToast(reviews);
      const row = reviews.rowFor(person.name);
      await expect(row).toHaveCount(1);
      await expectRowValues(reviews, row, person, ratingPattern(0), true); // Anonymous Feedback is on by default
      await expectBlankForm(reviews);
    });

    for (let shift = 0; shift < 6; shift++) {
      test(`ratings pattern ${shift + 1} of 6 (every question a different value, N/A included) shows in the right columns and in the view pop-up`, async ({ reviews, tag }) => {
        const [person] = await reviews.randomOfficers(1);
        reviews.ratings = ratingPattern(shift);
        const row = await reviews.createReview(person, tag);
        await expectRowValues(reviews, row, person, ratingPattern(shift), true);
        await expectViewModal(reviews, row, person, ratingPattern(shift), stamped(tag, STAGE.created));
      });
    }

    test('a survey with all three answers shows them in the view pop-up and in the edit view', async ({ reviews, tag }) => {
      const [person] = await reviews.randomOfficers(1);
      reviews.ratings = ratingPattern(2);
      const row = await reviews.createReview(person, tag);
      const comments = stamped(tag, STAGE.created);

      await expectViewModal(reviews, row, person, ratingPattern(2), comments);
      await reviews.openEdit(row);
      await expectEditMode(reviews, person, ratingPattern(2), comments, true);
    });

    test('Anonymous Feedback unticked is saved and shown as No', async ({ reviews }) => {
      const [person] = await reviews.randomOfficers(1);
      reviews.ratings = ratingPattern(1);
      reviews.anonymous = false;
      await reviews.selectReviewPeriod();
      await reviews.selectPerson(person);
      await reviews.fillRatingsAndAnswers('anonymous off');
      reviews.created.add(person.name);
      await reviews.submit();

      await expectSubmittedToast(reviews);
      await expectRowValues(reviews, reviews.rowFor(person.name), person, ratingPattern(1), false);
      await expectBlankForm(reviews, { anonymous: false }); // whether it resets to ticked is not part of this check
    });

    for (const anonymous of [true, false]) {
      test(`Submit through the "+" of the officers list with Anonymous Feedback ${anonymous ? 'Yes' : 'No'}: answers land in the right columns`, async ({ reviews, tag }) => {
        const [person] = await reviews.randomOfficers(1, 'list');
        reviews.ratings = ratingPattern(anonymous ? 3 : 4);
        reviews.anonymous = anonymous;
        const comments = stamped(tag, STAGE.created);

        await reviews.submitViaPlus(person, comments);

        await expectSubmittedToast(reviews);
        const row = reviews.rowFor(person.name);
        await expect(row).toHaveCount(1);
        await expectRowValues(reviews, row, person, reviews.ratings, anonymous);
        await expectViewModal(reviews, row, person, reviews.ratings, comments, anonymous);
        await expect(reviews.listIcon(person.name)).toHaveAttribute('data-icon', 'pen-to-square'); // surveyed: pencil instead of "+"
      });
    }

    test('the success toast closes with its × button', async ({ reviews }) => {
      const [person] = await reviews.randomOfficers(1);
      await reviews.fillAndSubmitRequiredOnly(person);
      await expectSubmittedToast(reviews);
      await reviews.page.locator('.ant-notification-notice-close').first().click();
      await expect(reviews.toastMatching(MESSAGES.submitted)).toBeHidden();
    });

    test('the success toast dismisses itself without any click', async ({ reviews }) => {
      const [person] = await reviews.randomOfficers(1);
      await reviews.fillAndSubmitRequiredOnly(person);
      await expectSubmittedToast(reviews);
      await expect(reviews.toastMatching(MESSAGES.submitted)).toBeHidden({ timeout: 30_000 });
    });

    // --- edit via the pencil in My Submissions -------------------------------------------------------------
    test('Edit icon loads the survey: period + officer locked, ratings / answers / Anonymous editable; Submit updates the same survey', async ({ reviews, tag }) => {
      const [person] = await reviews.randomOfficers(1);
      reviews.ratings = ratingPattern(0);
      const row = await reviews.createReview(person, tag);
      const before = await reviews.rows.count();

      await reviews.openEdit(row);
      await expectEditMode(reviews, person, ratingPattern(0), stamped(tag, STAGE.created), true);

      const edited = ratingPattern(3);
      for (const [i, rating] of edited.entries()) await reviews.selectRating(i + 1, rating);
      await reviews.setAnonymous(false);
      await reviews.setAnswers(stamped(tag, STAGE.editedViaIcon));
      await reviews.submit();

      await expectSubmittedToast(reviews); // same toast for add and update
      await expectRowValues(reviews, row, person, edited, false);
      await expect(reviews.rows).toHaveCount(before); // updated in place, no second survey
      await expectBlankForm(reviews, { anonymous: false });
      await expectViewModal(reviews, row, person, edited, stamped(tag, STAGE.editedViaIcon), false);
    });

    test('changing only one rating of an existing survey is saved; the other ratings and the answers stay', async ({ reviews, tag }) => {
      const [person] = await reviews.randomOfficers(1);
      reviews.ratings = ratingPattern(0);
      const row = await reviews.createReview(person, tag);

      await reviews.openEdit(row);
      await reviews.selectRating(3, 'N/A');
      await reviews.submit();

      const expected = [...ratingPattern(0)];
      expected[2] = 'N/A';
      await expectRowValues(reviews, row, person, expected, true);
      await expectViewModal(reviews, row, person, expected, stamped(tag, STAGE.created));
    });

    test('Cancel in edit mode discards the changes (edit-icon route)', async ({ reviews, tag }) => {
      const [person] = await reviews.randomOfficers(1);
      reviews.ratings = ratingPattern(1);
      const row = await reviews.createReview(person, tag);

      await reviews.openEdit(row);
      await reviews.selectRating(1, 'N/A');
      await reviews.setAnswer(0, stamped(tag, STAGE.cancelledEdit));
      await reviews.cancelEdit();

      await expectRowValues(reviews, row, person, ratingPattern(1), true); // original, unchanged
      await expectBlankForm(reviews);
    });

    // --- edit via the pencil in the officers list ------------------------------------------------------------
    test('the pencil in the officers list ("Edit Review") loads the survey; changed ratings, answers and Anonymous save into the same survey', async ({ reviews, tag }) => {
      const [person] = await reviews.randomOfficers(1, 'list');
      reviews.ratings = ratingPattern(2);
      const row = await reviews.createReview(person, tag);
      const before = await reviews.rows.count();
      await expect(reviews.listIcon(person.name)).toHaveAttribute('data-icon', 'pen-to-square');

      await reviews.listButton(person.name).hover();
      await expect(reviews.page.locator('.ant-tooltip:not(.ant-tooltip-hidden)')).toContainText('Edit Review');

      await reviews.listButton(person.name).click();
      await expect(reviews.cancelButton).toBeVisible();
      await expectEditMode(reviews, person, ratingPattern(2), stamped(tag, STAGE.created), true);

      const edited = ratingPattern(5);
      for (const [i, rating] of edited.entries()) await reviews.selectRating(i + 1, rating);
      await reviews.setAnonymous(false);
      await reviews.setAnswers(stamped(tag, STAGE.editedViaIcon));
      await reviews.submit();

      await expectSubmittedToast(reviews);
      await expectRowValues(reviews, row, person, edited, false);
      await expect(reviews.rows).toHaveCount(before); // the same survey updated, no second one
      await expectViewModal(reviews, row, person, edited, stamped(tag, STAGE.editedViaIcon), false);
      await expect(reviews.listIcon(person.name)).toHaveAttribute('data-icon', 'pen-to-square');
    });

    test('the pencil in the officers list: changes made and then Cancel are not applied', async ({ reviews, tag }) => {
      const [person] = await reviews.randomOfficers(1, 'list');
      reviews.ratings = ratingPattern(2);
      const row = await reviews.createReview(person, tag);

      await reviews.listButton(person.name).click();
      await expect(reviews.cancelButton).toBeVisible();
      for (const [i, rating] of ratingPattern(5).entries()) await reviews.selectRating(i + 1, rating);
      await reviews.setAnonymous(false);
      await reviews.setAnswers(stamped(tag, STAGE.cancelledEdit));
      await reviews.cancelEdit();

      await expectBlankForm(reviews); // Cancel returns to the blank "new survey" form
      await expectRowValues(reviews, row, person, ratingPattern(2), true); // table unchanged
      await expectViewModal(reviews, row, person, ratingPattern(2), stamped(tag, STAGE.created)); // answers unchanged too
    });

    // --- edit via the "review already exists" prompt -----------------------------------------------------------
    test('selecting an already-surveyed officer shows the "review already exists" prompt', async ({ reviews, tag }) => {
      const [person] = await reviews.randomOfficers(1);
      await reviews.createReview(person, tag);

      await reviews.selectReviewPeriod();
      await reviews.selectPerson(person);

      await expect(reviews.duplicateMessage).toBeVisible();
      await expect(reviews.page.getByText(MESSAGES.duplicate)).toBeVisible();
      await expect(reviews.yesButton).toBeVisible();
      await expect(reviews.noButton).toBeVisible();
      await expect(reviews.submitButton).toBeDisabled(); // Submit is blocked while the prompt is up
    });

    test('no duplicate prompt for an officer without a survey', async ({ reviews }) => {
      const [person] = await reviews.randomOfficers(1);

      await reviews.selectReviewPeriod();
      await reviews.selectPerson(person);

      // Negative check (can pass early); the positive test above proves the prompt does appear when it should.
      await expect(reviews.duplicateMessage).toBeHidden();
    });

    test('duplicate prompt → No loads nothing into the form', async ({ reviews, tag }) => {
      const [person] = await reviews.randomOfficers(1);
      await reviews.createReview(person, tag);

      await reviews.selectReviewPeriod();
      await reviews.selectPerson(person);
      await expect(reviews.duplicateMessage).toBeVisible();
      await reviews.noButton.click();

      for (let e = 0; e < 3; e++) await expect(reviews.editorAt(e)).toHaveText('');
      await expect(reviews.cancelButton).toBeHidden();
      await expect(reviews.duplicateMessage).toBeHidden(); // the prompt goes away after No
    });

    test('duplicate prompt → Yes loads the survey; edited ratings and answers save into the same survey', async ({ reviews, tag }) => {
      const [person] = await reviews.randomOfficers(1);
      reviews.ratings = ratingPattern(4);
      const row = await reviews.createReview(person, tag);
      const before = await reviews.rows.count();

      await reviews.startEditViaDuplicate(person);
      await expectEditMode(reviews, person, ratingPattern(4), stamped(tag, STAGE.created), true);

      const edited = ratingPattern(1);
      for (const [i, rating] of edited.entries()) await reviews.selectRating(i + 1, rating);
      await reviews.setAnswers(stamped(tag, STAGE.editedViaDuplicate));
      await reviews.submit();

      await expectSubmittedToast(reviews);
      await expectRowValues(reviews, row, person, edited, true);
      await expect(reviews.rows).toHaveCount(before); // overridden, not duplicated
    });

    test('Cancel in edit mode discards the changes (duplicate-prompt route)', async ({ reviews, tag }) => {
      const [person] = await reviews.randomOfficers(1);
      reviews.ratings = ratingPattern(5);
      const row = await reviews.createReview(person, tag);

      await reviews.startEditViaDuplicate(person);
      await reviews.selectRating(2, '1 - Strongly Disagree');
      await reviews.cancelEdit();

      await expectRowValues(reviews, row, person, ratingPattern(5), true);
    });

    // --- delete --------------------------------------------------------------------------------------------------
    test('Delete asks for confirmation; Cancel keeps the survey', async ({ reviews, tag }) => {
      const [person] = await reviews.randomOfficers(1);
      const row = await reviews.createReview(person, tag);

      await reviews.actionButton(row, 'delete').click();
      await expect(reviews.deletePopoverTitle()).toHaveText(MESSAGES.deleteTitle(person.name));
      await expect(reviews.deletePopoverText()).toHaveText(MESSAGES.deleteText);
      await reviews.deletePopover.getByRole('button', { name: 'Cancel', exact: true }).click();

      await expect(reviews.deletePopover).toBeHidden();
      await expect(row).toHaveCount(1);
    });

    test('Delete → OK removes the survey, shows the toast; the "+" comes back and the officer can be surveyed again', async ({ reviews, tag }) => {
      const [person] = await reviews.randomOfficers(1, 'list');
      const row = await reviews.createReview(person, tag);
      await expect(reviews.listIcon(person.name)).toHaveAttribute('data-icon', 'pen-to-square');

      await reviews.deleteRow(row, 'OK');

      await expect(reviews.toastMatching(MESSAGES.deleted)).toBeVisible();
      await expect(row).toHaveCount(0);
      await expect(reviews.listIcon(person.name)).toHaveAttribute('data-icon', 'plus');

      await reviews.selectReviewPeriod();
      await reviews.selectPerson(person);
      await expect(reviews.duplicateMessage).toBeHidden(); // fresh again
    });

    test('surveys from a past period have no Edit/Delete buttons', async ({ reviews }) => {
      const pastRows = reviews.rows.filter({ hasNotText: view.period() });
      test.skip((await pastRows.count()) === 0, 'No past-period surveys in My Submissions to check');

      for (const row of await pastRows.all()) {
        await expect(reviews.actionButton(row, 'edit')).toHaveCount(0);
        await expect(reviews.actionButton(row, 'delete')).toHaveCount(0);
      }
    });

    test('pagination defaults to 30 per page', async ({ reviews, tag }) => {
      const [person] = await reviews.randomOfficers(1);
      await reviews.createReview(person, tag);
      await expect(reviews.pageSize).toHaveText(MESSAGES.defaultPageSize);
    });
  });

  // ===================================================================================================
  // 4. SORTING AND FILTERS OF MY SUBMISSIONS (needs several rows → create three)
  // ===================================================================================================
  test.describe(`${suite} — My Submissions sorting and filters`, () => {
    test.describe.configure({ timeout: 240_000 });

    const SORT_RATINGS = ['1 - Strongly Disagree', '3 - Somewhat Agree', '5 - Strongly Agree'];
    const SORT_ANONYMOUS = [true, false, true];

    /** One survey for each of three random officers; every question of survey i gets SORT_RATINGS[i]. */
    async function createThree(reviews: OfficerSurveyPage, tag: string): Promise<Person[]> {
      const people = await reviews.randomOfficers(3);
      for (const [i, person] of people.entries()) {
        reviews.ratings = Array(5).fill(SORT_RATINGS[i]);
        reviews.anonymous = SORT_ANONYMOUS[i];
        await reviews.createReview(person, `${tag}-${i}`);
      }
      return people;
    }

    // Every column but Action sorts; the rating texts all start with their digit, so text order is also rating order.
    for (let index = 0; index < SORTABLE_COLUMN_COUNT; index++) {
      const header = view.tableHeaders[index];
      const compare = index === OFFICER_COLUMN.date ? compareUsDates : compareText;
      test(`sorts by ${header}: ascending, then descending`, async ({ reviews, tag }) => {
        await createThree(reviews, tag);

        await reviews.sortBy(header);
        await expect.poll(async () => isSorted(await reviews.columnTexts(index), 'asc', compare)).toBe(true);

        await reviews.sortBy(header);
        await expect.poll(async () => isSorted(await reviews.columnTexts(index), 'desc', compare)).toBe(true);
      });
    }

    // Every column with a funnel except Date Submitted: tick one value, OK keeps only those rows, Reset brings the rest back.
    for (let index = 0; index < FILTERABLE_COLUMN_COUNT; index++) {
      const header = view.tableHeaders[index];
      test(`${header} filter: search, tick, OK narrows the table; Reset restores it`, async ({ reviews, tag }) => {
        const people = await createThree(reviews, tag);
        const total = await reviews.rows.count();
        const value =
          index === OFFICER_COLUMN.name ? people[1].name
          : index === OFFICER_COLUMN.period ? view.period()
          : index === OFFICER_COLUMN.anonymous ? 'No'
          : SORT_RATINGS[1];
        const search = value.slice(0, 3);

        await reviews.openFilter(header);
        await expect(reviews.filterSearch()).toBeVisible();
        await expect(reviews.filterButton('OK')).toBeVisible();
        await expect(reviews.filterButton('Reset')).toBeVisible();
        await expect(reviews.filterOption(value)).toBeVisible();

        await reviews.filterSearch().fill(search);
        await expect
          .poll(async () => (await reviews.filterOptions().allInnerTexts()).every((t) => normalize(t).toLowerCase().includes(search.toLowerCase())))
          .toBe(true);
        await expect(reviews.filterOption(value)).toBeVisible();
        await reviews.filterSearch().fill('');

        await reviews.filterOption(value).click();
        await reviews.filterButton('OK').click();
        await expect(reviews.filterPopup).toBeHidden();

        await expect
          .poll(async () => {
            const cells = await reviews.columnTexts(index);
            return cells.length > 0 && cells.every((c) => c === value);
          })
          .toBe(true);

        await reviews.resetFilter(header);
        await expect(reviews.rows).toHaveCount(total);
      });
    }

    test('filter Reset stays disabled until a value is ticked', async ({ reviews, tag }) => {
      const [person] = await reviews.randomOfficers(1);
      await reviews.createReview(person, tag);

      await reviews.openFilter('Officer Name');
      await expect(reviews.filterOption(person.name)).toBeVisible();
      await expect(reviews.filterButton('Reset')).toBeDisabled();

      await reviews.filterOption(person.name).click();
      await expect(reviews.filterButton('Reset')).toBeEnabled();
    });

    test('Officer Name filter: ticking two values shows rows for both', async ({ reviews, tag }) => {
      const [a, b] = await createThree(reviews, tag);

      await reviews.applyFilter('Officer Name', [a.name, b.name]);

      await expect
        .poll(async () => {
          const cells = await reviews.columnTexts(OFFICER_COLUMN.name);
          return cells.includes(a.name) && cells.includes(b.name) && cells.every((c) => [a.name, b.name].includes(c));
        })
        .toBe(true);
    });
  });

  // ===================================================================================================
  // 5. FULL CYCLE FOR 5 RANDOM OFFICERS
  // ===================================================================================================
  test.describe(`${suite} — full cycle for 5 random officers`, () => {
    test.describe.configure({ timeout: 240_000 });

    // Odd cycles start from the "+" in the officers list, even ones from the form; every step changes every rating.
    for (let i = 0; i < 5; i++) {
      const viaPlus = i % 2 === 1;
      test(`random officer ${i + 1} of 5 (${viaPlus ? 'via the "+"' : 'via the form'}): submit → edit (icon) → edit (duplicate prompt) → delete`, async ({ reviews, tag }) => {
        const [person] = await reviews.randomOfficers(1, viaPlus ? 'list' : 'dropdown');
        const row = reviews.rowFor(person.name);
        const start = ratingPattern(i);
        const viaIcon = ratingPattern(i + 2);
        const viaPrompt = ratingPattern(i + 4);

        await test.step('submit a new survey', async () => {
          reviews.ratings = start;
          reviews.anonymous = true;
          if (viaPlus) await reviews.submitViaPlus(person, stamped(tag, STAGE.created));
          else await reviews.fillAndSubmit(person, stamped(tag, STAGE.created));
          await expectSubmittedToast(reviews);
          await expect(row).toHaveCount(1);
          await expectRowValues(reviews, row, person, start, true);
          await expectViewModal(reviews, row, person, start, stamped(tag, STAGE.created));
        });

        await test.step('edit through the Edit icon (change every rating, the answers and Anonymous)', async () => {
          await reviews.dismissToasts();
          await reviews.openEdit(row);
          await expectEditMode(reviews, person, start, stamped(tag, STAGE.created), true);
          for (const [q, rating] of viaIcon.entries()) await reviews.selectRating(q + 1, rating);
          await reviews.setAnswers(stamped(tag, STAGE.editedViaIcon));
          await reviews.setAnonymous(false);
          await reviews.submit();
          await expectSubmittedToast(reviews);
          await expectRowValues(reviews, row, person, viaIcon, false);
        });

        await test.step('edit through the "review already exists" prompt (Yes)', async () => {
          await reviews.dismissToasts();
          await reviews.startEditViaDuplicate(person);
          await expectEditMode(reviews, person, viaIcon, stamped(tag, STAGE.editedViaIcon), false);
          for (const [q, rating] of viaPrompt.entries()) await reviews.selectRating(q + 1, rating);
          await reviews.setAnswers(stamped(tag, STAGE.editedViaDuplicate));
          await reviews.setAnonymous(true);
          await reviews.submit();
          await expectSubmittedToast(reviews);
          await expectRowValues(reviews, row, person, viaPrompt, true);
          await expect(row).toHaveCount(1);
          await expectViewModal(reviews, row, person, viaPrompt, stamped(tag, STAGE.editedViaDuplicate));
        });

        await test.step('delete the survey', async () => {
          await reviews.dismissToasts();
          await reviews.deleteRow(row, 'OK');
          await expect(reviews.toastMatching(MESSAGES.deleted)).toBeVisible();
          await expect(row).toHaveCount(0);
        });
      });
    }
  });

  // ===================================================================================================
  // 6. EXTRA CHECKS (persistence, unsaved form, odd input)
  // ===================================================================================================
  test.describe(`${suite} — extra checks`, () => {
    test.describe.configure({ timeout: 180_000 });

    test('a saved survey is still there, unchanged, after a reload and after visiting another tab', async ({ reviews, tag }) => {
      const [person] = await reviews.randomOfficers(1);
      reviews.ratings = ratingPattern(2);
      await reviews.createReview(person, tag);

      await reviews.goto(); // full reload (impersonates again)
      await expectRowValues(reviews, reviews.rowFor(person.name), person, ratingPattern(2), true); // includes today's MM/DD/YYYY date

      await reviews.visitTab('Office Head Reviews');
      await reviews.returnToTab();
      await expectRowValues(reviews, reviews.rowFor(person.name), person, ratingPattern(2), true);
    });

    test('a filled but unsaved form is not kept: leaving the tab and coming back shows a blank form and no survey', async ({ reviews, tag }) => {
      const [person] = await reviews.randomOfficers(1);
      await reviews.selectReviewPeriod();
      await reviews.selectPerson(person);
      for (const [i, rating] of ratingPattern(1).entries()) await reviews.selectRating(i + 1, rating);
      await reviews.setAnswers(stamped(tag, STAGE.created));
      await expect(reviews.cancelButton).toBeHidden(); // a new survey has nothing to cancel

      await reviews.visitTab('Office Head Reviews');
      await reviews.returnToTab();

      await expectBlankForm(reviews);
      await expect(reviews.rowFor(person.name)).toHaveCount(0);
    });

    test('HTML and quotes in the answers are saved and shown as plain text, and nothing runs', async ({ reviews, tag }) => {
      const [person] = await reviews.randomOfficers(1);
      const comments = `${tag} <b>bold</b> & "double" 'single' <script>alert(1)</script> <img src=x onerror=alert(2)>`;
      const dialogs: string[] = [];
      reviews.page.on('dialog', (dialog) => {
        dialogs.push(dialog.message());
        void dialog.dismiss();
      });

      reviews.ratings = ratingPattern(4);
      await reviews.fillAndSubmit(person, comments);
      await expectSubmittedToast(reviews);

      const row = reviews.rowFor(person.name);
      await expect(row).toHaveCount(1);
      await expectViewModal(reviews, row, person, ratingPattern(4), comments); // the stored text, not just what was typed
      await reviews.openEdit(row);
      await expect(reviews.editorAt(0)).toHaveText(comments); // comes back into the editor as the same text

      expect(dialogs, 'a script in an answer ran').toEqual([]);
    });

    test('typing a very long first answer: the counter, the editor and the saved text agree (finds the editor limit, if any)', async ({ reviews, tag }) => {
      const [person] = await reviews.randomOfficers(1);
      const tooLong = textWithChars(tag, 'teamwork builds trust and results ', 2100);
      reviews.created.add(person.name);

      await reviews.selectReviewPeriod();
      await reviews.selectPerson(person);
      for (const [i, rating] of ratingPattern(0).entries()) await reviews.selectRating(i + 1, rating);
      await reviews.setAnswer(0, tooLong);

      const kept = normalize(await reviews.editorAt(0).innerText());
      const counter = normalize(await reviews.statusBars.nth(0).innerText());
      console.log(`[limit] typed ${tooLong.replace(/\s/g, '').length} characters; the editor kept ${kept.replace(/\s/g, '').length}; counter "${counter}"`);
      expect(kept.length).toBeGreaterThan(0);

      await reviews.submit();
      await expectSubmittedToast(reviews);
      await reviews.openView(reviews.rowFor(person.name));
      expect(normalize(await reviews.viewModal.innerText())).toContain(kept);
      await reviews.closeView();
    });
  });
}
