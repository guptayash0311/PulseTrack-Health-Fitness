import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  dailyFitnessScores,
  dailyNutritionLogs,
  dailyWorkoutLogs,
  nutritionTemplates,
  users,
  workoutDays,
  workoutItems,
} from './src/db/schema.ts';
import { ensureUserAndDefaults } from './src/db/seedDefaults.ts';
import { ai, audioAi } from './src/lib/gemini.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getDayOfWeekFromIso(dateStr: string): number {
  const parsed = new Date(`${dateStr}T12:00:00Z`);
  return parsed.getUTCDay(); // 0=Sun..6=Sat
}

function dayLabel(dow: number): string {
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dow] ?? 'Day';
}

function buildCompactContext(params: {
  date: string;
  dayOfWeek: number;
  workoutTitle: string;
  isRestDay: boolean;
  strengthDone: string[];
  strengthMissed: string[];
  cardioDone: string[];
  cardioMissed: string[];
  routinesDone: string[];
  routinesMissed: string[];
  mealsLogged: Array<{ title: string; text: string; note?: string | null }>;
  mealsMissed: string[];
  waterMl: number;
  waterTargetMl: number;
}): string {
  const lines: string[] = [
    `D:${params.date}(${dayLabel(params.dayOfWeek)})`,
    `SPLIT:${params.workoutTitle}${params.isRestDay ? '[REST]' : ''}`,
    `STR:${params.strengthDone.length}/${params.strengthDone.length + params.strengthMissed.length}` +
      (params.strengthDone.length ? ` done[${params.strengthDone.join(',')}]` : '') +
      (params.strengthMissed.length ? ` miss[${params.strengthMissed.join(',')}]` : ''),
    `CRD:${params.cardioDone.length}/${params.cardioDone.length + params.cardioMissed.length}` +
      (params.cardioDone.length ? ` done[${params.cardioDone.join(',')}]` : '') +
      (params.cardioMissed.length ? ` miss[${params.cardioMissed.join(',')}]` : ''),
    `RTN:${params.routinesDone.length}/${params.routinesDone.length + params.routinesMissed.length}` +
      (params.routinesDone.length ? ` done[${params.routinesDone.join(',')}]` : '') +
      (params.routinesMissed.length ? ` miss[${params.routinesMissed.join(',')}]` : ''),
    `H2O:${(params.waterMl / 1000).toFixed(2)}/${(params.waterTargetMl / 1000).toFixed(2)}L`,
  ];

  if (params.mealsLogged.length > 0) {
    for (const m of params.mealsLogged) {
      const compactText = m.text.replace(/\s+/g, ' ').trim().slice(0, 140);
      const compactNote = m.note ? `(${m.note.trim().slice(0, 48)})` : '';
      lines.push(`MEAL:${m.title}=${compactText}${compactNote}`);
    }
  }
  if (params.mealsMissed.length > 0) {
    lines.push(`MEAL_MISS:[${params.mealsMissed.join(',')}]`);
  }

  return lines.join('\n');
}

async function resolveUser(req: AuthRequest) {
  const decoded = req.user!;
  return ensureUserAndDefaults(
    decoded.uid,
    decoded.email ?? `${decoded.uid}@pulsetrack.local`,
    typeof decoded.name === 'string' ? decoded.name : null,
    typeof decoded.picture === 'string' ? decoded.picture : null,
  );
}

