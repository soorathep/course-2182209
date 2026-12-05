"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import lessons from "@/content/course-data.json";
import type { ExitTicketEdition } from "@/lib/exit-ticket-edition";

type Submission = {
  id: string;
  studentName: string;
  studentId: string;
  lessonNumber: number;
  question: string;
  answer: string;
  uncertainty: string;
  submittedAt: string;
  updatedAt: string;
  revision: number;
};
type ResponseData = {
  counts: { lessonNumber: number; count: number }[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  submissions: Submission[];
};
type Selection = { lesson: string; search: string; page: number };
type LoadedData = { data: ResponseData; selection: Selection };
const initialSelection: Selection = { lesson: "all", search: "", page: 1 };

function queryString(selection: Selection, includePage = true) {
  const query = new URLSearchParams({ lesson: selection.lesson });
  if (selection.search) query.set("search", selection.search);
  if (includePage) query.set("page", String(selection.page));
  return query.toString();
}

function readableTime(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(date);
}

function describeSelection(selection: Selection) {
  return `${selection.lesson === "all" ? "all classes" : `Class ${selection.lesson}`}${selection.search ? `, matching “${selection.search}”` : ""}`;
}

function isResponseData(value: unknown): value is ResponseData {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<ResponseData>;
  return Array.isArray(data.counts) && Array.isArray(data.submissions) && Number.isInteger(data.total) && Number.isInteger(data.page) && Number.isInteger(data.pageSize) && Number.isInteger(data.totalPages);
}

export default function ExitTicketResponses({ edition }: { edition: ExitTicketEdition }) {
  const editionQuery = `edition=${edition}&`;
  const returnTo = edition === "2027" ? "/instructor/exit-tickets?edition=2027" : "/instructor/exit-tickets";
  const [selection, setSelection] = useState<Selection>(initialSelection);
  const [draftLesson, setDraftLesson] = useState("all");
  const [draftSearch, setDraftSearch] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [loaded, setLoaded] = useState<LoadedData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [authError, setAuthError] = useState<401 | 403 | null>(null);
  const requestSequence = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const sequence = ++requestSequence.current;
    setLoading(true);
    setError("");
    setAuthError(null);
    async function loadResponses() {
      try {
        const response = await fetch(`/api/instructor/exit-tickets?${editionQuery}${queryString(selection)}`, { credentials: "same-origin", cache: "no-store", signal: controller.signal });
        if (sequence !== requestSequence.current || controller.signal.aborted) return;
        if (response.status === 401 || response.status === 403) {
          setAuthError(response.status);
          // Remove response content if this browser no longer has instructor access.
          setLoaded(null);
          throw new Error(response.status === 401 ? "Your sign-in has expired. Sign in again to view responses." : "This account does not have instructor access. Sign in with the approved account.");
        }
        if (!response.ok) throw new Error("Responses could not be loaded. Please try again.");
        const data: unknown = await response.json();
        if (!isResponseData(data)) throw new Error("The response could not be read. Please try again.");
        if (sequence !== requestSequence.current || controller.signal.aborted) return;
        setLoaded({ data, selection: { ...selection } });
      } catch (caught) {
        if (sequence !== requestSequence.current || controller.signal.aborted) return;
        setError(caught instanceof Error ? caught.message : "Responses could not be loaded. Please try again.");
      } finally {
        if (sequence === requestSequence.current && !controller.signal.aborted) setLoading(false);
      }
    }
    void loadResponses();
    return () => controller.abort();
  }, [selection, refresh, editionQuery]);

  const data = loaded?.data;
  const sameSelection = !!loaded && queryString(loaded.selection) === queryString(selection);
  const currentResults = sameSelection && !loading && !error;
  const counts = new Map(data?.counts.map(item => [item.lessonNumber, item.count]) ?? []);
  const totalAcrossClasses = data?.counts.reduce((sum, item) => sum + item.count, 0);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSelection({ lesson: draftLesson, search: draftSearch.trim(), page: 1 });
  }

  function chooseClass(lesson: string) {
    setDraftLesson(lesson);
    setDraftSearch(selection.search);
    setSelection({ ...selection, lesson, page: 1 });
  }

  function clearFilters() {
    setDraftLesson("all");
    setDraftSearch("");
    setSelection({ ...initialSelection });
  }

  return <div className="exit-responses">
    <section className="response-overview" aria-labelledby="response-overview-heading">
      <div className="response-section-heading"><div><h2 id="response-overview-heading">Responses by class</h2><p>Counts show submitted responses, not a verified count of unique students.</p></div><div className="response-total"><strong>{totalAcrossClasses ?? "…"}</strong><span>responses across 14 classes</span></div></div>
      <div className="response-count-grid" role="group" aria-label="Choose a class to review">
        {lessons.map(lesson => <button type="button" key={lesson.number} aria-pressed={selection.lesson === String(lesson.number)} onClick={() => chooseClass(String(lesson.number))} title={edition === "classic" ? lesson.title_en : `Class ${lesson.number}`}>
          <span>Class {String(lesson.number).padStart(2, "0")}</span><strong>{data ? counts.get(lesson.number) ?? 0 : "…"}</strong><span className="sr-only"> responses: {lesson.title_en}</span>
        </button>)}
      </div>
    </section>

    <section className="response-list-section" aria-labelledby="response-list-heading">
      <div className="response-section-heading"><div><h2 id="response-list-heading">Student responses</h2><p>Names and student IDs are entered by students and are not verified by university sign-in. Times use your device’s time zone.</p></div><button type="button" className="response-outline-button" onClick={() => setRefresh(value => value + 1)} disabled={loading}>Refresh</button></div>
      <form className="response-filters" onSubmit={applyFilters}>
        <label><span>Class</span><select value={draftLesson} onChange={event => setDraftLesson(event.target.value)}><option value="all">All 14 classes</option>{lessons.map(lesson => <option key={lesson.number} value={lesson.number}>Class {String(lesson.number).padStart(2, "0")}{edition === "classic" ? ` · ${lesson.title_en}` : ""}</option>)}</select></label>
        <label className="response-search"><span>Student name or ID</span><input type="search" value={draftSearch} onChange={event => setDraftSearch(event.target.value)} maxLength={100} placeholder="Search a name or student ID" /></label>
        <button className="teacher-button" type="submit">Apply filters</button>
        <button className="response-clear" type="button" onClick={clearFilters}>Clear filters</button>
      </form>

      <div className="response-result-bar">
        <p role="status" aria-live="polite">{loading ? "Loading responses…" : currentResults && data ? `${data.total} ${data.total === 1 ? "response" : "responses"} for ${describeSelection(selection)}` : "Responses are not up to date."}</p>
        {currentResults && data && data.total > 0 ? <a className="response-export" href={`/api/instructor/exit-tickets/export?${editionQuery}${queryString(selection, false)}`} download>Export filtered responses CSV ↓</a> : <span className="response-export response-export-disabled">Export filtered responses CSV ↓</span>}
      </div>
      {error && <div className="response-error" role="alert"><p>{error}</p>{authError ? <a href={`/${authError === 403 ? "signout" : "signin"}-with-chatgpt?return_to=${encodeURIComponent(returnTo)}`} target="_top">{authError === 403 ? "Sign out to switch accounts" : "Sign in with ChatGPT ↗"}</a> : <button type="button" onClick={() => setRefresh(value => value + 1)}>Try again</button>}</div>}
      {loaded && (!sameSelection || !!error) && <p className="response-stale-note">Showing the last successfully loaded results for {describeSelection(loaded.selection)}{loaded.data.totalPages > 1 ? `, page ${loaded.data.page}` : ""}. {loading ? "The selected filters are still loading." : "They may not reflect the selected filters or the latest submissions."}</p>}
      {!data && loading && <div className="response-loading" aria-hidden="true">Retrieving submitted exit tickets…</div>}
      {data && <div aria-busy={loading}>
        {data.submissions.length === 0 ? <div className="response-empty"><h3>{loaded?.selection.search ? "No matching responses" : "No responses yet"}</h3><p>{loaded?.selection.search ? "Try a different name or student ID, or clear the filters." : "Submitted exit tickets will appear here. Use Refresh after students have submitted."}</p></div> : <div className="response-cards">
          {data.submissions.map(submission => <article className="response-card" key={`${submission.id}-${submission.revision}`}>
            <header><div><p className="response-class">Class {String(submission.lessonNumber).padStart(2, "0")} · {lessons.find(lesson => lesson.number === submission.lessonNumber)?.title_en ?? "Course lesson"}</p><h3>{submission.studentName}</h3><p className="response-student-id">Student ID: <strong>{submission.studentId}</strong></p></div><div className="response-updated"><span>Last saved</span><time dateTime={submission.updatedAt}>{readableTime(submission.updatedAt)}</time><span>Version {submission.revision}</span></div></header>
            <p className="response-preview">{submission.answer.length > 180 ? `${submission.answer.slice(0, 180)}…` : submission.answer}</p>
            <details className="response-detail"><summary>Read full response</summary><div className="response-answer-content"><h4>Exit-ticket question</h4><p className="response-question">{submission.question}</p><h4>Student’s answer</h4><p className="response-text">{submission.answer}</p><h4>Remaining questions or uncertainty</h4><p className="response-text">{submission.uncertainty}</p><p className="response-submitted">First submitted: <time dateTime={submission.submittedAt}>{readableTime(submission.submittedAt)}</time>. This view shows the latest saved version.</p></div></details>
          </article>)}
        </div>}
        {data.totalPages > 1 && <nav className="response-pagination" aria-label="Response pages"><button type="button" className="response-outline-button" disabled={!currentResults || data.page <= 1} onClick={() => setSelection({ ...selection, page: data.page - 1 })}>← Previous</button><p>Page {data.page} of {data.totalPages} <span>· Up to {data.pageSize} per page</span></p><button type="button" className="response-outline-button" disabled={!currentResults || data.page >= data.totalPages} onClick={() => setSelection({ ...selection, page: data.page + 1 })}>Next →</button></nav>}
      </div>}
    </section>
  </div>;
}
