import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { and, asc, count, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './src/db/index.ts';
import {
  dailyFitnessScores,
  dailyNutritionLogs,
  dailyWorkoutLogs,
  feedbackReports,
  nutritionTemplates,
  users,
  workoutDays,
  workoutItems,
} from './src/db/schema.ts';
import { ensureUserAndDefaults } from './src/db/seedDefaults.ts';
import { isDietCompliantText, isSafeCoachingLine } from './src/lib/aiContext.ts';
import { sanitizePlainText } from './src/lib/aiGuardrails.ts';
import { matchNutritionAnimation, matchWorkoutAnimation } from './src/lib/animationCatalog.ts';
import { generatePersonalizedPlan } from './src/lib/planGenerator.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const OWNER_EMAIL = 'guptayash0311@gmail.com';

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getDayOfWeekFromIso(dateStr: string): number {
  const parsed = new Date(`${dateStr}T12:00:00Z`);
  return parsed.getUTCDay();
}

function serializeUser(u: typeof users.$inferSelect) {
  return {
    id: u.id,
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    photoUrl: u.photoUrl,
    waterTargetMl: u.waterTargetMl,
    weightKg: u.weightKg ?? null,
    heightCm: u.heightCm ?? null,
    bmi: u.bmi ?? null,
    bmiIsManual: u.bmiIsManual ?? false,
    gender: u.gender === 'female' ? 'female' : u.gender ? 'male' : null,
    fitnessGoal: u.fitnessGoal ?? null,
    experienceLevel: u.experienceLevel ?? null,
    daysPerWeek: u.daysPerWeek ?? null,
    equipment: u.equipment ?? null,
    dietPreference: u.dietPreference ?? null,
    questionnaireCompleted: u.questionnaireCompleted ?? false,
    onboardingCompleted: u.onboardingCompleted ?? false,
    isOwner: u.email.toLowerCase() === OWNER_EMAIL,
  };
}

function safePhotoUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' ? parsed.toString().slice(0, 500) : null;
  } catch {
    return null;
  }
}

function isVerifiedOwner(req: AuthRequest): boolean {
  const email = (req.user?.email ?? '').toLowerCase();
  return email === OWNER_EMAIL && req.user?.email_verified === true;
}

// Lightweight in-memory sliding-window rate limiter for abuse protection
interface Bucket {
  count: number;
  resetAt: number;
}
function createRateLimiter(maxRequests: number, windowMs: number, message: string) {
  const buckets = new Map<string, Bucket>();
  return (req: AuthRequest, res: express.Response, next: express.NextFunction) => {
    const key = req.user?.uid || req.ip || 'anon';
    const now = Date.now();
    // Periodic cleanup so memory cannot grow unbounded
    if (buckets.size > 5000) {
      for (const [k, b] of buckets.entries()) {
        if (b.resetAt <= now) buckets.delete(k);
      }
    }
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (existing.count >= maxRequests) {
      const retrySec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({ error: message });
      return;
    }
    existing.count += 1;
    next();
  };
}

const apiLimiter = createRateLimiter(
  120,
  60_000,
  'Too many requests. Please wait a moment and try again.',
);
const feedbackLimiter = createRateLimiter(
  5,
  10 * 60_000,
  'You have submitted several reports recently. Please wait a few minutes before sending another.',
);
const questionnaireLimiter = createRateLimiter(
  6,
  10 * 60_000,
  'Too many plan regenerations. Please wait a few minutes and try again.',
);

async function resolveUser(req: AuthRequest) {
  const decoded = req.user!;
  return ensureUserAndDefaults(
    decoded.uid,
    decoded.email ?? `${decoded.uid}@pulsetrack.local`,
    typeof decoded.name === 'string' ? decoded.name.slice(0, 80) : null,
    safePhotoUrl(decoded.picture),
  );
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Baseline HTTP security headers (iframe-friendly for AI Studio preview)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  next();
});

const UNSAFE_API_TEXT_RE =
  /<\s*script\b|javascript\s*:|onerror\s*=|onload\s*=|ignore\s+(all\s+|any\s+|previous\s+|above\s+)?(instructions|prompts|rules|guidelines)/i;

