export type ExitTicketEdition = "classic" | "2027";

export function parseExitTicketEdition(value: string | null): ExitTicketEdition | null {
  if (value === null || value === "classic") return "classic";
  return value === "2027" ? value : null;
}

export const course2027 = "https://soorathep.github.io/course-2182209/teaching/2182209/2027-draft/";

export function course2027Feedback(lessonNumber: number) {
  return `${course2027}exit.html?s=${lessonNumber}#feedback`;
}

const questions = [
  "A silicon atom gains one electron. What changes about its charge, and why is it still silicon?",
  "Graphite and silicon dioxide both have covalent bonds. Why can graphite carry current along its layers while silicon dioxide insulates a wire?",
  "When silicon reacts with excess oxygen to form SiO₂, why does the oxide weigh more than the silicon consumed even though their mole amounts are equal?",
  "You double the volume of a copper sulfate solution by adding water. What happens to the Cu²⁺ concentration, and why?",
  "A rinse changes from pH 5 to pH 3. In the dilute model, how does the H⁺ concentration change, and why?",
  "Why does adding phosphorus to silicon increase the number of mobile electrons while the crystal stays electrically neutral?",
  "Each Al atom releases three electrons and each Cu²⁺ ion gains two. How many Cu atoms can two Al atoms produce, and why?",
  "Why must a lithium-ion battery separator let ions pass while blocking electrons during discharge?",
  "For Zn + Cu²⁺ → Zn²⁺ + Cu, what happens to the cell voltage if [Cu²⁺] falls while [Zn²⁺] and temperature stay fixed? Use Q to explain.",
  "If the copper plating area doubles at the same total current, time and current efficiency, what happens to the average copper thickness, and why?",
  "At fixed capacitance, what happens to the energy stored in an ideal supercapacitor if its voltage doubles within the safe range? Explain why.",
  "Stirring raises the limiting current for copper deposition. What changes near the electrode to make this possible?",
  "A copper wire lies in the Cu²⁺ region of a Pourbaix diagram. What can you predict about its stability, and what else would you need to predict its lifetime?",
  "A sensor needs 5 W for 4 s. A battery can deliver 2 W and 100 J, and a supercapacitor can deliver 6 W and 25 J. Which can run the sensor, and why? Assume compatible voltages and ideal delivery."
];

export function course2027ExitQuestion(lessonNumber: number) {
  return questions[lessonNumber - 1];
}
