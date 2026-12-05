import { parseExitTicketEdition } from "@/lib/exit-ticket-edition";
import { instructorAccess, privateJson, privateHeaders } from "@/lib/instructor-access";
import { parseInstructorQuery, submissionsCsv } from "@/lib/exit-ticket-policy.mjs";
import { exportSubmissions } from "@/lib/exit-ticket-store";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request) {
  const access = await instructorAccess();
  if (!access.allowed) return privateJson({ error: access.status === 401 ? "sign_in_required" : "instructor_access_required", message: "Sign in with the approved instructor account to export student responses." }, access.status);
  const params = new URL(request.url).searchParams;
  const edition = parseExitTicketEdition(params.get("edition"));
  if (!edition) return privateJson({ error: "invalid_edition", message: "Choose a valid course edition." }, 400);
  const query = parseInstructorQuery(params);
  if (!query.valid) return privateJson({ error: "invalid_query", message: query.message }, 400);
  try {
    const rows = await exportSubmissions({ lesson: query.lesson ?? null, search: query.search ?? "", edition });
    if (rows === null) return privateJson({ error: "export_too_large", message: "This export exceeds 2,000 responses or the 2 MB download limit, or changed while loading. Select a class or narrow the student search, then try again." }, 413);
    const label = query.lesson === null ? "all-classes" : `class-${query.lesson}`;
    return new Response(submissionsCsv(rows), { headers: { ...privateHeaders, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="exit-tickets-${edition === "2027" ? "2027-" : ""}${label}.csv"` } });
  } catch {
    return privateJson({ error: "storage_unavailable", message: "The export is temporarily unavailable. Please try again shortly." }, 503);
  }
}
