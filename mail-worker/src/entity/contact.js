import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const contact = sqliteTable('contact', {
	contactId: integer('contact_id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id').notNull(),
	email: text('email').notNull(),
	name: text('name').default('').notNull(),
	note: text('note').default('').notNull(),
	useCount: integer('use_count').default(0).notNull(),
	lastUsed: text('last_used'),
	createTime: text('create_time').default(sql`CURRENT_TIMESTAMP`).notNull()
});

export default contact;