const app = express();
app.use(express.json({ limit: '15mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/daily', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rawDate = typeof req.query.date === 'string' ? req.query.date : todayIso();
    const date = DATE_RE.test(rawDate) ? rawDate : todayIso();
    const dow = getDayOfWeekFromIso(date);

    const user = await resolveUser(req);

    const dayRows = await db
      .select()
      .from(workoutDays)
      .where(and(eq(workoutDays.userId, user.id), eq(workoutDays.dayOfWeek, dow)))
      .limit(1);

    const day = dayRows[0] ?? null;
    let workoutDayDto = null;

    if (day) {
      const items = await db
        .select()
        .from(workoutItems)
        .where(
          and(
            eq(workoutItems.userId, user.id),
            eq(workoutItems.workoutDayId, day.id),
            eq(workoutItems.isActive, true),
          ),
        )
        .orderBy(asc(workoutItems.sortOrder), asc(workoutItems.id));

      const wLogs = await db
        .select()
        .from(dailyWorkoutLogs)
        .where(and(eq(dailyWorkoutLogs.userId, user.id), eq(dailyWorkoutLogs.date, date)));

      const logMap = new Map(wLogs.map((l) => [l.workoutItemId, l]));

      workoutDayDto = {
        id: day.id,
        dayOfWeek: day.dayOfWeek,
        title: day.title,
        subtitle: day.subtitle,
        isRestDay: day.isRestDay,
        items: items.map((item) => {
          const log = logMap.get(item.id);
          return {
            id: item.id,
            workoutDayId: item.workoutDayId,
            category: item.category === 'cardio' ? 'cardio' : 'strength',
            name: item.name,
            target: item.target,
            sortOrder: item.sortOrder,
            isActive: item.isActive,
            completed: log?.completed ?? false,
            completedAt: log?.completedAt ? log.completedAt.toISOString() : null,
          };
        }),
      };
    }

    const templates = await db
      .select()
      .from(nutritionTemplates)
      .where(
        and(eq(nutritionTemplates.userId, user.id), eq(nutritionTemplates.isActive, true)),
      )
      .orderBy(asc(nutritionTemplates.sortOrder), asc(nutritionTemplates.id));

    const nLogs = await db
      .select()
      .from(dailyNutritionLogs)
      .where(
        and(eq(dailyNutritionLogs.userId, user.id), eq(dailyNutritionLogs.date, date)),
      );

    const nLogMap = new Map(nLogs.map((l) => [l.templateId, l]));

    const nutritionItems = templates.map((tpl) => {
      const log = nLogMap.get(tpl.id);
      return {
        id: tpl.id,
        kind: tpl.kind as 'routine' | 'meal' | 'water',
        title: tpl.title,
        subtitle: tpl.subtitle,
        sortOrder: tpl.sortOrder,
        isActive: tpl.isActive,
        completed: log?.completed ?? false,
        inputSource: (log?.inputSource as 'check' | 'text' | 'voice' | 'photo' | null) ?? null,
        logText: log?.logText ?? null,
        aiNote: log?.aiNote ?? null,
        waterMl: log?.waterMl ?? 0,
        updatedAt: log?.updatedAt ? log.updatedAt.toISOString() : null,
      };
    });

    const scoreRows = await db
      .select()
      .from(dailyFitnessScores)
      .where(
        and(eq(dailyFitnessScores.userId, user.id), eq(dailyFitnessScores.date, date)),
      )
      .limit(1);

    const s = scoreRows[0];
    const score = s
      ? {
          date: s.date,
          score: s.score,
          workoutScore: s.workoutScore,
          nutritionScore: s.nutritionScore,
          hydrationScore: s.hydrationScore,
          verdict: s.verdict,
          tips: Array.isArray(s.tips) ? s.tips : [],
          compactContext: s.compactContext,
          evaluatedAt: s.evaluatedAt.toISOString(),
        }
      : null;

    res.json({
      date,
      dayOfWeek: dow,
      user: {
        id: user.id,
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        photoUrl: user.photoUrl,
        waterTargetMl: user.waterTargetMl,
      },
      workoutDay: workoutDayDto,
      nutritionItems,
      score,
    });
  } catch (error) {
    console.error('GET /api/daily failed:', error);
    res.status(500).json({ error: 'Failed to load daily tracking data.' });
  }
});

const toggleWorkoutSchema = z.object({
  date: z.string().regex(DATE_RE),
  workoutItemId: z.number().int().positive(),
  completed: z.boolean(),
});

