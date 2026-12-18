import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const auditLog = sqliteTable('audit_log', {
	logId: integer('log_id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id').default(0).notNull(),
	actorId: integer('actor_id').default(0).notNull(),
	action: text('action').notNull(),
	target: text('target').default('').notNull(),
	detail: text('detail').default('{}').notNull(),
	ip: text('ip').default('').notNull(),
	ua: text('ua').default('').notNull(),
	createTime: text('create_time').default(sql`CURRENT_TIMESTAMP`).notNull()
});

export default auditLog;
