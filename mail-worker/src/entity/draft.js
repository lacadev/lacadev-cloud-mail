import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const draft = sqliteTable('draft', {
	draftId: integer('draft_id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id').notNull(),
	accountId: integer('account_id').default(0).notNull(),
	toJson: text('to_json').default('[]').notNull(),
	ccJson: text('cc_json').default('[]').notNull(),
	bccJson: text('bcc_json').default('[]').notNull(),
	subject: text('subject').default('').notNull(),
	content: text('content').default('').notNull(),
	replyEmailId: integer('reply_email_id').default(0).notNull(),
	forwardEmailId: integer('forward_email_id').default(0).notNull(),
	attachmentsJson: text('attachments_json').default('[]').notNull(),
	createTime: text('create_time').default(sql`CURRENT_TIMESTAMP`).notNull(),
	updateTime: text('update_time').default(sql`CURRENT_TIMESTAMP`).notNull()
});

export default draft;
