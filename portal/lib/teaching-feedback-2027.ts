const scale = ["1", "2", "3", "4", "5"];
const pace = ["Too slow", "About right", "Too fast"];

export const feedbackQuestions = {
  mode: { label: "Learning mode", choices: ["In class", "On my own"] },
  pace: { label: "Pace", choices: pace },
  confidence: { label: "Confidence", choices: scale },
  lab: { label: "Lab on your device", choices: ["Yes", "Partly", "No, I need help", "Not used"] },
  unclear: { label: "What is still unclear?" },
  change: { label: "What would you change today?" },
  course_overall: { label: "Value of the classes", choices: scale },
  course_skill: { label: "Growth in skills", choices: scale },
  course_slides: { label: "Slides, narration and captions", choices: scale },
  course_slides_comment: { label: "Suggestions for the slides" },
  course_labs: { label: "Quality of labs", choices: scale },
  course_labs_work: { label: "Did the labs work?", choices: ["Always", "Mostly", "Often not"] },
  course_labs_comment: { label: "Suggestions for the labs" },
  course_pace: { label: "Course pace", choices: pace },
  course_workload: { label: "Course workload", choices: ["Too light", "About right", "Too heavy"] },
  course_best: { label: "What helped you learn most?" },
  course_weak: { label: "What was weakest?" },
  course_improve: { label: "One change for next year" },
} satisfies Record<string, { label: string; choices?: string[] }>;

export function validateFeedback2027(input: unknown, lessonNumber: number) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const result: Record<string, string> = {};
  for (const [key, raw] of Object.entries(input)) {
    if (!Object.hasOwn(feedbackQuestions, key) || typeof raw !== "string") return null;
    if (key.startsWith("course_") && lessonNumber !== 14) return null;
    const question: { label: string; choices?: string[] } = feedbackQuestions[key as keyof typeof feedbackQuestions];
    const value = raw.trim();
    if (!value) continue;
    if (value.length > 3000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) return null;
    if (question.choices && !question.choices.includes(value)) return null;
    result[key] = value;
  }
  return Object.keys(result).some(key => key !== "mode") ? result : null;
}
