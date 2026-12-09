import { type Locator, type Page, expect } from '@playwright/test';
import { ReviewTabPage, type Person } from './ReviewTabPage';
import { type SurveyView } from '../data/officerSurvey.data';
import { STAGE } from '../data/officeHeadReviews.data';
import { normalize, stamped } from '../utils/text';

/** Columns of "My Submissions" (the table has a Rating per question, no answers). */
export const OFFICER_COLUMN = { name: 0, period: 1, q1: 2, q2: 3, q3: 4, q4: 5, q5: 6, anonymous: 7, date: 8, action: 9 } as const;
/** Columns of the officers list on the right. */
export const LIST_COLUMN = { name: 0, matters: 1, action: 2 } as const;

export const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Page Object for the "Officer Teamwork Survey" tab (`/reviews/officerteamworksurvey`).
 * Same shell as the review tabs (form + "My Submissions", see ReviewTabPage) plus: a banner, five rating questions with
 * "1 - Strongly Disagree … 5 - Strongly Agree / N/A", three answer editors, an Anonymous Feedback checkbox, and the list
 * of officers on the right (a green "+" starts a survey for that officer; a pencil replaces it once one exists).
 *
 * The page is shown AS another person (the survey has an officer view and a principal view): `goto()` impersonates
 * `view.impersonate` first. Impersonation lives only in the open page; a full page load drops it, so after `goto()`
 * everything is done by clicking and `goto()` is called again whenever the page must be reloaded.
 *
 * Fill rules: `ratings` (one per question) and `anonymous` are what the next fill/submit uses; `setComments(text)` fills
 * the first editor, the others get `${text} - improve` / `${text} - other` (`answersFor`).
 * The table does not show the answers, so cleanup works by OFFICER: `created` remembers who got a survey.
 */
export class OfficerSurveyPage extends ReviewTabPage {
  ratings: string[] = ['4 - Agree', '3 - Somewhat Agree', '5 - Strongly Agree', '2 - Somewhat Disagree', 'N/A'];
  anonymous = true;
  /** Officers this page submitted a survey for; teardown deletes their current-period rows. */
  readonly created = new Set<string>();

  constructor(
    page: Page,
    readonly view: SurveyView,
  ) {
    super(page, {
      route: 'officerteamworksurvey',
      tabName: 'Officer Teamwork Survey',
      personFieldId: 'OfficerEmpNo',
      landingRoute: 'officeheadreview',
      duplicateText: 'A review already exists for the selected office head and period',
      currentPeriod: () => view.period(),
      tableIndex: 1,
    });
  }

  // ------------------------------------------------------------------ navigation (impersonating)

  /**
   * Open the app as `view.impersonate`: Impersonate page (opened by address), pick the name, Impersonate, Back To
   * Application, then click the tab by NAME. Nothing may reload the page afterwards.
   */
  override async goto() {
    const started = Date.now();
    await this.page.goto('impersonate');
    await expect(this.page.getByText('Impersonation', { exact: true }).first()).toBeVisible({ timeout: 90_000 });
    await this.page.locator('.ant-select').first().click();
    await this.page.keyboard.type(this.view.impersonate, { delay: 40 });
    const suggestion = this.page
      .locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')
      .filter({ hasText: this.view.impersonate })
      .first();
    await expect(suggestion).toBeVisible({ timeout: 30_000 });
    await suggestion.click();
    await this.page.getByRole('button', { name: 'Impersonate', exact: true }).click();
    await this.page.getByRole('button', { name: 'Back To Application' }).click();
    await expect(this.tabLinks.first()).toBeVisible({ timeout: 90_000 });
    await expect(this.page.locator('.navbar-text')).toContainText(`Impersonated as: ${this.view.impersonate}`);
    await this.tabLinks.filter({ hasText: this.config.tabName }).click();
    await expect(this.page).toHaveURL(new RegExp(`/${this.config.route}$`));
    await this.waitUntilLoaded();
    const seconds = Math.round((Date.now() - started) / 1000);
    if (seconds >= 20) console.log(`[load] ${this.config.route} (as ${this.view.impersonate}) ready after ${seconds}s`);
  }

  /** Click another tab by name (no reload, so the impersonation stays) and wait for it to be active. */
  async visitTab(name: string) {
    await this.tabLinks.filter({ hasText: name }).click();
    await expect(this.tabLinks.filter({ hasText: name })).toHaveClass(/active/);
    await this.page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
  }

  /** Back to this tab after `visitTab`. */
  async returnToTab() {
    await this.tabLinks.filter({ hasText: this.config.tabName }).click();
    await this.waitUntilLoaded();
  }

