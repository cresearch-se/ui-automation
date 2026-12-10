# Officer Teamwork Survey — Test Plan

App knowledge: `app-notes.md` → "Officer Teamwork Survey". Tests: `suites/officerSurveySuite.ts`, run for two views by
`tests/officer-survey.officer-view.spec.ts` (impersonating Marcus, David) and `tests/officer-survey.principal-view.spec.ts`
(impersonating Bai, Sally). Jira: QA-298 ("Questions look different for Principal vs officer").

## Status (2026-12-09)
Written from live dumps and the user's screenshots; not yet run. Open: toast wording on this tab (matched by pattern), principal
view details (period text, table headers) confirmed by the first run, comparison of the two lists with the database (queries pending).

## Conventions
- Logged in as the user's own account, then IMPERSONATE the view's person by clicking (impersonation lives only in the page; a full
  page load drops it, so `OfficerSurveyPage.goto()` re-impersonates and the tab is reached by clicking its link by name).
- Officers are NOT fixed: tests pick them at random (never someone who already has a survey, never the impersonated person) and
  print the choice (`[pick] ...`); "+" tests pick from the right-hand list, the rest from the Officer Name dropdown.
- The table does not show the answers, so cleanup deletes by OFFICER (`created`), not by comment tag. Marcus's manual survey for
  Barnes, Ronnie is never picked or touched.

## Jira QA-298 steps → tests
| Step | Test group |
|------|-----------|
| Review period is always Jan 01 – Dec 31 of the current year (both views, as the screen shows today) | 1 basics: defaults, Review Period options |
| Dropdown options (period, officer, the five ratings) | 1 basics: Review Period, Officer Name, rating questions 1-5 |
| Submit, validate the record and the "submitted" pop-up | 3 submit: required-only, ratings patterns, all answers, view pop-up |
| Mandatory-field validation | 1 basics: empty Submit, each missing field, errors clear |
| Alert for an already-submitted officer | 3 edit via the prompt: shown / absent / No / Yes |
| Sorting of all columns of My Submissions | 4 sort: nine columns |
| Submit by selecting an officer from the right-hand list, Anonymous = Yes | 3 submit through the "+" (Yes and No) |
| Questions and table titles in both views | all of 1 basics runs in both views (labels, headers) |

## 1. Page basics (read-only)
Tab by name + impersonated header · exact banner and link · defaults (period preselected, nothing else chosen, 3 empty editors,
Anonymous ticked, no Cancel) · exactly the 11 labels (period, officer, 5 rating questions, 2 answer questions, other comments, Anonymous Feedback) in order · Review Period offers only
the view's period · each of the 5 rating dropdowns offers `-----Select-----, 1…5, N/A` in order · Officer Name list shape and
"everyone on the right-hand list is in the dropdown" · typing narrows · three separate counters · My Submissions headers (10),
sort arrows on 9, funnels on 8 · right-hand list headers and icons · validation: empty Submit (`Officer Name is required.` + 5 ×
`Required.`), officer missing alone, each rating missing alone, errors clear on change.

## 2. Officers list on the right (read-only)
Each officer once with a "+" or a pencil · "+" selects that officer · sort by Officer Name · Officer Name filter (search, tick, OK,
Reset) · Matters text search (Search / Reset).

## 3. Submit, edit, delete
Required-only submit (toast, ratings in the right columns, Anonymous Yes, blank form) · six rating patterns covering every value incl.
N/A in every question, checked in the table and in the eye pop-up · all three answers (pop-up + edit view) · Anonymous unticked → No ·
submit through the "+" with Anonymous Yes and No (row values, pop-up, "+" turns into a pencil) · toast × and auto-dismiss · edit by
the table pencil (locked period/officer, change ratings/answers/Anonymous, same survey updated, row count unchanged) · change one
rating only · Cancel (pencil and prompt routes) · edit by the list pencil ("Edit Review" tooltip): changes + Submit update the same survey,
changes + Cancel are not applied (table and pop-up unchanged) · duplicate prompt shown / absent / No / Yes · delete
Cancel keeps; OK removes, toast, "+" returns, officer reviewable again · past-period rows have no Edit/Delete · page size 30.

## 4. Sorting and filters of My Submissions
Three surveys with ratings 1 / 3 / 5 and Anonymous Yes / No / Yes. Sort asc/desc on all nine sortable columns. Filters on the eight
filterable columns: search, tick, OK narrows, Reset restores. Reset disabled until ticked; two-value Officer Name filter.

## 5. Full cycle for 5 random officers
Per officer (alternating "+" and form): submit → eye pop-up → edit by pencil (all ratings, answers, Anonymous off) → edit by the
prompt (all ratings, Anonymous on) → delete.

## 6. Extra checks
Survives a reload and a visit to another tab · unsaved form not kept · HTML/quotes/`<script>` in answers shown as plain text with no
dialog · very long first answer (finds the editor's character limit, if any).

## Open questions
- Toast wording for add / update / delete on this tab.
- Principal view period: the first run showed `January 01 – December 31` (wording and headers matched), but an earlier screenshot of Bai, Sally showed `July 01, 2026 - June 30, 2027`. Which one is intended (admin-configured)?
- Database comparison of the right-hand list and the Officer Name dropdown (user is getting the queries).
- Corporate Officers & Other Executives Reviews (extra tab for some people): not covered.