app.post('/api/workout/toggle', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = toggleWorkoutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid workout toggle request.' });
      return;
    }

    const user = await resolveUser(req);
    const { date, workoutItemId, completed } = parsed.data;

    const itemRow = await db
      .select({ id: workoutItems.id })
      .from(workoutItems)
      .where(and(eq(workoutItems.id, workoutItemId), eq(workoutItems.userId, user.id)))
      .limit(1);

    if (itemRow.length === 0) {
      res.status(404).json({ error: 'Workout item not found.' });
      return;
    }

    const completedAt = completed ? new Date() : null;

    await db
      .insert(dailyWorkoutLogs)
      .values({
        userId: user.id,
        date,
        workoutItemId,
        completed,
        completedAt,
      })
      .onConflictDoUpdate({
        target: [
          dailyWorkoutLogs.userId,
          dailyWorkoutLogs.date,
          dailyWorkoutLogs.workoutItemId,
        ],
        set: { completed, completedAt },
      });

    res.json({
      ok: true,
      workoutItemId,
      completed,
      completedAt: completedAt ? completedAt.toISOString() : null,
    });
  } catch (error) {
    console.error('POST /api/workout/toggle failed:', error);
    res.status(500).json({ error: 'Failed to update exercise status.' });
  }
});

const nutritionLogSchema = z.object({
  date: z.string().regex(DATE_RE),
  templateId: z.number().int().positive(),
  completed: z.boolean(),
  inputSource: z.enum(['check', 'text', 'voice', 'photo']).optional(),
  logText: z.string().max(1000).nullable().optional(),
  aiNote: z.string().max(240).nullable().optional(),
  waterMl: z.number().int().min(0).max(20000).optional(),
});

app.post('/api/nutrition/log', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = nutritionLogSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid nutrition log request.' });
      return;
    }

    const user = await resolveUser(req);
    const { date, templateId, completed, inputSource, logText, aiNote, waterMl } =
      parsed.data;

    const tplRow = await db
      .select({ id: nutritionTemplates.id })
      .from(nutritionTemplates)
      .where(
        and(eq(nutritionTemplates.id, templateId), eq(nutritionTemplates.userId, user.id)),
      )
      .limit(1);

    if (tplRow.length === 0) {
      res.status(404).json({ error: 'Nutrition card not found.' });
      return;
    }

    const existing = await db
      .select()
      .from(dailyNutritionLogs)
      .where(
        and(
          eq(dailyNutritionLogs.userId, user.id),
          eq(dailyNutritionLogs.date, date),
          eq(dailyNutritionLogs.templateId, templateId),
        ),
      )
      .limit(1);

    const prev = existing[0];
    const nextInputSource = inputSource ?? prev?.inputSource ?? 'check';
    const nextLogText = logText !== undefined ? logText : (prev?.logText ?? null);
    const nextAiNote = aiNote !== undefined ? aiNote : (prev?.aiNote ?? null);
    const nextWaterMl = waterMl !== undefined ? waterMl : (prev?.waterMl ?? 0);
    const now = new Date();

    await db
      .insert(dailyNutritionLogs)
      .values({
        userId: user.id,
        date,
        templateId,
        completed,
        inputSource: nextInputSource,
        logText: nextLogText,
        aiNote: nextAiNote,
        waterMl: nextWaterMl,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [
          dailyNutritionLogs.userId,
          dailyNutritionLogs.date,
          dailyNutritionLogs.templateId,
        ],
        set: {
          completed,
          inputSource: nextInputSource,
          logText: nextLogText,
          aiNote: nextAiNote,
          waterMl: nextWaterMl,
          updatedAt: now,
        },
      });

    res.json({
      ok: true,
      templateId,
      completed,
      inputSource: nextInputSource,
      logText: nextLogText,
      aiNote: nextAiNote,
      waterMl: nextWaterMl,
      updatedAt: now.toISOString(),
    });
  } catch (error) {
    console.error('POST /api/nutrition/log failed:', error);
    res.status(500).json({ error: 'Failed to save nutrition entry.' });
  }
});

