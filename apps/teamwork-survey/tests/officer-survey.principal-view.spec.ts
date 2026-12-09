// spec: apps/teamwork-survey/specs/officer-teamwork-survey.md   (app knowledge: specs/app-notes.md)
// app: Teamwork Survey / Reviews — tab "Officer Teamwork Survey", PRINCIPAL view (impersonating Bai, Sally)
// The tests live in suites/officerSurveySuite.ts and are shared with the officer view.

import { PRINCIPAL_VIEW } from '../data/officerSurvey.data';
import { defineOfficerSurveyTests } from '../suites/officerSurveySuite';

defineOfficerSurveyTests(PRINCIPAL_VIEW);
