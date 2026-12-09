// spec: apps/teamwork-survey/specs/officer-teamwork-survey.md   (app knowledge: specs/app-notes.md)
// app: Teamwork Survey / Reviews — tab "Officer Teamwork Survey", OFFICER view (impersonating Marcus, David)
// The tests live in suites/officerSurveySuite.ts and are shared with the principal view.

import { OFFICER_VIEW } from '../data/officerSurvey.data';
import { defineOfficerSurveyTests } from '../suites/officerSurveySuite';

defineOfficerSurveyTests(OFFICER_VIEW);
