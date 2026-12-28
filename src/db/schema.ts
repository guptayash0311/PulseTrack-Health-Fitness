import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  photoUrl: text('photo_url'),
  waterTargetMl: integer('water_target_ml').notNull().default(3000),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const workoutDays = pgTable(
  'workout_days',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    dayOfWeek: integer('day_of_week').notNull(), // 0 = Sun, 1 = Mon, ..., 6 = Sat
    title: text('title').notNull(),
    subtitle: text('subtitle'),
    isRestDay: boolean('is_rest_day').notNull().default(false),
  },
  (table) => [
    uniqueIndex('workout_days_user_dow_idx').on(table.userId, table.dayOfWeek),
  ],
);

export const workoutItems = pgTable('workout_items', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  workoutDayId: integer('workout_day_id')
    .references(() => workoutDays.id, { onDelete: 'cascade' })
    .notNull(),
  category: text('category').notNull(), // 'strength' | 'cardio'
  name: text('name').notNull(),
  target: text('target').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const nutritionTemplates = pgTable('nutrition_templates', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  kind: text('kind').notNull(), // 'routine' | 'meal' | 'water'
  title: text('title').notNull(),
  subtitle: text('subtitle'),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const dailyWorkoutLogs = pgTable(
  'daily_workout_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    date: text('date').notNull(), // YYYY-MM-DD
    workoutItemId: integer('workout_item_id')
      .references(() => workoutItems.id, { onDelete: 'cascade' })
      .notNull(),
    completed: boolean('completed').notNull().default(false),
    completedAt: timestamp('completed_at'),
  },
  (table) => [
    uniqueIndex('daily_workout_logs_unique_idx').on(
      table.userId,
      table.date,
      table.workoutItemId,
    ),
  ],
);

export const dailyNutritionLogs = pgTable(
  'daily_nutrition_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    date: text('date').notNull(), // YYYY-MM-DD
    templateId: integer('template_id')
      .references(() => nutritionTemplates.id, { onDelete: 'cascade' })
      .notNull(),
    completed: boolean('completed').notNull().default(false),
    inputSource: text('input_source'), // 'check' | 'text' | 'voice' | 'photo'
    logText: text('log_text'),
    aiNote: text('ai_note'),
    waterMl: integer('water_ml').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('daily_nutrition_logs_unique_idx').on(
      table.userId,
      table.date,
      table.templateId,
    ),
  ],
);

export const dailyFitnessScores = pgTable(
  'daily_fitness_scores',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    date: text('date').notNull(), // YYYY-MM-DD
    score: real('score').notNull(),
    workoutScore: real('workout_score').notNull(),
    nutritionScore: real('nutrition_score').notNull(),
    hydrationScore: real('hydration_score').notNull(),
    verdict: text('verdict').notNull(),
    tips: jsonb('tips').$type<string[]>().notNull(),
    compactContext: text('compact_context').notNull(),
    evaluatedAt: timestamp('evaluated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('daily_fitness_scores_unique_idx').on(table.userId, table.date),
  ],
);

export const usersRelations = relations(users, ({ many }) => ({
  workoutDays: many(workoutDays),
  workoutItems: many(workoutItems),
  nutritionTemplates: many(nutritionTemplates),
  dailyWorkoutLogs: many(dailyWorkoutLogs),
  dailyNutritionLogs: many(dailyNutritionLogs),
  dailyFitnessScores: many(dailyFitnessScores),
}));

export const workoutDaysRelations = relations(workoutDays, ({ one, many }) => ({
  user: one(users, { fields: [workoutDays.userId], references: [users.id] }),
  items: many(workoutItems),
}));

export const workoutItemsRelations = relations(workoutItems, ({ one }) => ({
  user: one(users, { fields: [workoutItems.userId], references: [users.id] }),
  day: one(workoutDays, {
    fields: [workoutItems.workoutDayId],
    references: [workoutDays.id],
  }),
}));

export const nutritionTemplatesRelations = relations(
  nutritionTemplates,
  ({ one }) => ({
    user: one(users, {
      fields: [nutritionTemplates.userId],
      references: [users.id],
    }),
  }),
);