  /** Close an open dropdown by clicking something harmless (NOT the page corner: it opens the hamburger menu). */
  async clickAway() {
    await this.page.locator('.ant-alert').first().click({ position: { x: 4, y: 4 } });
  }

  // ------------------------------------------------------------------ locators

  get banner(): Locator {
    return this.page.locator('.ant-alert');
  }

  get statusBars(): Locator {
    return this.form.locator('.jodit-status-bar');
  }

  /** Every validation message shown in the form, top to bottom. */
  get errors(): Locator {
    return this.form.locator('.ant-form-item-explain-error');
  }

  get anonymousBox(): Locator {
    return this.form.locator('.ant-checkbox-input');
  }

  /** The read-only pop-up opened by the eye icon. */
  get viewModal(): Locator {
    return this.page.locator('.ant-modal:visible');
  }

  /** Rating dropdown of question 1..5. */
  ratingSelect(question: number): Locator {
    return this.form
      .locator('.ant-form-item')
      .filter({ has: this.page.locator(`label[for="question${question}"]`) })
      .locator('.ant-select')
      .first();
  }

  /** Answer editor 0..2 (behaviors demonstrated / to improve / other comments). */
  editorAt(index: number): Locator {
    return this.form.locator('.jodit-wysiwyg').nth(index);
  }

  /** "Last, First" row of My Submissions. */
  rowFor(name: string): Locator {
    return this.rows.filter({ hasText: new RegExp(`^\\s*${escapeRegExp(name)}`) });
  }

  viewButton(row: Locator): Locator {
    return row.locator('button:has(svg[data-icon="eye"])');
  }

  // ------------------------------------------------------------------ the officers list on the right

  get officerList(): Locator {
    return this.page.locator('.ant-table').nth(0);
  }

  get listRows(): Locator {
    return this.officerList.locator('tbody tr.ant-table-row');
  }

  listRow(name: string): Locator {
    return this.listRows.filter({ hasText: new RegExp(`^\\s*${escapeRegExp(name)}`) });
  }

  /** The action button of an officer's list row: "+" (no survey yet) or the pencil (survey exists). */
  listButton(name: string): Locator {
    return this.listRow(name).locator('button').first();
  }

  /** Its icon: `data-icon` is "plus" or "pen-to-square". */
  listIcon(name: string): Locator {
    return this.listButton(name).locator('svg').first();
  }

  async listedOfficers(): Promise<string[]> {
    return (await this.listRows.locator('td:nth-child(1)').allInnerTexts()).map(normalize);
  }

  listHeader(name: string): Locator {
    return this.officerList.locator('thead th').filter({ hasText: new RegExp(`^\\s*${escapeRegExp(name)}\\s*$`) });
  }

  async listHeaderTexts(): Promise<string[]> {
    return (await this.officerList.locator('thead th').allInnerTexts()).map(normalize);
  }

  async openListFilter(columnName: string) {
    await this.listHeader(columnName).locator('.ant-table-filter-trigger').click();
    await expect(this.filterPopup).toBeVisible();
  }

  // ------------------------------------------------------------------ form

  async selectRating(question: number, value: string) {
    await this.chooseOption(this.ratingSelect(question), value);
  }

  async readRatingOptions(question: number): Promise<string[]> {
    return this.readOptions(this.ratingSelect(question));
  }

  async readOfficerOptions(): Promise<string[]> {
    return this.readOptions(this.personSelect);
  }

  /** Replace the text of one answer editor (Jodit contenteditable). */
  async setAnswer(index: number, text: string) {
    await this.editorAt(index).click();
    await this.page.keyboard.press('ControlOrMeta+A');
    await this.page.keyboard.press('Backspace');
    if (text) await this.page.keyboard.type(text);
    // Leave the editor so the form picks the text up before anything (Submit) validates it.
    await this.page.keyboard.press('Tab');
  }

  /** What `setComments(text)` pairs with in the three editors. */
  answersFor(comments: string): string[] {
    return [comments, `${comments} - improve`, `${comments} - other`];
  }

  override async setComments(text: string) {
    await this.setAnswer(0, text);
  }

  async setAnswers(comments: string) {
    for (const [i, text] of this.answersFor(comments).entries()) await this.setAnswer(i, text);
  }

  async setAnonymous(value: boolean) {
    if ((await this.anonymousBox.isChecked()) !== value) await this.form.locator('.ant-checkbox-wrapper').first().click();
    await expect(this.anonymousBox).toBeChecked({ checked: value });
  }

  /** The five ratings in `ratings`, the three answers, and the Anonymous box: everything below the officer. */
  async fillRatingsAndAnswers(comments: string) {
    for (const [i, rating] of this.ratings.entries()) await this.selectRating(i + 1, rating);
    await this.setAnswers(comments);
    await this.setAnonymous(this.anonymous);
  }