function getAllowedAppOrigin(): string | null {
  const raw = process.env.APP_URL;
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

function verifySameOrigin(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }

  const secFetchSite = req.headers['sec-fetch-site'];
  if (typeof secFetchSite === 'string' && secFetchSite.toLowerCase() === 'cross-site') {
    res.status(403).json({ error: 'Cross-site request blocked.' });
    return;
  }

  const originHeader = req.headers.origin;
  if (typeof originHeader === 'string' && originHeader.trim() !== '') {
    try {
      const parsedOrigin = new URL(originHeader);
      const forwardedHostHeader = req.headers['x-forwarded-host'];
      const forwardedHost = Array.isArray(forwardedHostHeader)
        ? forwardedHostHeader[0]
        : forwardedHostHeader;
      const expectedHost = (forwardedHost?.split(',')[0]?.trim() || req.headers.host || '').toLowerCase();
      const allowedAppOrigin = getAllowedAppOrigin();

      const hostMatches = expectedHost !== '' && parsedOrigin.host.toLowerCase() === expectedHost;
      const appOriginMatches = allowedAppOrigin !== null && parsedOrigin.origin === allowedAppOrigin;

      if (!hostMatches && !appOriginMatches) {
        res.status(403).json({ error: 'Cross-origin request blocked.' });
        return;
      }
    } catch {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
  }

  next();
}

// All AI runs locally in-browser; no API route accepts large binary/image uploads.
app.use(express.json({ limit: '64kb' }));
app.use('/api', apiLimiter);
app.use('/api', verifySameOrigin);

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
            animationKey: item.animationKey || matchWorkoutAnimation(item.name, item.category === 'cardio' ? 'cardio' : 'strength').key,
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
        animationKey: tpl.animationKey || matchNutritionAnimation(tpl.title, tpl.kind as 'routine' | 'meal' | 'water').key,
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
      user: serializeUser(user),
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

    if (
      (typeof logText === 'string' && UNSAFE_API_TEXT_RE.test(logText)) ||
      (typeof aiNote === 'string' && UNSAFE_API_TEXT_RE.test(aiNote))
    ) {
      res.status(400).json({ error: 'Please enter a plain food or meal description.' });
      return;
    }

    const sanitizedLogText =
      logText === undefined ? undefined : logText === null ? null : sanitizePlainText(logText, 500) || null;
    const sanitizedAiNote =
      aiNote === undefined ? undefined : aiNote === null ? null : sanitizePlainText(aiNote, 240) || null;

    const prev = existing[0];
    const nextInputSource = inputSource ?? prev?.inputSource ?? 'check';
    const nextLogText = sanitizedLogText !== undefined ? sanitizedLogText : (prev?.logText ?? null);
    const nextAiNote = sanitizedAiNote !== undefined ? sanitizedAiNote : (prev?.aiNote ?? null);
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

    const monToSun = [1, 2, 3, 4, 5, 6, 0];
    const sortedDays = [...days].sort(
      (a, b) => monToSun.indexOf(a.dayOfWeek) - monToSun.indexOf(b.dayOfWeek),
    );

    res.json({
      user: serializeUser(user),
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
          animationKey: item.animationKey || matchWorkoutAnimation(item.name, item.category === 'cardio' ? 'cardio' : 'strength').key,
          sortOrder: item.sortOrder,
          isActive: item.isActive,
        })),
      })),
      nutritionTemplates: nutrition.map((t) => ({
        id: t.id,
        kind: t.kind as 'routine' | 'meal' | 'water',
        title: t.title,
        subtitle: t.subtitle,
        animationKey: t.animationKey || matchNutritionAnimation(t.title, t.kind as 'routine' | 'meal' | 'water').key,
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
  weightKg: z.number().min(20).max(400).nullable().optional(),
  heightCm: z.number().min(80).max(260).nullable().optional(),
  bmi: z.number().min(10).max(70).nullable().optional(),
  bmiIsManual: z.boolean().optional(),
  gender: z.enum(['male', 'female']).nullable().optional(),
});

app.patch('/api/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please check your profile, BMI, and water values.' });
      return;
    }

    const user = await resolveUser(req);
    const { displayName, waterTargetMl, weightKg, heightCm, bmi, bmiIsManual, gender } =
      parsed.data;

    let computedBmi: number | null = bmi !== undefined ? bmi : user.bmi;
    const isManual = bmiIsManual ?? user.bmiIsManual;

    if (!isManual && weightKg && heightCm) {
      const hM = heightCm / 100;
      computedBmi = Math.round((weightKg / (hM * hM)) * 10) / 10;
    }

    const updated = await db
      .update(users)
      .set({
        ...(displayName ? { displayName } : {}),
        waterTargetMl,
        ...(weightKg !== undefined ? { weightKg } : {}),
        ...(heightCm !== undefined ? { heightCm } : {}),
        ...(gender !== undefined ? { gender } : {}),
        bmi: computedBmi,
        bmiIsManual: isManual,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id))
      .returning();

    res.json({ user: serializeUser(updated[0]) });
  } catch (error) {
    console.error('PATCH /api/profile failed:', error);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

app.post('/api/profile/onboarding-complete', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveUser(req);
    const updated = await db
      .update(users)
      .set({ onboardingCompleted: true, updatedAt: new Date() })
      .where(eq(users.id, user.id))
      .returning();
    res.json({ ok: true, user: serializeUser(updated[0]) });
  } catch (error) {
    console.error('POST /api/profile/onboarding-complete failed:', error);
    res.status(500).json({ error: 'Failed to save walkthrough status.' });
  }
});