app.get('/api/plans', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveUser(req);

    const days = await db
      .select()
      .from(workoutDays)
      .where(eq(workoutDays.userId, user.id))
      .orderBy(asc(workoutDays.dayOfWeek));

    const items = await db
      .select()
      .from(workoutItems)
      .where(and(eq(workoutItems.userId, user.id), eq(workoutItems.isActive, true)))
      .orderBy(asc(workoutItems.sortOrder), asc(workoutItems.id));

    const itemsByDay = new Map<number, typeof items>();
    for (const item of items) {
      const list = itemsByDay.get(item.workoutDayId) ?? [];
      list.push(item);
      itemsByDay.set(item.workoutDayId, list);
    }

    const nutrition = await db
      .select()
      .from(nutritionTemplates)
      .where(
        and(eq(nutritionTemplates.userId, user.id), eq(nutritionTemplates.isActive, true)),
      )
      .orderBy(asc(nutritionTemplates.sortOrder), asc(nutritionTemplates.id));

    // Order Monday (1) through Sunday (0)
    const monToSun = [1, 2, 3, 4, 5, 6, 0];
    const sortedDays = [...days].sort(
      (a, b) => monToSun.indexOf(a.dayOfWeek) - monToSun.indexOf(b.dayOfWeek),
    );

    res.json({
      user: {
        id: user.id,
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        photoUrl: user.photoUrl,
        waterTargetMl: user.waterTargetMl,
      },
      workoutDays: sortedDays.map((d) => ({
        id: d.id,
        dayOfWeek: d.dayOfWeek,
        title: d.title,
        subtitle: d.subtitle,
        isRestDay: d.isRestDay,
        items: (itemsByDay.get(d.id) ?? []).map((item) => ({
          id: item.id,
          workoutDayId: item.workoutDayId,
          category: item.category === 'cardio' ? 'cardio' : 'strength',
          name: item.name,
          target: item.target,
          sortOrder: item.sortOrder,
          isActive: item.isActive,
        })),
      })),
      nutritionTemplates: nutrition.map((t) => ({
        id: t.id,
        kind: t.kind as 'routine' | 'meal' | 'water',
        title: t.title,
        subtitle: t.subtitle,
        sortOrder: t.sortOrder,
        isActive: t.isActive,
      })),
    });
  } catch (error) {
    console.error('GET /api/plans failed:', error);
    res.status(500).json({ error: 'Failed to load plan configuration.' });
  }
});

const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  waterTargetMl: z.number().int().min(500).max(10000),
});

app.patch('/api/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile settings.' });
      return;
    }

    const user = await resolveUser(req);
    const updated = await db
      .update(users)
      .set({
        ...(parsed.data.displayName ? { displayName: parsed.data.displayName } : {}),
        waterTargetMl: parsed.data.waterTargetMl,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id))
      .returning();

    const row = updated[0];
    res.json({
      user: {
        id: row.id,
        uid: row.uid,
        email: row.email,
        displayName: row.displayName,
        photoUrl: row.photoUrl,
        waterTargetMl: row.waterTargetMl,
      },
    });
  } catch (error) {
    console.error('PATCH /api/profile failed:', error);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

const updateDaySchema = z.object({
  title: z.string().trim().min(1).max(80),
  subtitle: z.string().trim().max(120).nullable().optional(),
  isRestDay: z.boolean(),
});

app.patch('/api/plans/workout-day/:dayId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const dayId = Number(req.params.dayId);
    if (!Number.isInteger(dayId) || dayId <= 0) {
      res.status(400).json({ error: 'Invalid day ID.' });
      return;
    }

    const parsed = updateDaySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid workout day details.' });
      return;
    }

    const user = await resolveUser(req);
    const updated = await db
      .update(workoutDays)
      .set({
        title: parsed.data.title,
        subtitle: parsed.data.subtitle ?? null,
        isRestDay: parsed.data.isRestDay,
      })
      .where(and(eq(workoutDays.id, dayId), eq(workoutDays.userId, user.id)))
      .returning();

    if (updated.length === 0) {
      res.status(404).json({ error: 'Workout day not found.' });
      return;
    }

    res.json({ day: updated[0] });
  } catch (error) {
    console.error('PATCH /api/plans/workout-day failed:', error);
    res.status(500).json({ error: 'Failed to update workout day.' });
  }
});

