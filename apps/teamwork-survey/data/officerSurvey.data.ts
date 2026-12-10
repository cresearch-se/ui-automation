// Test data + expected texts for the Teamwork Survey "Reviews" app (tab: Officer Teamwork Survey).
// Source of truth: apps/teamwork-survey/specs/app-notes.md and officer-teamwork-survey.md. Texts are exactly what the
// page shows (live dumps 2026-12-09, user screenshots); change a text here, not in the tests.
//
// The tab has TWO views with the same functionality but different wording (and review period), depending on who looks:
//   officer view   — Marcus, David (an officer): period Jan 01 – Dec 31 of this year
//   principal view — Bai, Sally (a principal):    period Jan 01 – Dec 31 of this year too (the first run on staging showed this; an earlier
//                                                  screenshot of the same view showed July 01 – June 30, so the period may be admin-configured)
// The tests log in as the user's own account and IMPERSONATE one of them (see OfficerSurveyPage.goto).

import { currentReviewPeriod } from './officeHeadReviews.data';

export interface SurveyView {
  key: 'officer' | 'principal';
  /** Used in test titles. */
  title: string;
  /** Name typed on the Impersonate page, as the suggestion list shows it. */
  impersonate: string;
  /** The one review period this view offers. */
  period: () => string;
  /** The five rating questions, without the trailing " :". */
  questions: string[];
  /** The two answer questions above the editors. */
  answerQuestions: string[];
  /** Headers of "My Submissions", in order. */
  tableHeaders: string[];
}

const SHARED_QUESTIONS = {
  q1: 'I trust that this person has the best interests of the firm in mind',
  q2: 'I would be excited to work with this person again',
  q4: 'This person communicates with teammates effectively and fosters a collaborative environment',
};

export const OFFICER_VIEW: SurveyView = {
  key: 'officer',
  title: 'officer view (Marcus, David)',
  impersonate: 'Marcus, David',
  period: () => currentReviewPeriod(),
  questions: [
    SHARED_QUESTIONS.q1,
    SHARED_QUESTIONS.q2,
    'I am comfortable handing off cases to this person, assuming a fit with their expertise',
    SHARED_QUESTIONS.q4,
    'This person makes time to help others develop',
  ],
  answerQuestions: [
    'What behaviors does this individual routinely demonstrate that contribute positively to their effectiveness as a Cornerstone Officer?',
    'What behaviors or activities might this person engage in to enhance their effectiveness as a Cornerstone Officer?',
  ],
  tableHeaders: [
    'Officer Name',
    'Review Period',
    'Best Interests of the Firm',
    'Excited to collaborate again',
    'Comfortable handing off cases',
    'Communicates and collaborates effectively',
    'Helps others develop',
    'Anonymous Feedback',
    'Date Submitted',
    'Action',
  ],
};

export const PRINCIPAL_VIEW: SurveyView = {
  key: 'principal',
  title: 'principal view (Bai, Sally)',
  impersonate: 'Bai, Sally',
  period: () => currentReviewPeriod(),
  questions: [
    SHARED_QUESTIONS.q1,
    SHARED_QUESTIONS.q2,
    'This person creates meaningful development opportunities',
    SHARED_QUESTIONS.q4,
    'This person is an effective mentor and makes time to help others develop',
  ],
  answerQuestions: [
    'What behaviors does this individual demonstrate that contribute to team success?',
    'What behaviors or activities might this individual improve to be more effective?',
  ],
  tableHeaders: [
    'Officer Name',
    'Review Period',
    'Best Interests of the Firm',
    'Excited to collaborate again',
    'Meaningful development opportunities',
    'Communicates and collaborates effectively',
    'Effective Mentor',
    'Anonymous Feedback',
    'Date Submitted',
    'Action',
  ],
};

export const OTHER_COMMENTS = 'Other comments regarding contributions and effectiveness';

/** The fields on the form, top to bottom (the page prints "Label :"; the trailing colon is dropped by formLabels()). */
export const formLabelsFor = (view: SurveyView) => [
  'Review Period',
  'Officer Name',
  ...view.questions,
  ...view.answerQuestions,
  OTHER_COMMENTS,
  'Anonymous Feedback',
];

/** The blue notice, whitespace-normalised. The year is the one the page names ("... entries for 2026"). */
export const bannerText = (year = new Date().getFullYear()) =>
  `To assist you in completing the Teamwork Survey, below (on the right side) are the Officers with whom you have joint Teamwork Database entries for ${year}. ` +
  'For each Officer with whom you feel you had sufficient interaction to provide feedback, please do so by clicking the provide feedback option. ' +
  'If there are Officers with whom you served on a committee or collaborated with on a major firm-building activity, and would like to provide feedback, ' +
  "you may select the individual's name from the drop down menu. To assist you in your assessment of teamwork, please reference this (non-exhaustive) list of behaviors that reflect teamwork.";
export const BANNER_LINK_TEXT = 'list of behaviors that reflect teamwork.';
export const BANNER_LINK_HREF_PART = 'Teamwork%20Survey%20Guidance';

/** What every rating dropdown shows before a choice. */
export const RATING_PLACEHOLDER = '-----Select-----';
/** The six values a rating can have, in the order the dropdown lists them (after the placeholder). */
export const RATING_VALUES = [
  '1 - Strongly Disagree',
  '2 - Somewhat Disagree',
  '3 - Somewhat Agree',
  '4 - Agree',
  '5 - Strongly Agree',
  'N/A',
];
export const RATING_OPTIONS = [RATING_PLACEHOLDER, ...RATING_VALUES];

/** Five ratings (one per question) where each question gets a different value; `shift` rotates the pattern. */
export const ratingPattern = (shift: number): string[] =>
  [0, 1, 2, 3, 4].map((question) => RATING_VALUES[(shift + question) % RATING_VALUES.length]);

export const SORTABLE_COLUMN_COUNT = 9; // every column but Action
export const FILTERABLE_COLUMN_COUNT = 8; // every column but Date Submitted and Action

export const LIST_HEADERS = ['Officer Name', 'Matters', 'Action'];

/** Dropdown option / table name: `Last, First`. */
export const OFFICER_NAME_FORMAT = /^[^,]+, .+$/;

export const MESSAGES = {
  officerRequired: 'Officer Name is required.',
  ratingRequired: 'Required.', // shown once per unanswered rating question
  // The app still says "office head" on this tab; the screen is the source of truth.
  duplicate: 'A review already exists for the selected office head and period. Do you want to edit this review?',
  deleteTitle: (name: string) => `Delete Survey for the officer: ${name}`,
  deleteText: 'Do you want to proceed to delete the survey ?',
  // ASSUMPTION until the first run prints the real wording (`[save]   toast: "..."` in the run log).
  submitted: /successfully submitted/i,
  deleted: /successfully deleted/i,
  defaultPageSize: '30 / page',
} as const;
