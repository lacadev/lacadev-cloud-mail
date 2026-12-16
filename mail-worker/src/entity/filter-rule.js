import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const filterRule = sqliteTable('filter_rule', {
	ruleId: integer('rule_id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id').notNull(),
	name: text('name').notNull(),
	enabled: integer('enabled').default(1).notNull(),
	sort: integer('sort').default(0).notNull(),
	matchJson: text('match_json').default('{}').notNull(),
	actionJson: text('action_json').default('{}').notNull(),
	createTime: text('create_time').default(sql`CURRENT_TIMESTAMP`).notNull()
});

export default filterRule;