const createWorkoutItemSchema = z.object({
  workoutDayId: z.number().int().positive(),
  category: z.enum(['strength', 'cardio']),
  name: z.string().trim().min(1).max(100),
  target: z.string().trim().min(1).max(80),
});

app.post('/api/plans/workout-item', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = createWorkoutItemSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please fill in exercise name and target.' });
      return;
    }

    const user = await resolveUser(req);
    const dayRow = await db
      .select({ id: workoutDays.id })
      .from(workoutDays)
      .where(
        and(eq(workoutDays.id, parsed.data.workoutDayId), eq(workoutDays.userId, user.id)),
      )
      .limit(1);

    if (dayRow.length === 0) {
      res.status(404).json({ error: 'Workout day not found.' });
      return;
    }

    const existingItems = await db
      .select({ sortOrder: workoutItems.sortOrder })
      .from(workoutItems)
      .where(eq(workoutItems.workoutDayId, parsed.data.workoutDayId))
      .orderBy(desc(workoutItems.sortOrder))
      .limit(1);

    const nextOrder = (existingItems[0]?.sortOrder ?? -1) + 1;

    const inserted = await db
      .insert(workoutItems)
      .values({
        userId: user.id,
        workoutDayId: parsed.data.workoutDayId,
        category: parsed.data.category,
        name: parsed.data.name,
        target: parsed.data.target,
        sortOrder: nextOrder,
        isActive: true,
      })
      .returning();

    res.status(201).json({ item: inserted[0] });
  } catch (error) {
    console.error('POST /api/plans/workout-item failed:', error);
    res.status(500).json({ error: 'Failed to add exercise card.' });
  }
});

const updateWorkoutItemSchema = z.object({
  category: z.enum(['strength', 'cardio']),
  name: z.string().trim().min(1).max(100),
  target: z.string().trim().min(1).max(80),
});

app.patch('/api/plans/workout-item/:itemId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const itemId = Number(req.params.itemId);
    if (!Number.isInteger(itemId) || itemId <= 0) {
      res.status(400).json({ error: 'Invalid exercise ID.' });
      return;
    }
    const parsed = updateWorkoutItemSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid exercise details.' });
      return;
    }

    const user = await resolveUser(req);
    const updated = await db
      .update(workoutItems)
      .set({
        category: parsed.data.category,
        name: parsed.data.name,
        target: parsed.data.target,
      })
      .where(and(eq(workoutItems.id, itemId), eq(workoutItems.userId, user.id)))
      .returning();

    if (updated.length === 0) {
      res.status(404).json({ error: 'Exercise not found.' });
      return;
    }

    res.json({ item: updated[0] });
  } catch (error) {
    console.error('PATCH /api/plans/workout-item failed:', error);
    res.status(500).json({ error: 'Failed to update exercise card.' });
  }
});

app.delete('/api/plans/workout-item/:itemId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const itemId = Number(req.params.itemId);
    if (!Number.isInteger(itemId) || itemId <= 0) {
      res.status(400).json({ error: 'Invalid exercise ID.' });
      return;
    }

    const user = await resolveUser(req);
    const deleted = await db
      .delete(workoutItems)
      .where(and(eq(workoutItems.id, itemId), eq(workoutItems.userId, user.id)))
      .returning({ id: workoutItems.id });

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Exercise not found.' });
      return;
    }

    res.json({ ok: true, id: itemId });
  } catch (error) {
    console.error('DELETE /api/plans/workout-item failed:', error);
    res.status(500).json({ error: 'Failed to delete exercise card.' });
  }
});

const createNutritionTemplateSchema = z.object({
  kind: z.enum(['routine', 'meal', 'water']),
  title: z.string().trim().min(1).max(80),
  subtitle: z.string().trim().max(120).nullable().optional(),
});

