import { course2027ExitQuestion, parseExitTicketEdition } from "@/lib/exit-ticket-edition";
import lessons from "@/content/course-data.json";
import { privateJson } from "@/lib/instructor-access";
import { getExitTicketSession } from "@/lib/exit-ticket-session";
import { getOwnSubmission, saveOwnSubmission } from "@/lib/exit-ticket-store";
import { discardSubmissionBody, parseLessonNumber, readSubmissionJson, SubmissionBodyError, validateSubmission, validateSubmissionRequest } from "@/lib/exit-ticket-policy.mjs";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Context = { params: Promise<{ number: string }> };

function sessionRequired() {
  return privateJson({ error: "session_required", message: "Your browser session expired. Reload the page to start a new response." }, 401);
}
function storageUnavailable() {
  return privateJson({ error: "storage_unavailable", message: "Responses are temporarily unavailable. Keep your answer and try again shortly." }, 503);
}

export async function GET(request: Request, context: Context) {
  const number = parseLessonNumber((await context.params).number);
  const edition = parseExitTicketEdition(new URL(request.url).searchParams.get("edition"));
  if (number === null) return privateJson({ error: "lesson_not_found", message: "Choose a class from 1 to 14." }, 404);
  if (!edition) return privateJson({ error: "invalid_edition", message: "Choose a valid course edition." }, 400);
  try {
    const session = await getExitTicketSession(request);
    if (!session) return sessionRequired();
    const submission = await getOwnSubmission(session.id, number, edition);
    return privateJson({ submission });
  } catch { return storageUnavailable(); }
}

export async function POST(request: Request, context: Context) {
  const number = parseLessonNumber((await context.params).number);
  const edition = parseExitTicketEdition(new URL(request.url).searchParams.get("edition"));
  if (number === null) return privateJson({ error: "lesson_not_found", message: "Choose a class from 1 to 14." }, 404);
  if (!edition) {
    await discardSubmissionBody(request);
    return privateJson({ error: "invalid_edition", message: "Choose a valid course edition." }, 400);
  }
  const requestError = validateSubmissionRequest(request);
  if (requestError) {
    await discardSubmissionBody(request);
    return privateJson({ error: requestError.error, message: requestError.message }, requestError.status);
  }
  let body: unknown;
  try { body = await readSubmissionJson(request); }
  catch (error) {
    if (error instanceof SubmissionBodyError) return privateJson({ error: error.code, message: error.message }, error.status);
    return privateJson({ error: "invalid_json", message: "The response could not be read. Reload the form and try again." }, 400);
  }
  const validated = validateSubmission(body);
  if (!validated.valid || !validated.data) return privateJson({ error: "invalid_submission", message: validated.message, fieldErrors: validated.fieldErrors }, 400);
  const question = edition === "2027" ? course2027ExitQuestion(number) : lessons.find(item => item.number === number)!.exit_question;
  try {
    const session = await getExitTicketSession(request);
    if (!session) return sessionRequired();
    const submission = await saveOwnSubmission(session.id, number, question, validated.data, edition);
    if (!submission) return privateJson({ error: "revision_conflict", message: "A newer response is already saved. Keep a copy of your changes, then reload the saved response before submitting again." }, 409);
    return privateJson({ saved: true, submission });
  } catch { return storageUnavailable(); }
}