  protected override async fillForm(person: Person, comments: string, period: string) {
    await this.selectReviewPeriod(period);
    await this.selectPerson(person);
    await this.fillRatingsAndAnswers(comments);
  }

  override async fillAndSubmit(person: Person, comments: string, period = this.currentPeriod()) {
    this.created.add(person.name);
    await super.fillAndSubmit(person, comments, period);
  }

  /** Only what is mandatory: period, officer and the five ratings (answers stay empty, Anonymous stays as it is). */
  async fillAndSubmitRequiredOnly(person: Person) {
    this.created.add(person.name);
    await this.selectReviewPeriod();
    await this.selectPerson(person);
    for (const [i, rating] of this.ratings.entries()) await this.selectRating(i + 1, rating);
    await this.submit();
  }

  /** Start a survey the way the list invites: click the officer's "+", then fill the rest and submit. */
  async submitViaPlus(person: Person, comments: string) {
    this.created.add(person.name);
    await this.listButton(person.name).click();
    await expect(this.selectedValue(this.personSelect)).toHaveText(person.name);
    await this.fillRatingsAndAnswers(comments);
    await this.submit();
  }

  /**
   * SETUP helper: make sure `person` has exactly one current-period survey, created with the comment "<tag> created"
   * (the answers are not shown in the table, so the row is found by the officer's name). Returns that row.
   */
  override async createReview(person: Person, tag: string): Promise<Locator> {
    await this.removeExistingReviewsFor(person);
    await this.fillAndSubmit(person, stamped(tag, STAGE.created));
    const row = this.rowFor(person.name);
    await expect(row).toHaveCount(1);
    await this.dismissToasts();
    return row;
  }

  // ------------------------------------------------------------------ view pop-up (eye icon)

  async openView(row: Locator) {
    await this.viewButton(row).click();
    await expect(this.viewModal).toBeVisible();
  }

  /** Click the pop-up's "Close" button (the footer one: the × in the corner is also named Close, so take the last). */
  async closeView() {
    await this.viewModal.getByRole('button', { name: 'Close', exact: true }).last().click();
    await expect(this.viewModal).toBeHidden();
  }

  // ------------------------------------------------------------------ picking officers and cleanup

  private static pools = new Map<string, string[]>();

  /**
   * Officers without a survey in My Submissions right now, in random order. `from` is where they are taken from:
   * the Officer Name dropdown (everyone) or the list on the right (only those still showing "+"). The lists are not
   * fixed, so tests work on whoever is there today; the impersonated person is never picked. Needs the page loaded.
   */
  async randomOfficers(count: number, from: 'dropdown' | 'list' = 'dropdown'): Promise<Person[]> {
    let pool: string[];
    if (from === 'list') {
      const rows = await this.listRows.evaluateAll((trs) =>
        trs.map((tr) => ({
          name: (tr.querySelector('td')?.textContent ?? '').trim(),
          icon: tr.querySelector('button svg')?.getAttribute('data-icon') ?? '',
        })),
      );
      pool = rows.filter((r) => r.icon === 'plus').map((r) => normalize(r.name));
    } else {
      let cached = OfficerSurveyPage.pools.get(this.view.key);
      if (!cached) {
        cached = await this.readOfficerOptions();
        OfficerSurveyPage.pools.set(this.view.key, cached);
      }
      pool = cached;
    }
    const reviewed = new Set(await this.columnTexts(OFFICER_COLUMN.name));
    const free = pool.filter((name) => !reviewed.has(name) && name !== this.view.impersonate);
    for (let i = free.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [free[i], free[j]] = [free[j], free[i]];
    }
    const picked = free.slice(0, count).map((name) => ({ name }));
    console.log(`[pick] officers for this test (${from}): ${picked.map((p) => p.name).join(' | ')}`);
    return picked;
  }

  /**
   * Teardown: delete the current-period survey of every officer in `created`. Reloads (and impersonates again) first so a
   * half-finished UI can't block it; skips that when nothing of theirs is on screen and the test passed.
   */
  async deleteSurveysCreated({ reload = false } = {}) {
    const names = [...this.created];
    if (names.length === 0) return;
    if (!reload) {
      const mine = this.rows.filter({ hasText: new RegExp(`^\\s*(${names.map(escapeRegExp).join('|')})`) });
      if ((await mine.count()) === 0) return;
    }
    await this.goto();
    for (const name of names) await this.removeExistingReviewsFor({ name });
    this.created.clear();
  }

  // ------------------------------------------------------------------ toasts

  /** The success toast, matched by pattern until the exact wording of this tab is confirmed by a run. */
  toastMatching(pattern: RegExp): Locator {
    return this.toastAny.filter({ hasText: pattern }).first();
  }
}