app.post('/api/plans/nutrition-template', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = createNutritionTemplateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid nutrition card title.' });
      return;
    }

    const user = await resolveUser(req);
    const existing = await db
      .select({ sortOrder: nutritionTemplates.sortOrder })
      .from(nutritionTemplates)
      .where(eq(nutritionTemplates.userId, user.id))
      .orderBy(desc(nutritionTemplates.sortOrder))
      .limit(1);

    const nextOrder = (existing[0]?.sortOrder ?? -1) + 1;

    const inserted = await db
      .insert(nutritionTemplates)
      .values({
        userId: user.id,
        kind: parsed.data.kind,
        title: parsed.data.title,
        subtitle: parsed.data.subtitle ?? null,
        sortOrder: nextOrder,
        isActive: true,
      })
      .returning();

    res.status(201).json({ template: inserted[0] });
  } catch (error) {
    console.error('POST /api/plans/nutrition-template failed:', error);
    res.status(500).json({ error: 'Failed to add nutrition card.' });
  }
});

const updateNutritionTemplateSchema = z.object({
  kind: z.enum(['routine', 'meal', 'water']).optional(),
  title: z.string().trim().min(1).max(80),
  subtitle: z.string().trim().max(120).nullable().optional(),
});

app.patch('/api/plans/nutrition-template/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid nutrition card ID.' });
      return;
    }

    const parsed = updateNutritionTemplateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid nutrition card details.' });
      return;
    }

    const user = await resolveUser(req);
    const updated = await db
      .update(nutritionTemplates)
      .set({
        ...(parsed.data.kind ? { kind: parsed.data.kind } : {}),
        title: parsed.data.title,
        subtitle: parsed.data.subtitle ?? null,
      })
      .where(and(eq(nutritionTemplates.id, id), eq(nutritionTemplates.userId, user.id)))
      .returning();

    if (updated.length === 0) {
      res.status(404).json({ error: 'Nutrition card not found.' });
      return;
    }

    res.json({ template: updated[0] });
  } catch (error) {
    console.error('PATCH /api/plans/nutrition-template failed:', error);
    res.status(500).json({ error: 'Failed to update nutrition card.' });
  }
});

app.delete('/api/plans/nutrition-template/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid nutrition card ID.' });
      return;
    }

    const user = await resolveUser(req);
    const deleted = await db
      .delete(nutritionTemplates)
      .where(and(eq(nutritionTemplates.id, id), eq(nutritionTemplates.userId, user.id)))
      .returning({ id: nutritionTemplates.id });

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Nutrition card not found.' });
      return;
    }

    res.json({ ok: true, id });
  } catch (error) {
    console.error('DELETE /api/plans/nutrition-template failed:', error);
    res.status(500).json({ error: 'Failed to delete nutrition card.' });
  }
});

const transcribeSchema = z.object({
  audioBase64: z.string().min(10),
  mimeType: z.string().min(3).max(80),
});

app.post('/api/ai/transcribe-audio', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = transcribeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid audio payload.' });
      return;
    }

    const normalizedMime = parsed.data.mimeType.split(';')[0].trim() || 'audio/webm';

    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: parsed.data.audioBase64,
          mime_type: normalizedMime,
        },
        {
          type: 'text',
          text: 'Transcribe this short meal voice note cleanly into concise plain text describing the food and portions eaten. Remove filler words.',
        },
      ],
      store: false,
    });

    const transcript = (interaction.output_text ?? '').trim();
    if (!transcript) {
      res.status(422).json({ error: 'No speech detected. Please try recording again.' });
      return;
    }

    res.json({ transcript });
  } catch (error) {
    console.error('POST /api/ai/transcribe-audio failed:', error);
    res.status(500).json({ error: 'Voice transcription failed. Please try again or type your meal.' });
  }
});

const mealPhotoSchema = z.object({
  imageBase64: z.string().min(10),
  mimeType: z.string().min(3).max(60),
  mealTitle: z.string().max(60).optional(),
});

