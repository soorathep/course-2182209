import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const exitTicketSessions = sqliteTable("exit_ticket_sessions", {
  id: text("id").primaryKey(),
  tokenHash: text("token_hash").notNull(),
  createdAt: text("created_at").notNull(),
  expiresAt: text("expires_at").notNull(),
}, table => [uniqueIndex("exit_ticket_sessions_token_unique").on(table.tokenHash)]);

function exitTicketTable(name: string) {
  return sqliteTable(name, {
    id: text("id").primaryKey(),
    ownerSessionId: text("user_id").notNull(),
    studentName: text("student_name").notNull(),
    studentId: text("student_id").notNull(),
    lessonNumber: integer("lesson_number").notNull(),
    question: text("question").notNull(),
    answer: text("answer").notNull(),
    uncertainty: text("uncertainty").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    revision: integer("revision").notNull().default(1),
  }, table => [
    uniqueIndex(`${name}_user_lesson_unique`).on(table.ownerSessionId, table.lessonNumber),
    index(`${name}_lesson_updated_idx`).on(table.lessonNumber, table.updatedAt),
  ]);
}

export const exitTickets = exitTicketTable("exit_tickets");
export const exitTickets2027 = exitTicketTable("exit_tickets_2027");

export const teachingFeedback = sqliteTable("teaching_feedback", {
  lessonNumber: integer("lesson_number").notNull(),
  pace: text("pace").notNull(),
  comment: text("comment").notNull(),
}, table => [index("teaching_feedback_lesson_idx").on(table.lessonNumber)]);

export const teachingFeedback2027 = sqliteTable("teaching_feedback_2027", {
  lessonNumber: integer("lesson_number").notNull(),
  feedback: text("feedback", { mode: "json" }).notNull().$type<Record<string, string>>(),
}, table => [index("teaching_feedback_2027_lesson_idx").on(table.lessonNumber)]);
