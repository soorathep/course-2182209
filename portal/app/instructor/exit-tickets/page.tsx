import { instructorAccess } from "@/lib/instructor-access";
import { chatGPTSignInPath, chatGPTSignOutPath } from "@/app/chatgpt-auth";
import ExitTicketResponses from "./responses";
import "../instructor.css";
import "./responses.css";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const metadata = {
  title: "Exit-ticket responses | Chemistry for Semiconductor Engineering",
  robots: { index: false, follow: false },
};

export default async function ExitTicketResponsesPage({ searchParams }: { searchParams: Promise<{ edition?: string | string[] }> }) {
  const { edition: requestedEdition } = await searchParams;
  const edition = requestedEdition === "2027" ? "2027" : "classic";
  const access = await instructorAccess();
  const returnTo = edition === "2027" ? "/instructor/exit-tickets?edition=2027" : "/instructor/exit-tickets";
  if (!access.allowed) {
    return <div className="teacher-shell"><main id="main-content" className="teacher-login">
      <p className="teacher-eyebrow">INSTRUCTOR RESOURCES</p>
      <h1>Exit-ticket responses</h1>
      <p>Student responses are available only to the approved course instructor.</p>
      {access.user ? <>
        <div className="teacher-notice"><strong>This account does not have instructor access</strong><p>You are signed in as {access.user.email}. Sign out and choose the account approved for this course.</p></div>
        <a className="teacher-button" href={chatGPTSignOutPath(returnTo)} target="_top">Sign out to switch accounts</a>
      </> : <>
        <p className="teacher-muted">Sign in with the ChatGPT account approved for instructor access.</p>
        <a className="teacher-button" href={chatGPTSignInPath(returnTo)} target="_top">Sign in with ChatGPT <span aria-hidden="true">↗</span></a>
      </>}
      <a className="teacher-back" href="/">Open student lessons</a>
    </main></div>;
  }
  return <div className="teacher-shell"><main id="main-content" className="teacher-main exit-review">
    <a className="exit-review-back" href="/instructor">← Instructor guide and answers</a>
    <div className="teacher-top">
      <div><p className="teacher-eyebrow">INSTRUCTOR RESOURCES · CLASSES 01–14</p><h1>Exit-ticket responses</h1><p>Instructor account: {access.user?.email}</p></div>
      <a href={chatGPTSignOutPath("/")} target="_top" className="teacher-signout">Sign out</a>
    </div>
    <p className="exit-review-intro">{edition === "2027"
      ? "Each row shows one ticket and its latest edits. A new submission after reopening the page creates another row. Use the student ID to check for repeats."
      : "Each row is the latest response from one browser for a class. The same student may appear more than once when using different browsers."}</p>
    <nav className="exit-review-controls" aria-label="Course edition">
      <a href="/instructor/exit-tickets?edition=2027" aria-current={edition === "2027" ? "page" : undefined}>Semester 2/2026</a>{" · "}
      <a href="/instructor/exit-tickets" aria-current={edition === "classic" ? "page" : undefined}>Earlier course portal</a>
    </nav>
    <h2>{edition === "2027" ? "Semester 2/2026" : "Earlier course portal"}</h2>
    <ExitTicketResponses key={edition} edition={edition} />
  </main></div>;
}
