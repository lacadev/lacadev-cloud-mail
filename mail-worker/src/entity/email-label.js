import { sqliteTable, integer, primaryKey } from 'drizzle-orm/sqlite-core';

export const emailLabel = sqliteTable('email_label', {
	emailId: integer('email_id').notNull(),
	labelId: integer('label_id').notNull(),
	userId: integer('user_id').notNull()
}, (table) => [
	primaryKey({ columns: [table.emailId, table.labelId] })
]);

export default emailLabel;