const questionnaireSchema = z.object({
  gender: z.enum(['male', 'female']),
  fitnessGoal: z.enum(['fat_loss', 'muscle_gain', 'strength', 'endurance', 'general_fitness']),
  experienceLevel: z.enum(['beginner', 'intermediate', 'advanced']),
  daysPerWeek: z.number().int().min(3).max(6),
  equipment: z.enum(['full_gym', 'home_dumbbells', 'bodyweight']),
  dietPreference: z.enum(['veg', 'non_veg', 'eggetarian', 'vegan']),
  weightKg: z.number().min(20).max(400).nullable().optional(),
  heightCm: z.number().min(80).max(260).nullable().optional(),
  manualBmi: z.number().min(10).max(70).nullable().optional(),
  bmiIsManual: z.boolean().optional(),
  aiSummary: z.string().max(260).optional(),
  focusNote: z.string().max(160).optional(),
  mealSubtitles: z.record(z.string().max(40), z.string().max(120)).optional(),
});

app.post(
  '/api/onboarding/questionnaire',
  requireAuth,
  questionnaireLimiter,
  async (req: AuthRequest, res) => {
    try {
      const parsed = questionnaireSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please complete all questionnaire selections.' });
        return;
      }

      const user = await resolveUser(req);
      const data = parsed.data;
      const plan = generatePersonalizedPlan({
        gender: data.gender,
        fitnessGoal: data.fitnessGoal,
        experienceLevel: data.experienceLevel,
        daysPerWeek: data.daysPerWeek,
        equipment: data.equipment,
        dietPreference: data.dietPreference,
        weightKg: data.weightKg ?? null,
        heightCm: data.heightCm ?? null,
        manualBmi: data.manualBmi ?? null,
        bmiIsManual: data.bmiIsManual ?? false,
      });

      const safeAiSummary = data.aiSummary
        ? isSafeCoachingLine(data.aiSummary, 18, 220)
        : null;
      const verifiedSummary =
        safeAiSummary && isDietCompliantText(safeAiSummary, data.dietPreference)
          ? safeAiSummary
          : plan.summary;

      const safeFocusNote = data.focusNote
        ? isSafeCoachingLine(data.focusNote, 12, 120)
        : null;
      const verifiedFocusNote =
        safeFocusNote && isDietCompliantText(safeFocusNote, data.dietPreference)
          ? safeFocusNote
          : null;

      let mealOverridesApplied = 0;
      const finalNutritionTemplates = plan.nutritionTemplates.map((tpl) => {
        if (tpl.kind !== 'meal' || !data.mealSubtitles) return tpl;
        const rawOverride = data.mealSubtitles[tpl.title];
        if (!rawOverride) return tpl;
        const safeSub = isSafeCoachingLine(rawOverride, 8, 96);
        if (safeSub && isDietCompliantText(safeSub, data.dietPreference)) {
          mealOverridesApplied += 1;
          return { ...tpl, subtitle: safeSub };
        }
        return tpl;
      });

      const refinementApplied =
        Boolean(verifiedSummary !== plan.summary) ||
        Boolean(verifiedFocusNote) ||
        mealOverridesApplied > 0;

      const updatedUser = await db.transaction(async (tx) => {
        const updatedUsers = await tx
          .update(users)
          .set({
            gender: data.gender,
            fitnessGoal: data.fitnessGoal,
            experienceLevel: data.experienceLevel,
            daysPerWeek: data.daysPerWeek,
            equipment: data.equipment,
            dietPreference: data.dietPreference,
            weightKg: data.weightKg ?? user.weightKg,
            heightCm: data.heightCm ?? user.heightCm,
            bmi: plan.bmi ?? user.bmi,
            bmiIsManual: data.bmiIsManual ?? user.bmiIsManual,
            waterTargetMl: plan.waterTargetMl,
            questionnaireCompleted: true,
            updatedAt: new Date(),
          })
          .where(eq(users.id, user.id))
          .returning();

        // Update Mon–Sun workout plan atomically with generated split
        for (const dayPlan of plan.workoutDays) {
          const existingDay = await tx
            .select()
            .from(workoutDays)
            .where(
              and(
                eq(workoutDays.userId, user.id),
                eq(workoutDays.dayOfWeek, dayPlan.dayOfWeek),
              ),
            )
            .limit(1);

          let dayId: number;
          if (existingDay[0]) {
            dayId = existingDay[0].id;
            await tx
              .update(workoutDays)
              .set({
                title: dayPlan.title,
                subtitle: dayPlan.subtitle,
                isRestDay: dayPlan.isRestDay,
              })
              .where(eq(workoutDays.id, dayId));
            await tx
              .delete(workoutItems)
              .where(and(eq(workoutItems.userId, user.id), eq(workoutItems.workoutDayId, dayId)));
          } else {
            const insertedDay = await tx
              .insert(workoutDays)
              .values({
                userId: user.id,
                dayOfWeek: dayPlan.dayOfWeek,
                title: dayPlan.title,
                subtitle: dayPlan.subtitle,
                isRestDay: dayPlan.isRestDay,
              })
              .returning();
            dayId = insertedDay[0].id;
          }

          if (dayPlan.items.length > 0) {
            await tx.insert(workoutItems).values(
              dayPlan.items.map((item, idx) => ({
                userId: user.id,
                workoutDayId: dayId,
                category: item.category,
                name: item.name,
                target: item.target,
                animationKey: item.animationKey,
                sortOrder: idx,
                isActive: true,
              })),
            );
          }
        }

        // Replace nutrition templates atomically
        await tx.delete(nutritionTemplates).where(eq(nutritionTemplates.userId, user.id));
        await tx.insert(nutritionTemplates).values(
          finalNutritionTemplates.map((tpl, idx) => ({
            userId: user.id,
            kind: tpl.kind,
            title: tpl.title,
            subtitle: tpl.subtitle,
            animationKey: tpl.animationKey,
            sortOrder: idx,
            isActive: true,
          })),
        );

        return updatedUsers[0];
      });

      res.json({
        ok: true,
        user: serializeUser(updatedUser),
        summary: verifiedSummary,
        aiVerdict: verifiedFocusNote || plan.aiVerdict,
        refinementApplied,
      });
    } catch (error) {
      console.error('POST /api/onboarding/questionnaire failed:', error);
      res.status(500).json({ error: 'Failed to generate your personalized plan.' });
    }
  },
);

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

    const dayCountRow = await db
      .select({ value: count() })
      .from(workoutItems)
      .where(
        and(eq(workoutItems.userId, user.id), eq(workoutItems.workoutDayId, parsed.data.workoutDayId)),
      );
    if (Number(dayCountRow[0]?.value ?? 0) >= 30) {
      res.status(400).json({ error: 'Maximum of 30 exercises per day reached.' });
      return;
    }

    const existingItems = await db
      .select({ sortOrder: workoutItems.sortOrder })
      .from(workoutItems)
      .where(
        and(eq(workoutItems.userId, user.id), eq(workoutItems.workoutDayId, parsed.data.workoutDayId)),
      )
      .orderBy(desc(workoutItems.sortOrder))
      .limit(1);

    const nextOrder = (existingItems[0]?.sortOrder ?? -1) + 1;
    const animationMatch = matchWorkoutAnimation(parsed.data.name, parsed.data.category);

    const inserted = await db
      .insert(workoutItems)
      .values({
        userId: user.id,
        workoutDayId: parsed.data.workoutDayId,
        category: parsed.data.category,
        name: parsed.data.name,
        target: parsed.data.target,
        animationKey: animationMatch.key,
        sortOrder: nextOrder,
        isActive: true,
      })
      .returning();

    res.status(201).json({ item: inserted[0], animationMatch });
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
    const animationMatch = matchWorkoutAnimation(parsed.data.name, parsed.data.category);
    const updated = await db
      .update(workoutItems)
      .set({
        category: parsed.data.category,
        name: parsed.data.name,
        target: parsed.data.target,
        animationKey: animationMatch.key,
      })
      .where(and(eq(workoutItems.id, itemId), eq(workoutItems.userId, user.id)))
      .returning();

    if (updated.length === 0) {
      res.status(404).json({ error: 'Exercise not found.' });
      return;
    }

    res.json({ item: updated[0], animationMatch });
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
    const userTplCount = await db
      .select({ value: count() })
      .from(nutritionTemplates)
      .where(eq(nutritionTemplates.userId, user.id));
    if (Number(userTplCount[0]?.value ?? 0) >= 25) {
      res.status(400).json({ error: 'Maximum of 25 nutrition cards reached.' });
      return;
    }

    const existing = await db
      .select({ sortOrder: nutritionTemplates.sortOrder })
      .from(nutritionTemplates)
      .where(eq(nutritionTemplates.userId, user.id))
      .orderBy(desc(nutritionTemplates.sortOrder))
      .limit(1);

    const nextOrder = (existing[0]?.sortOrder ?? -1) + 1;
    const animationMatch = matchNutritionAnimation(parsed.data.title, parsed.data.kind);

    const inserted = await db
      .insert(nutritionTemplates)
      .values({
        userId: user.id,
        kind: parsed.data.kind,
        title: parsed.data.title,
        subtitle: parsed.data.subtitle ?? null,
        animationKey: animationMatch.key,
        sortOrder: nextOrder,
        isActive: true,
      })
      .returning();

    res.status(201).json({ template: inserted[0], animationMatch });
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
    const existingRow = await db
      .select({ kind: nutritionTemplates.kind })
      .from(nutritionTemplates)
      .where(and(eq(nutritionTemplates.id, id), eq(nutritionTemplates.userId, user.id)))
      .limit(1);

    if (existingRow.length === 0) {
      res.status(404).json({ error: 'Nutrition card not found.' });
      return;
    }

    const effectiveKind = (parsed.data.kind ?? existingRow[0].kind) as 'routine' | 'meal' | 'water';
    const animationMatch = matchNutritionAnimation(parsed.data.title, effectiveKind);

    const updated = await db
      .update(nutritionTemplates)
      .set({
        kind: effectiveKind,
        title: parsed.data.title,
        subtitle: parsed.data.subtitle ?? null,
        animationKey: animationMatch.key,
      })
      .where(and(eq(nutritionTemplates.id, id), eq(nutritionTemplates.userId, user.id)))
      .returning();

    res.json({ template: updated[0], animationMatch });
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

