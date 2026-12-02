/* =============================================================================
 * questionnaire.js: the 10 questions, departments, scoring and classification
 * -----------------------------------------------------------------------------
 * Every participant answers the SAME 10 questions. Department is collected as a
 * grouping variable (participant information), not as one of the 10 questions.
 *
 *   Q1–Q3  : stress items           -> combined into the Stress Index (0–100)
 *   Q4–Q10 : contributing factors   -> predictors in the statistical analysis
 *
 * If you change departments or answer ranges here, make the same change in
 * google-apps-script/Code.gs (it re-checks every submission).
 * ========================================================================== */
(function (root) {
  const DEPARTMENTS = [
    "Engineering",
    "Business",
    "Natural & Health Sciences",
    "Social Sciences",
    "Arts & Humanities",
    "Other",
  ];

  const FREQ = ["Never", "Rarely", "Sometimes", "Often", "Very often"];
  const QUALITY = ["Very poor", "Poor", "Fair", "Good", "Very good"];
  const LOAD = ["Very light", "Light", "Moderate", "Heavy", "Very heavy"];

  // type "likert": options are coded 1..5 in order. type "number": slider.
  const QUESTIONS = [
    { id: "q1", short: "Felt stressed / anxious", role: "stress", type: "likert", options: FREQ,
      text: "In the past two weeks, how often have you felt stressed, nervous, or anxious?" },
    { id: "q2", short: "Felt overwhelmed", role: "stress", type: "likert", options: FREQ,
      text: "In the past two weeks, how often have you felt overwhelmed by everything you had to do?" },
    { id: "q3", short: "Felt unable to control things", role: "stress", type: "likert", options: FREQ,
      text: "In the past two weeks, how often have you felt unable to control the important things in your life (school, work, personal)?" },
    { id: "q4", short: "Sleep hours", key: "sleep_hours", role: "factor", type: "number",
      min: 3, max: 12, step: 0.5, value: 7, unit: "hours per night",
      text: "On a typical school night, how many hours of sleep do you get?" },
    { id: "q5", short: "Sleep quality", key: "sleep_quality", role: "factor", type: "likert", options: QUALITY,
      text: "How would you rate the overall quality of your sleep and rest?" },
    { id: "q6", short: "Work hours", key: "work_hours", role: "factor", type: "number",
      min: 0, max: 40, step: 1, value: 0, unit: "hours per week",
      text: "How many hours per week do you work at a job or internship (paid or unpaid)?" },
    { id: "q7", short: "Exercise days", key: "exercise_days", role: "factor", type: "number",
      min: 0, max: 7, step: 1, value: 3, unit: "days per week",
      text: "In a typical week, on how many days do you exercise or do physical activity for at least 30 minutes?" },
    { id: "q8", short: "Academic workload", key: "workload", role: "factor", type: "likert", options: LOAD,
      text: "How heavy is your current academic workload (classes, homework, projects, exams)?" },
    { id: "q9", short: "Financial worry", key: "financial_worry", role: "factor", type: "likert", options: FREQ,
      text: "How often do you worry about money (tuition, rent, bills, loans)?" },
    { id: "q10", short: "Social support", key: "social_support", role: "factor", type: "likert", options: FREQ,
      text: "How often do you feel you have someone (friends, family, mentors) you can turn to for support?" },
  ];

  const STRESS_ITEMS = ["q1", "q2", "q3"];
  const FACTORS = QUESTIONS.filter((q) => q.role === "factor"); // q4..q10

  /* ---------------------------------------------------------------------------
   * Scoring and classification criterion
   *   Stress Index (SI) = ((Q1 + Q2 + Q3) - 3) / 12 * 100        range 0–100
   *     0   = "Never" on all three stress items
   *     50  = "Sometimes" on average (the scale midpoint)
   *     100 = "Very often" on all three
   *   Under Stress : SI > 50   (Q1+Q2+Q3 >= 10; average answer above "Sometimes")
   *   Stress-Free  : SI <= 50  (Q1+Q2+Q3 <= 9)
   * ------------------------------------------------------------------------- */
  const SI_THRESHOLD = 50;
  const stressIndex = (q1, q2, q3) => ((q1 + q2 + q3 - 3) / 12) * 100;
  const classify = (si) => (si > SI_THRESHOLD ? "Under Stress" : "Stress-Free");

  // Personal feedback shown after submission (not part of the classification rule)
  function riskFlags(r) {
    const f = [];
    if (r.q4 < 7) f.push(`You sleep about ${r.q4} hours a night, less than the 7+ hours generally recommended for adults.`);
    if (r.q5 <= 2) f.push("You rated your sleep quality as poor.");
    if (r.q6 > 20) f.push(`You work ${r.q6} hours a week alongside school.`);
    if (r.q7 < 3) f.push(`You exercise ${r.q7} day(s) a week; 3 or more active days helps manage stress.`);
    if (r.q8 >= 4) f.push("You describe your academic workload as heavy.");
    if (r.q9 >= 4) f.push("You often worry about money.");
    if (r.q10 <= 2) f.push("You rarely feel you have someone to turn to for support.");
    return f;
  }

  const Q = { DEPARTMENTS, QUESTIONS, STRESS_ITEMS, FACTORS, SI_THRESHOLD, stressIndex, classify, riskFlags };
  if (typeof module !== "undefined" && module.exports) module.exports = Q;
  else root.Q = Q;
})(typeof window !== "undefined" ? window : globalThis);
