import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { nutritionTemplates, users, workoutDays, workoutItems } from './schema.ts';
import { matchNutritionAnimation, matchWorkoutAnimation } from '../lib/animationCatalog.ts';

interface DefaultItem {
  category: 'strength' | 'cardio';
  name: string;
  target: string;
}

interface DefaultDay {
  dayOfWeek: number;
  title: string;
  subtitle: string;
  isRestDay: boolean;
  items: DefaultItem[];
}

export const DEFAULT_WEEKLY_PLAN: DefaultDay[] = [
  {
    dayOfWeek: 1, // Monday
    title: 'Chest & Triceps',
    subtitle: 'Push strength & conditioning',
    isRestDay: false,
    items: [
      { category: 'strength', name: 'Barbell Press', target: '4 × 8 reps' },
      { category: 'strength', name: 'Flat Bench Press', target: '4 × 10 reps' },
      { category: 'strength', name: 'Incline Chest Press', target: '3 × 10 reps' },
      { category: 'strength', name: 'Reverse Incline Chest Press', target: '3 × 10 reps' },
      { category: 'strength', name: 'Chest Fly', target: '3 × 12 reps' },
      { category: 'strength', name: 'Tricep Rope Pushdowns', target: '3 × 12 reps' },
      { category: 'strength', name: 'Overhead Tricep Extension', target: '3 × 12 reps' },
      { category: 'cardio', name: 'Treadmill Run', target: '20 min · incline 4%' },
      { category: 'cardio', name: 'Jumping Jacks', target: '3 × 45 sec' },
      { category: 'cardio', name: 'Burpees', target: '3 × 12 reps' },
      { category: 'cardio', name: 'Front Leg Raises', target: '3 × 15 reps' },
    ],
  },
  {
    dayOfWeek: 2, // Tuesday
    title: 'Back & Biceps',
    subtitle: 'Pull strength & core cardio',
    isRestDay: false,
    items: [
      { category: 'strength', name: 'Lat Pulldown', target: '4 × 10 reps' },
      { category: 'strength', name: 'Seated Cable Row', target: '4 × 10 reps' },
      { category: 'strength', name: 'Barbell Bent-Over Row', target: '3 × 8 reps' },
      { category: 'strength', name: 'Face Pulls', target: '3 × 15 reps' },
      { category: 'strength', name: 'Dumbbell Hammer Curls', target: '3 × 12 reps' },
      { category: 'strength', name: 'EZ-Bar Bicep Curls', target: '3 × 10 reps' },
      { category: 'cardio', name: 'Incline Treadmill Walk', target: '20 min · 10% incline' },
      { category: 'cardio', name: 'Mountain Climbers', target: '3 × 40 sec' },
      { category: 'cardio', name: 'Hanging Knee Raises', target: '3 × 12 reps' },
    ],
  },
  {
    dayOfWeek: 3, // Wednesday
    title: 'Legs & Core',
    subtitle: 'Lower body power & stamina',
    isRestDay: false,
    items: [
      { category: 'strength', name: 'Barbell Back Squat', target: '4 × 8 reps' },
      { category: 'strength', name: 'Romanian Deadlift', target: '3 × 10 reps' },
      { category: 'strength', name: 'Leg Press', target: '3 × 12 reps' },
      { category: 'strength', name: 'Walking Lunges', target: '3 × 12 each leg' },
      { category: 'strength', name: 'Standing Calf Raises', target: '4 × 15 reps' },
      { category: 'cardio', name: 'Stationary Bike Sprints', target: '15 min intervals' },
      { category: 'cardio', name: 'Jump Squats', target: '3 × 15 reps' },
      { category: 'cardio', name: 'Plank Hold', target: '3 × 60 sec' },
    ],
  },
  {
    dayOfWeek: 4, // Thursday
    title: 'Shoulders & Abs',
    subtitle: 'Overhead stability & conditioning',
    isRestDay: false,
    items: [
      { category: 'strength', name: 'Overhead Dumbbell Press', target: '4 × 10 reps' },
      { category: 'strength', name: 'Lateral Raises', target: '4 × 15 reps' },
      { category: 'strength', name: 'Rear Delt Fly', target: '3 × 15 reps' },
      { category: 'strength', name: 'Barbell Shrugs', target: '3 × 12 reps' },
      { category: 'strength', name: 'Cable Woodchoppers', target: '3 × 12 each side' },
      { category: 'cardio', name: 'Rowing Machine', target: '15 min steady pace' },
      { category: 'cardio', name: 'High Knees', target: '3 × 40 sec' },
      { category: 'cardio', name: 'Russian Twists', target: '3 × 20 reps' },
    ],
  },
  {
    dayOfWeek: 5, // Friday
    title: 'Upper Body Circuit',
    subtitle: 'Balanced hypertrophy & cardio',
    isRestDay: false,
    items: [
      { category: 'strength', name: 'Incline Dumbbell Press', target: '4 × 10 reps' },
      { category: 'strength', name: 'Pull-Ups (Assisted or BW)', target: '3 × 8 reps' },
      { category: 'strength', name: 'Dips', target: '3 × 10 reps' },
      { category: 'strength', name: 'Cable Chest Crossovers', target: '3 × 12 reps' },
      { category: 'strength', name: 'Alternating Bicep Curls', target: '3 × 12 reps' },
      { category: 'cardio', name: 'Treadmill Tempo Run', target: '20 min · moderate' },
      { category: 'cardio', name: 'Burpees', target: '3 × 10 reps' },
      { category: 'cardio', name: 'Jumping Jacks', target: '3 × 60 sec' },
    ],
  },
  {
    dayOfWeek: 6, // Saturday
    title: 'Conditioning & Mobility',
    subtitle: 'Endurance, core & recovery',
    isRestDay: false,
    items: [
      { category: 'strength', name: 'Kettlebell Swings', target: '4 × 15 reps' },
      { category: 'strength', name: 'Goblet Squats', target: '3 × 12 reps' },
      { category: 'strength', name: 'Push-Ups', target: '3 × 20 reps' },
      { category: 'cardio', name: 'Outdoor Run or Treadmill', target: '30 min Zone 2' },
      { category: 'cardio', name: 'Front Leg Raises', target: '3 × 15 reps' },
      { category: 'cardio', name: 'Full-Body Stretch Flow', target: '10 min cooldown' },
    ],
  },
  {
    dayOfWeek: 0, // Sunday
    title: 'Active Recovery',
    subtitle: 'Rest, walk & reset for Monday',
    isRestDay: true,
    items: [
      { category: 'cardio', name: 'Easy Outdoor Walk', target: '30–40 min' },
      { category: 'cardio', name: 'Mobility & Foam Rolling', target: '15 min' },
    ],
  },
];

