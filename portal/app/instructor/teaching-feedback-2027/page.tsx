import { asc, count, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { teachingFeedback2027 } from "@/db/schema";
import { chatGPTSignInPath, chatGPTSignOutPath } from "@/app/chatgpt-auth";
import { instructorAccess } from "@/lib/instructor-access";
import { feedbackQuery } from "@/lib/teaching-feedback-policy";
import { feedbackQuestions } from "@/lib/teaching-feedback-2027";
import "../instructor.css";
import "../teaching-feedback/feedback.css";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const metadata = { title: "Semester 2/2026 anonymous teaching feedback", robots: { index: false, follow: false } };
const path = "/instructor/teaching-feedback-2027";
const pageSize = 25;

async function readFeedback(lessonNumber: number, requestedPage: number) {
  const db = getDb();
  const [counts, summary] = await Promise.all([
    db.select({ lesson: teachingFeedback2027.lessonNumber, total: count() }).from(teachingFeedback2027)
      .groupBy(teachingFeedback2027.lessonNumber),
    db.select({ total: count() }).from(teachingFeedback2027)
      .where(eq(teachingFeedback2027.lessonNumber, lessonNumber)).get(),
  ]);
  const totalPages = Math.max(1, Math.ceil((summary?.total ?? 0) / pageSize));
  const page = Math.min(totalPages, requestedPage);
  const rows = await db.select({ feedback: teachingFeedback2027.feedback }).from(teachingFeedback2027)
    .where(eq(teachingFeedback2027.lessonNumber, lessonNumber))
    .orderBy(asc(teachingFeedback2027.feedback)).limit(pageSize).offset((page - 1) * pageSize);
  return { counts: new Map(counts.map(item => [item.lesson, item.total])), rows, page, totalPages };
}

export default async function Feedback2027Page({ searchParams }: { searchParams: Promise<{ lesson?: string | string[]; page?: string | string[] }> }) {
  const access = await instructorAccess();
  if (!access.allowed) {
    return <div className="teacher-shell"><main id="main-content" className="teacher-login">
      <h1>Semester 2/2026 anonymous teaching feedback</h1>
      <p>Sign in with the approved instructor account to review feedback.</p>
      {access.user
        ? <a className="teacher-button" href={chatGPTSignOutPath(path)} target="_top">Sign out to switch accounts</a>
        : <a className="teacher-button" href={chatGPTSignInPath(path)} target="_top">Sign in with ChatGPT</a>}
    </main></div>;
  }
  const { lesson, page } = await searchParams;
  const selection = Array.isArray(lesson) || Array.isArray(page) ? null : feedbackQuery(lesson, page);
  let feedback;
  if (selection) {
    try { feedback = await readFeedback(selection.lessonNumber, selection.pageNumber); }
    catch { /* Display a retry link without exposing storage details. */ }
  }
  return <div className="teacher-shell"><main id="main-content" className="teacher-main feedback-review">
    <a className="teacher-back" href="/instructor">Instructor resources</a>
    <h1>Semester 2/2026 anonymous teaching feedback</h1>
    {!selection ? <p>Choose a valid class and page. <a href={path}>Open Class 1</a></p>
      : !feedback ? <p>Feedback is temporarily unavailable. <a href={`?lesson=${selection.lessonNumber}`}>Try again</a></p>
      : <>
        <nav aria-label="Select class">
          {Array.from({ length: 14 }, (_, index) => index + 1).map(number => <a className="teacher-back" key={number}
            href={`?lesson=${number}#feedback-responses`} aria-current={selection.lessonNumber === number ? "page" : undefined}>
            Class {number} ({feedback.counts.get(number) ?? 0})
          </a>)}
        </nav>
        <section id="feedback-responses">
          <h2>Class {selection.lessonNumber} feedback</h2>
          {feedback.rows.length ? <ul>{feedback.rows.map(({ feedback: row }, index) => <li key={index}>
            {Object.entries(feedbackQuestions).filter(([key]) => row[key]).map(([key, field]) =>
              <p key={key}><strong>{field.label}</strong><br />{row[key]}</p>)}
          </li>)}</ul> : <p>No feedback for this class yet.</p>}
          {feedback.totalPages > 1 && <nav aria-label="Feedback pages">
            {feedback.page > 1 && <a href={`?lesson=${selection.lessonNumber}&page=${feedback.page - 1}#feedback-responses`}>Previous</a>}
            <span>Page {feedback.page} of {feedback.totalPages}</span>
            {feedback.page < feedback.totalPages && <a href={`?lesson=${selection.lessonNumber}&page=${feedback.page + 1}#feedback-responses`}>Next</a>}
          </nav>}
        </section>
      </>}
  </main></div>;
}
