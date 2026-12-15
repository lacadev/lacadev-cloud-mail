import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';

export const rateLimit = sqliteTable('rate_limit', {
	rlKey: text('rl_key').primaryKey(),
	count: integer('count').notNull(),
	resetAt: integer('reset_at').notNull(),
});

export default rateLimit;
