import { course2027ExitQuestion } from "@/lib/exit-ticket-edition";
import { discardSubmissionBody, parseLessonNumber, readSubmissionJson, SubmissionBodyError, validateSubmission } from "@/lib/exit-ticket-policy.mjs";
import { getOwnSubmission, saveOwnSubmission } from "@/lib/exit-ticket-store";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const origin = "https://soorathep.github.io";
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store",
  "Vary": "Origin",
};

export function OPTIONS(request: Request) {
  if (request.headers.get("Origin") !== origin) return new Response(null, { status: 403 });
  return new Response(null, { status: 204, headers });
}

function reject(message: string, status = 400) {
  return Response.json({ message }, { status, headers });
}

export async function POST(request: Request, { params }: { params: Promise<{ number: string }> }) {
  if (request.headers.get("Origin") !== origin) {
    await discardSubmissionBody(request);
    return new Response(null, { status: 403 });
  }
  const number = parseLessonNumber((await params).number);
  if (number === null || !/^application\/json(?:\s*;|\s*$)/i.test(request.headers.get("Content-Type") ?? "")) {
    await discardSubmissionBody(request);
    return reject("Use the course form for a class from 1 to 14.", number === null ? 404 : 415);
  }
  let body: unknown;
  try {
    body = await readSubmissionJson(request);
  } catch (error) {
    return reject("Check the length of your response and try again.", error instanceof SubmissionBodyError ? error.status : 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return reject("Invalid response.");
  const { ticketKey, question, ...fields } = body as Record<string, unknown>;
  if (typeof ticketKey !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(ticketKey)) {
    return reject("Reload the course page to start a ticket.");
  }
  if (question !== course2027ExitQuestion(number)) {
    return reject("The class question has changed. Copy your answer and reload this page.", 409);
  }
  const { data, fieldErrors } = validateSubmission(fields);
  if (!data) return reject(Object.values(fieldErrors)[0] || "Check your entries and try again.");

  // Only this open page has the random edit key. Never use the student ID for access.
  const owner = "pages:" + ticketKey;
  try {
    const saved = await saveOwnSubmission(owner, number, question, data, "2027");
    if (saved) return Response.json({ saved: true, revision: saved.revision }, { status: 200, headers });

    // A retry after a lost acknowledgment must not insert another row or overwrite a later edit.
    const current = await getOwnSubmission(owner, number, "2027");
    if (current && current.revision === data.revision + 1 &&
        current.studentName === data.studentName && current.studentId === data.studentId &&
        current.answer === data.answer && current.uncertainty === data.uncertainty) {
      return Response.json({ saved: true, revision: current.revision }, { headers });
    }
    return reject("A different answer was saved. Keep a copy of your answer and contact your instructor.", 409);
  } catch {
    return reject("We could not confirm delivery. Keep this tab open and try again.", 503);
  }
}