app.post('/api/ai/analyze-meal-photo', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = mealPhotoSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid image payload.' });
      return;
    }

    const normalizedMime = parsed.data.mimeType.split(';')[0].trim() || 'image/jpeg';
    const mealLabel = parsed.data.mealTitle ? ` (${parsed.data.mealTitle})` : '';

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a concise nutrition logger. Identify the foods and approximate portions visible in the meal photo. Return compact JSON with a plain-text description under 30 words and a short estimated macro note like "~520 kcal · 32g protein".',
      input: [
        {
          type: 'image',
          data: parsed.data.imageBase64,
          mime_type: normalizedMime,
        },
        {
          type: 'text',
          text: `Log this meal photo${mealLabel} into a concise food description and estimated kcal/protein note.`,
        },
      ],
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            description: { type: 'string' },
            nutritionNote: { type: 'string' },
          },
          required: ['description', 'nutritionNote'],
        },
      },
    });

    const raw = (interaction.output_text ?? '').trim();
    const data = JSON.parse(raw) as { description: string; nutritionNote: string };
    res.json({
      description: data.description.trim(),
      nutritionNote: data.nutritionNote.trim(),
    });
  } catch (error) {
    console.error('POST /api/ai/analyze-meal-photo failed:', error);
    res.status(500).json({ error: 'Meal photo analysis failed. Please try again or enter text.' });
  }
});

const scoreRequestSchema = z.object({
  date: z.string().regex(DATE_RE),
});