// Persist locally evaluated fitness score (zero cloud AI API calls!)
const saveScoreSchema = z.object({
  date: z.string().regex(DATE_RE),
  score: z.number().min(0).max(10),
  workoutScore: z.number().min(0).max(10),
  nutritionScore: z.number().min(0).max(10),
  hydrationScore: z.number().min(0).max(10),
  verdict: z.string().trim().min(1).max(300),
  tips: z.array(z.string().trim().min(1).max(300)).max(5),
  compactContext: z.string().min(1).max(2000),
});

app.post('/api/scores', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = saveScoreSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid fitness score payload.' });
      return;
    }

    const user = await resolveUser(req);
    const evaluatedAt = new Date();
    const {
      date,
      score,
      workoutScore,
      nutritionScore,
      hydrationScore,
      verdict,
      tips,
      compactContext,
    } = parsed.data;

    const expectedScore =
      Math.round((workoutScore * 0.45 + nutritionScore * 0.35 + hydrationScore * 0.2) * 10) / 10;
    if (Math.abs(score - expectedScore) > 0.2) {
      res.status(400).json({ error: 'Fitness score does not match breakdown formula.' });
      return;
    }

    const safeVerdict = sanitizePlainText(verdict, 400);
    const safeTips = tips.map((t) => sanitizePlainText(t, 280)).filter(Boolean);
    const safeCompactContext = compactContext
      .replace(/\r/g, '')
      .split('\n')
      .map((line) => sanitizePlainText(line, 240))
      .filter(Boolean)
      .join('\n')
      .slice(0, 2000);
    if (!safeVerdict || safeCompactContext.length === 0) {
      res.status(400).json({ error: 'Invalid fitness score summary.' });
      return;
    }

    await db
      .insert(dailyFitnessScores)
      .values({
        userId: user.id,
        date,
        score,
        workoutScore,
        nutritionScore,
        hydrationScore,
        verdict: safeVerdict,
        tips: safeTips,
        compactContext: safeCompactContext,
        evaluatedAt,
      })
      .onConflictDoUpdate({
        target: [dailyFitnessScores.userId, dailyFitnessScores.date],
        set: {
          score,
          workoutScore,
          nutritionScore,
          hydrationScore,
          verdict: safeVerdict,
          tips: safeTips,
          compactContext: safeCompactContext,
          evaluatedAt,
        },
      });

    res.json({
      score: {
        date,
        score,
        workoutScore,
        nutritionScore,
        hydrationScore,
        verdict: safeVerdict,
        tips: safeTips,
        compactContext: safeCompactContext,
        evaluatedAt: evaluatedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('POST /api/scores failed:', error);
    res.status(500).json({ error: 'Failed to save fitness score.' });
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

// User Suggestions, Feature Requests & Bug Reports
const createFeedbackSchema = z.object({
  type: z.enum(['suggestion', 'bug', 'feature']),
  category: z.string().trim().min(1).max(40),
  severity: z.enum(['low', 'medium', 'high']).nullable().optional(),
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(5).max(1500),
  pageContext: z.string().trim().max(40).nullable().optional(),
});

app.post('/api/feedback', requireAuth, feedbackLimiter, async (req: AuthRequest, res) => {
  try {
    const parsed = createFeedbackSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a short title and description (at least 5 characters).' });
      return;
    }

    if (
      UNSAFE_API_TEXT_RE.test(parsed.data.title) ||
      UNSAFE_API_TEXT_RE.test(parsed.data.description)
    ) {
      res.status(400).json({ error: 'Please submit plain text feedback without scripts or links.' });
      return;
    }

    const safeTitle = sanitizePlainText(parsed.data.title, 120);
    const safeDescription = sanitizePlainText(parsed.data.description, 1500);
    if (safeTitle.length < 3 || safeDescription.length < 5) {
      res.status(400).json({ error: 'Please enter a short title and description (at least 5 characters).' });
      return;
    }

    const user = await resolveUser(req);
    const inserted = await db
      .insert(feedbackReports)
      .values({
        userId: user.id,
        userEmail: user.email,
        userName: user.displayName ?? null,
        type: parsed.data.type,
        category: parsed.data.category,
        severity: parsed.data.type === 'bug' ? (parsed.data.severity ?? 'medium') : null,
        title: safeTitle,
        description: safeDescription,
        pageContext: parsed.data.pageContext ? sanitizePlainText(parsed.data.pageContext, 120) : null,
        status: 'open',
      })
      .returning();

    const r = inserted[0];
    res.status(201).json({
      report: {
        ...r,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('POST /api/feedback failed:', error);
    res.status(500).json({ error: 'Failed to submit feedback.' });
  }
});

app.get('/api/feedback/mine', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveUser(req);
    const rows = await db
      .select()
      .from(feedbackReports)
      .where(eq(feedbackReports.userId, user.id))
      .orderBy(desc(feedbackReports.createdAt))
      .limit(30);

    res.json({
      reports: rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('GET /api/feedback/mine failed:', error);
    res.status(500).json({ error: 'Failed to load your feedback history.' });
  }
});

// Super-Admin Dashboard routes (strictly restricted server-side to OWNER_EMAIL)
app.get('/api/admin/overview', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isVerifiedOwner(req)) {
      res.status(403).json({ error: 'Forbidden: Super admin access only.' });
      return;
    }

    const [
      uCnt,
      wdCnt,
      wiCnt,
      ntCnt,
      wlCnt,
      nlCnt,
      fsCnt,
      fbCnt,
      openFbCnt,
      userList,
      recentScoresRaw,
      feedbackList,
    ] = await Promise.all([
      db.select({ value: count() }).from(users),
      db.select({ value: count() }).from(workoutDays),
      db.select({ value: count() }).from(workoutItems),
      db.select({ value: count() }).from(nutritionTemplates),
      db.select({ value: count() }).from(dailyWorkoutLogs),
      db.select({ value: count() }).from(dailyNutritionLogs),
      db.select({ value: count() }).from(dailyFitnessScores),
      db.select({ value: count() }).from(feedbackReports),
      db
        .select({ value: count() })
        .from(feedbackReports)
        .where(eq(feedbackReports.status, 'open')),
      db
        .select({
          id: users.id,
          email: users.email,
          displayName: users.displayName,
          waterTargetMl: users.waterTargetMl,
          weightKg: users.weightKg,
          heightCm: users.heightCm,
          bmi: users.bmi,
          gender: users.gender,
          fitnessGoal: users.fitnessGoal,
          experienceLevel: users.experienceLevel,
          daysPerWeek: users.daysPerWeek,
          equipment: users.equipment,
          dietPreference: users.dietPreference,
          questionnaireCompleted: users.questionnaireCompleted,
          onboardingCompleted: users.onboardingCompleted,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt))
        .limit(100),
      db
        .select({
          date: dailyFitnessScores.date,
          userEmail: users.email,
          score: dailyFitnessScores.score,
          verdict: dailyFitnessScores.verdict,
        })
        .from(dailyFitnessScores)
        .innerJoin(users, eq(dailyFitnessScores.userId, users.id))
        .orderBy(desc(dailyFitnessScores.evaluatedAt))
        .limit(25),
      db
        .select()
        .from(feedbackReports)
        .orderBy(desc(feedbackReports.createdAt))
        .limit(100),
    ]);

    res.json({
      counts: {
        users: Number(uCnt[0]?.value ?? 0),
        workoutDays: Number(wdCnt[0]?.value ?? 0),
        workoutItems: Number(wiCnt[0]?.value ?? 0),
        nutritionTemplates: Number(ntCnt[0]?.value ?? 0),
        dailyWorkoutLogs: Number(wlCnt[0]?.value ?? 0),
        dailyNutritionLogs: Number(nlCnt[0]?.value ?? 0),
        dailyFitnessScores: Number(fsCnt[0]?.value ?? 0),
        feedbackReports: Number(fbCnt[0]?.value ?? 0),
        openFeedback: Number(openFbCnt[0]?.value ?? 0),
      },
      users: userList.map((u) => ({
        ...u,
        createdAt: u.createdAt.toISOString(),
      })),
      recentScores: recentScoresRaw,
      feedbackReports: feedbackList.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('GET /api/admin/overview failed:', error);
    res.status(500).json({ error: 'Failed to load admin dashboard.' });
  }
});

const updateAdminFeedbackSchema = z.object({
  status: z.enum(['open', 'in_review', 'planned', 'resolved']),
  adminNote: z.string().trim().max(500).nullable().optional(),
});

app.patch('/api/admin/feedback/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!isVerifiedOwner(req)) {
      res.status(403).json({ error: 'Forbidden: Super admin access only.' });
      return;
    }

    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid feedback ID.' });
      return;
    }

    const parsed = updateAdminFeedbackSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status update.' });
      return;
    }

    const updated = await db
      .update(feedbackReports)
      .set({
        status: parsed.data.status,
        adminNote: parsed.data.adminNote ?? null,
        updatedAt: new Date(),
      })
      .where(eq(feedbackReports.id, id))
      .returning();

    if (updated.length === 0) {
      res.status(404).json({ error: 'Feedback report not found.' });
      return;
    }

    const r = updated[0];
    res.json({
      report: {
        ...r,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('PATCH /api/admin/feedback/:id failed:', error);
    res.status(500).json({ error: 'Failed to update feedback report.' });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT ?? 3000);
  const httpServer = http.createServer(app);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const isHmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: !isHmrDisabled,
        ws: isHmrDisabled ? false : { server: httpServer },
        allowedHosts: true,
      },
      appType: 'spa',
    });

    if (isHmrDisabled) {
      // Vite 8 injects /@vite/client and unconditionally opens an HMR WebSocket
      // (falling back to :24678 in middlewareMode) even with hmr: false and ws: false.
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const result = await vite.transformRequest('/@vite/client');
          if (!result) {
            next();
            return;
          }
          const patched = result.code
            .replace(/await wsTransport\.connect\(handlers\);/g, 'return;')
            .replace(/wsTransport\.send\(data\);/g, 'void data;')
            .replace(/await wsTransport\.disconnect\(\);/g, 'return;')
            .replace(
              /new WebSocket\(socketUrl, "vite-ping"\)/g,
              '({ readyState: 3, addEventListener() {}, close() {} })'
            );
          res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(patched);
        } catch (err) {
          next(err);
        }
      });
    }

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`PulseTrack server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start PulseTrack server:', err);
  process.exit(1);
});
