export type ExitTicketEdition = "classic" | "2027";

export function parseExitTicketEdition(value: string | null): ExitTicketEdition | null {
  if (value === null || value === "classic") return "classic";
  return value === "2027" ? value : null;
}

export const course2027 = "https://soorathep.github.io/course-2182209/teaching/2182209/2027-draft/";

export function course2027Feedback(lessonNumber: number) {
  return `${course2027}exit.html?s=${lessonNumber}#feedback`;
}

export function course2027ExitQuestion(lessonNumber: number) {
  return `Paste the answers that the Lab ${lessonNumber} page copied for you (button "Copy my answers"). If you did not reach the lab, write in two or three sentences the main idea of Class ${lessonNumber} and one thing you can now calculate.`;
}