app.post('/api/ai/fitness-score', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = scoreRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid date for fitness score.' });
      return;
    }

    const user = await resolveUser(req);
    const { date } = parsed.data;
    const dow = getDayOfWeekFromIso(date);

    const dayRows = await db
      .select()
      .from(workoutDays)
      .where(and(eq(workoutDays.userId, user.id), eq(workoutDays.dayOfWeek, dow)))
      .limit(1);

    const day = dayRows[0];
    const wItems = day
      ? await db
          .select()
          .from(workoutItems)
          .where(
            and(
              eq(workoutItems.userId, user.id),
              eq(workoutItems.workoutDayId, day.id),
              eq(workoutItems.isActive, true),
            ),
          )
          .orderBy(asc(workoutItems.sortOrder))
      : [];

    const wLogs = await db
      .select()
      .from(dailyWorkoutLogs)
      .where(and(eq(dailyWorkoutLogs.userId, user.id), eq(dailyWorkoutLogs.date, date)));
    const wDoneSet = new Set(wLogs.filter((l) => l.completed).map((l) => l.workoutItemId));

    const strengthDone: string[] = [];
    const strengthMissed: string[] = [];
    const cardioDone: string[] = [];
    const cardioMissed: string[] = [];

    for (const item of wItems) {
      const done = wDoneSet.has(item.id);
      if (item.category === 'cardio') {
        (done ? cardioDone : cardioMissed).push(item.name);
      } else {
        (done ? strengthDone : strengthMissed).push(item.name);
      }
    }

    const templates = await db
      .select()
      .from(nutritionTemplates)
      .where(
        and(eq(nutritionTemplates.userId, user.id), eq(nutritionTemplates.isActive, true)),
      )
      .orderBy(asc(nutritionTemplates.sortOrder));

    const nLogs = await db
      .select()
      .from(dailyNutritionLogs)
      .where(
        and(eq(dailyNutritionLogs.userId, user.id), eq(dailyNutritionLogs.date, date)),
      );
    const nLogMap = new Map(nLogs.map((l) => [l.templateId, l]));

    const routinesDone: string[] = [];
    const routinesMissed: string[] = [];
    const mealsLogged: Array<{ title: string; text: string; note?: string | null }> = [];
    const mealsMissed: string[] = [];
    let totalWaterMl = 0;

    for (const tpl of templates) {
      const log = nLogMap.get(tpl.id);
      if (tpl.kind === 'water') {
        totalWaterMl += log?.waterMl ?? 0;
      } else if (tpl.kind === 'routine') {
        if (log?.completed) routinesDone.push(tpl.title);
        else routinesMissed.push(tpl.title);
      } else if (tpl.kind === 'meal') {
        if (log?.completed && log.logText?.trim()) {
          mealsLogged.push({ title: tpl.title, text: log.logText, note: log.aiNote });
        } else if (log?.completed) {
          mealsLogged.push({ title: tpl.title, text: 'Completed (no details logged)' });
        } else {
          mealsMissed.push(tpl.title);
        }
      }
    }

    const compactContext = buildCompactContext({
      date,
      dayOfWeek: dow,
      workoutTitle: day?.title ?? 'Unscheduled',
      isRestDay: day?.isRestDay ?? false,
      strengthDone,
      strengthMissed,
      cardioDone,
      cardioMissed,
      routinesDone,
      routinesMissed,
      mealsLogged,
      mealsMissed,
      waterMl: totalWaterMl,
      waterTargetMl: user.waterTargetMl,
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a strict, fair personal fitness coach evaluating one day of health logs in compact notation. Score strictly out of 10 (one decimal place, 0.0 to 10.0). Weight: Training 45%, Nutrition 35%, Hydration 20%. On rest days, grade active recovery generously if completed. Provide a crisp 1-sentence verdict and 2 to 3 specific, actionable tips for tomorrow.',
      input: `Evaluate this compact daily health log:\n${compactContext}`,
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            score: { type: 'number' },
            workoutScore: { type: 'number' },
            nutritionScore: { type: 'number' },
            hydrationScore: { type: 'number' },
            verdict: { type: 'string' },
            tips: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: [
            'score',
            'workoutScore',
            'nutritionScore',
            'hydrationScore',
            'verdict',
            'tips',
          ],
        },
      },
    });

    const raw = (interaction.output_text ?? '').trim();
    const result = JSON.parse(raw) as {
      score: number;
      workoutScore: number;
      nutritionScore: number;
      hydrationScore: number;
      verdict: string;
      tips: string[];
    };

    const clamp10 = (n: number) =>
      Math.max(0, Math.min(10, Math.round(n * 10) / 10));

    const scoreVal = clamp10(result.score);
    const workoutScoreVal = clamp10(result.workoutScore);
    const nutritionScoreVal = clamp10(result.nutritionScore);
    const hydrationScoreVal = clamp10(result.hydrationScore);
    const tipsClean = (result.tips ?? []).slice(0, 3).map((t) => String(t).trim()).filter(Boolean);
    const evaluatedAt = new Date();

    await db
      .insert(dailyFitnessScores)
      .values({
        userId: user.id,
        date,
        score: scoreVal,
        workoutScore: workoutScoreVal,
        nutritionScore: nutritionScoreVal,
        hydrationScore: hydrationScoreVal,
        verdict: result.verdict.trim(),
        tips: tipsClean,
        compactContext,
        evaluatedAt,
      })
      .onConflictDoUpdate({
        target: [dailyFitnessScores.userId, dailyFitnessScores.date],
        set: {
          score: scoreVal,
          workoutScore: workoutScoreVal,
          nutritionScore: nutritionScoreVal,
          hydrationScore: hydrationScoreVal,
          verdict: result.verdict.trim(),
          tips: tipsClean,
          compactContext,
          evaluatedAt,
        },
      });

    res.json({
      score: {
        date,
        score: scoreVal,
        workoutScore: workoutScoreVal,
        nutritionScore: nutritionScoreVal,
        hydrationScore: hydrationScoreVal,
        verdict: result.verdict.trim(),
        tips: tipsClean,
        compactContext,
        evaluatedAt: evaluatedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('POST /api/ai/fitness-score failed:', error);
    res.status(500).json({ error: 'Unable to calculate fitness score right now. Please try again.' });
  }
});

app.get('/api/scores', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveUser(req);
    const rows = await db
      .select()
      .from(dailyFitnessScores)
      .where(eq(dailyFitnessScores.userId, user.id))
      .orderBy(desc(dailyFitnessScores.date))
      .limit(14);

    res.json({
      scores: rows.map((s) => ({
        date: s.date,
        score: s.score,
        workoutScore: s.workoutScore,
        nutritionScore: s.nutritionScore,
        hydrationScore: s.hydrationScore,
        verdict: s.verdict,
        tips: Array.isArray(s.tips) ? s.tips : [],
        compactContext: s.compactContext,
        evaluatedAt: s.evaluatedAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('GET /api/scores failed:', error);
    res.status(500).json({ error: 'Failed to load score history.' });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`PulseTrack server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start PulseTrack server:', err);
  process.exit(1);
});