export const DEFAULT_NUTRITION_TEMPLATES: Array<{
  kind: 'routine' | 'meal' | 'water';
  title: string;
  subtitle: string;
}> = [
  {
    kind: 'routine',
    title: 'High Protein Oats',
    subtitle: 'Morning routine · oats, whey, berries & seeds',
  },
  {
    kind: 'meal',
    title: 'Breakfast',
    subtitle: 'Log via photo, voice note, or text',
  },
  {
    kind: 'meal',
    title: 'Lunch',
    subtitle: 'Log via photo, voice note, or text',
  },
  {
    kind: 'meal',
    title: 'Snacks',
    subtitle: 'Mid-day or post-workout fuel',
  },
  {
    kind: 'meal',
    title: 'Dinner',
    subtitle: 'Log via photo, voice note, or text',
  },
  {
    kind: 'water',
    title: 'Daily Water Intake',
    subtitle: 'Tap throughout the day to hit your goal',
  },
];

export async function ensureUserAndDefaults(
  uid: string,
  email: string,
  displayName?: string | null,
  photoUrl?: string | null,
) {
  try {
    const upserted = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName ?? null,
        photoUrl: photoUrl ?? null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          ...(displayName ? { displayName } : {}),
          ...(photoUrl ? { photoUrl } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();

    const user = upserted[0];

    const existingDays = await db
      .select({ id: workoutDays.id })
      .from(workoutDays)
      .where(eq(workoutDays.userId, user.id))
      .limit(1);

    if (existingDays.length === 0) {
      for (const day of DEFAULT_WEEKLY_PLAN) {
        const insertedDay = await db
          .insert(workoutDays)
          .values({
            userId: user.id,
            dayOfWeek: day.dayOfWeek,
            title: day.title,
            subtitle: day.subtitle,
            isRestDay: day.isRestDay,
          })
          .onConflictDoNothing()
          .returning();

        const dayRow = insertedDay[0];
        if (dayRow && day.items.length > 0) {
          await db.insert(workoutItems).values(
            day.items.map((item, idx) => ({
              userId: user.id,
              workoutDayId: dayRow.id,
              category: item.category,
              name: item.name,
              target: item.target,
              animationKey: matchWorkoutAnimation(item.name, item.category).key,
              sortOrder: idx,
              isActive: true,
            })),
          );
        }
      }
    }

    const existingNutrition = await db
      .select({ id: nutritionTemplates.id })
      .from(nutritionTemplates)
      .where(eq(nutritionTemplates.userId, user.id))
      .limit(1);

    if (existingNutrition.length === 0) {
      await db.insert(nutritionTemplates).values(
        DEFAULT_NUTRITION_TEMPLATES.map((tpl, idx) => ({
          userId: user.id,
          kind: tpl.kind,
          title: tpl.title,
          subtitle: tpl.subtitle,
          animationKey: matchNutritionAnimation(tpl.title, tpl.kind).key,
          sortOrder: idx,
          isActive: true,
        })),
      );
    }

    return user;
  } catch (error) {
    console.error('Database user upsert/seed failed:', error);
    throw new Error('Database initialization failed. Please try again later.', {
      cause: error,
    });
  }
}
