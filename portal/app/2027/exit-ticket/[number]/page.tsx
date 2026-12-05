import ExitTicketForm from "@/app/components/exit-ticket-form";
import { course2027, course2027ExitQuestion } from "@/lib/exit-ticket-edition";
import { parseLessonNumber } from "@/lib/exit-ticket-policy.mjs";
import { notFound } from "next/navigation";

export const metadata = {
  title: "2027 Exit Ticket | Chemistry for Semiconductor Engineering",
  robots: { index: false, follow: false },
};

export default async function Course2027ExitTicket({ params }: { params: Promise<{ number: string }> }) {
  const lessonNumber = parseLessonNumber((await params).number);
  if (lessonNumber === null) notFound();
  return <main id="main-content" className="shell lesson-page">
    <nav className="breadcrumbs" aria-label="Course navigation"><a href={course2027}>All 2027 classes</a></nav>
    <h1>Class {lessonNumber} exit ticket</h1>
    <p>2182209 Chemistry for Semiconductor Engineering · 2027</p>
    <ExitTicketForm lessonNumber={lessonNumber} question={course2027ExitQuestion(lessonNumber)} edition="2027" />
  </main>;
}
