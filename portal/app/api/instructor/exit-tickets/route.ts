import { parseExitTicketEdition } from "@/lib/exit-ticket-edition";
import { instructorAccess, privateJson } from "@/lib/instructor-access";
import { parseInstructorQuery } from "@/lib/exit-ticket-policy.mjs";
import { listSubmissions } from "@/lib/exit-ticket-store";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request) {
  const access = await instructorAccess();
  if (!access.allowed) return privateJson({ error: access.status === 401 ? "sign_in_required" : "instructor_access_required", message: "Sign in with the approved instructor account to view student responses." }, access.status);
  const params = new URL(request.url).searchParams;
  const edition = parseExitTicketEdition(params.get("edition"));
  if (!edition) return privateJson({ error: "invalid_edition", message: "Choose a valid course edition." }, 400);
  const query = parseInstructorQuery(params);
  if (!query.valid) return privateJson({ error: "invalid_query", message: query.message }, 400);
  try {
    return privateJson(await listSubmissions({ lesson: query.lesson ?? null, search: query.search ?? "", edition, page: query.page ?? 1 }));
  } catch {
    return privateJson({ error: "storage_unavailable", message: "Student responses are temporarily unavailable. Please try again shortly." }, 503);
  }
}
