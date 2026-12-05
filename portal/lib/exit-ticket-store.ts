import "server-only";
import { and, count, desc, eq, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/db";
import { exitTickets, exitTickets2027 } from "@/db/schema";
import { escapedLike, MAX_EXPORT_CSV_BYTES, MAX_EXPORT_ROWS, PAGE_SIZE } from "./exit-ticket-policy.mjs";

import type { ExitTicketEdition } from "./exit-ticket-edition";

function ticketTable(edition: ExitTicketEdition) {
  return edition === "2027" ? exitTickets2027 : exitTickets;
}

function studentFields(table: typeof exitTickets) {
  return {
    id: table.id,
    studentName: table.studentName,
    studentId: table.studentId,
    answer: table.answer,
    uncertainty: table.uncertainty,
    submittedAt: table.createdAt,
    updatedAt: table.updatedAt,
    revision: table.revision,
  };
}

function instructorFields(table: typeof exitTickets) {
  return { ...studentFields(table), lessonNumber: table.lessonNumber, question: table.question };
}

export type SubmissionInput = { studentName: string; studentId: string; answer: string; uncertainty: string; revision: number };

export async function getOwnSubmission(sessionId: string, lessonNumber: number, edition: ExitTicketEdition = "classic") {
  const table = ticketTable(edition);
  return (await getDb().select(studentFields(table)).from(table)
    .where(and(eq(table.ownerSessionId, sessionId), eq(table.lessonNumber, lessonNumber))).get()) ?? null;
}

/** Conditional writes prevent a second tab or repeated click from silently replacing newer work. */
export async function saveOwnSubmission(sessionId: string, lessonNumber: number, question: string, data: SubmissionInput, edition: ExitTicketEdition = "classic") {
  const table = ticketTable(edition);
  const db = getDb();
  const now = new Date().toISOString();
  const values = { studentName: data.studentName, studentId: data.studentId, answer: data.answer, uncertainty: data.uncertainty, question, updatedAt: now };
  if (data.revision === 0) {
    return (await db.insert(table).values({ ...values, id: crypto.randomUUID(), ownerSessionId: sessionId, lessonNumber, createdAt: now, revision: 1 })
      .onConflictDoNothing({ target: [table.ownerSessionId, table.lessonNumber] }).returning(studentFields(table)).get()) ?? null;
  }
  return (await db.update(table).set({ ...values, revision: data.revision + 1 })
    .where(and(eq(table.ownerSessionId, sessionId), eq(table.lessonNumber, lessonNumber), eq(table.revision, data.revision)))
    .returning(studentFields(table)).get()) ?? null;
}

function searchPredicate(table: typeof exitTickets, search: string): SQL | undefined {
  if (!search) return undefined;
  const pattern = `%${escapedLike(search)}%`;
  return sql`(${table.studentName} LIKE ${pattern} ESCAPE ${"\\"} OR ${table.studentId} LIKE ${pattern} ESCAPE ${"\\"})`;
}

export async function listSubmissions({ lesson, search, page: requestedPage, edition = "classic" }: { lesson: number | null; search: string; page: number; edition?: ExitTicketEdition }) {
  const db = getDb();
  const table = ticketTable(edition);
  const searchWhere = searchPredicate(table, search);
  const where = and(searchWhere, lesson === null ? undefined : eq(table.lessonNumber, lesson));
  const [totalRows, groupCounts] = await Promise.all([
    db.select({ total: count() }).from(table).where(where).get(),
    db.select({ lessonNumber: table.lessonNumber, count: count() }).from(table).groupBy(table.lessonNumber),
  ]);
  const total = totalRows?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);
  const submissions = await db.select(instructorFields(table)).from(table).where(where)
    .orderBy(desc(table.updatedAt), desc(table.id)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE);
  return {
    counts: Array.from({ length: 14 }, (_, index) => ({ lessonNumber: index + 1, count: groupCounts.find(item => item.lessonNumber === index + 1)?.count ?? 0 })),
    total, page, pageSize: PAGE_SIZE, totalPages, submissions,
  };
}

export async function exportSubmissions({ lesson, search, edition = "classic" }: { lesson: number | null; search: string; edition?: ExitTicketEdition }) {
  const db = getDb();
  const table = ticketTable(edition);
  const where = and(searchPredicate(table, search), lesson === null ? undefined : eq(table.lessonNumber, lesson));
  // Twice the UTF-8 text size bounds CSV quote escaping; the fixed allowance covers IDs, numbers, separators, and headings.
  const estimatedBytes = sql<number>`coalesce(sum(2 * (
    length(cast(${table.studentName} as blob)) + length(cast(${table.studentId} as blob)) +
    length(cast(${table.question} as blob)) + length(cast(${table.answer} as blob)) +
    length(cast(${table.uncertainty} as blob)) + length(cast(${table.createdAt} as blob)) +
    length(cast(${table.updatedAt} as blob))) + 256), 0) + 512`;
  const summary = await db.select({ total: count(), estimatedBytes }).from(table).where(where).get();
  if (!summary || summary.total > MAX_EXPORT_ROWS || summary.estimatedBytes > MAX_EXPORT_CSV_BYTES) return null;
  // Recheck in the data query so edits between the preflight and SELECT cannot make the result unbounded.
  const withinByteBudget = sql`(select ${estimatedBytes} from ${table} ${where ? sql`where ${where}` : sql``}) <= ${MAX_EXPORT_CSV_BYTES}`;
  const rows = await db.select(instructorFields(table)).from(table).where(and(where, withinByteBudget))
    .orderBy(desc(table.updatedAt), desc(table.id)).limit(MAX_EXPORT_ROWS + 1);
  return rows.length > MAX_EXPORT_ROWS || (summary.total > 0 && rows.length === 0) ? null : rows;
}
