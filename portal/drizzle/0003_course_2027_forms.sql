CREATE TABLE `exit_tickets_2027` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`student_name` text NOT NULL,
	`student_id` text NOT NULL,
	`lesson_number` integer NOT NULL,
	`question` text NOT NULL,
	`answer` text NOT NULL,
	`uncertainty` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exit_tickets_2027_user_lesson_unique` ON `exit_tickets_2027` (`user_id`,`lesson_number`);--> statement-breakpoint
CREATE INDEX `exit_tickets_2027_lesson_updated_idx` ON `exit_tickets_2027` (`lesson_number`,`updated_at`);--> statement-breakpoint
CREATE TABLE `teaching_feedback_2027` (
	`lesson_number` integer NOT NULL,
	`feedback` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `teaching_feedback_2027_lesson_idx` ON `teaching_feedback_2027` (`lesson_number`);