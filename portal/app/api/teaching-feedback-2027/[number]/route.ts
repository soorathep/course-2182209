import { getDb } from "@/db";
import { teachingFeedback2027 } from "@/db/schema";
import { discardSubmissionBody, parseLessonNumber, readSubmissionJson, SubmissionBodyError } from "@/lib/exit-ticket-policy.mjs";
import { validateFeedback2027 } from "@/lib/teaching-feedback-2027";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const pagesOrigin = "https://soorathep.github.io";
const headers = {
  "Access-Control-Allow-Origin": pagesOrigin,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store",
  Vary: "Origin",
};

export function OPTIONS(request: Request) {
  if (request.headers.get("Origin") !== pagesOrigin) return new Response(null, { status: 403 });
  return new Response(null, { status: 204, headers });
}

export async function POST(request: Request, { params }: { params: Promise<{ number: string }> }) {
  if (request.headers.get("Origin") !== pagesOrigin) {
    await discardSubmissionBody(request);
    return new Response(null, { status: 403 });
  }
  const number = parseLessonNumber((await params).number);
  if (number === null || !/^application\/json(?:\s*;|\s*$)/i.test(request.headers.get("Content-Type") ?? "")) {
    await discardSubmissionBody(request);
    return Response.json({ message: "Open the feedback form for a class from 1 to 14." }, { status: number === null ? 404 : 415, headers });
  }
  let input: unknown;
  try { input = await readSubmissionJson(request); }
  catch (error) {
    const status = error instanceof SubmissionBodyError ? error.status : 400;
    const message = status === 413 ? "Please shorten your comments and try again." : "Your feedback could not be read.";
    return Response.json({ message }, { status, headers });
  }
  const feedback = validateFeedback2027(input, number);
  if (!feedback) return Response.json({ message: "Answer at least one feedback question using the listed choices." }, { status: 400, headers });
  try {
    await getDb().insert(teachingFeedback2027).values({ lessonNumber: number, feedback });
    return Response.json({ saved: true }, { status: 201, headers });
  } catch {
    return Response.json({ message: "Could not confirm delivery. Your feedback is still in the form." }, { status: 503, headers });
  }
}
