import type {
  FitnessScoreDTO,
  NutritionItemDTO,
  UserProfile,
  WorkoutDayDTO,
} from '../shared/types.ts';
import { getBmiCategory } from './nutritionEstimator.ts';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function evaluateDailyScoreLocally(params: {
  date: string;
  dayOfWeek: number;
  user: UserProfile;
  workoutDay: WorkoutDayDTO | null;
  nutritionItems: NutritionItemDTO[];
}): FitnessScoreDTO {
  const { date, dayOfWeek, user, workoutDay, nutritionItems } = params;
  const items = workoutDay?.items ?? [];
  const strength = items.filter((i) => i.category === 'strength');
  const cardio = items.filter((i) => i.category === 'cardio');

  const strengthDone = strength.filter((i) => i.completed).map((i) => i.name);
  const strengthMissed = strength.filter((i) => !i.completed).map((i) => i.name);
  const cardioDone = cardio.filter((i) => i.completed).map((i) => i.name);
  const cardioMissed = cardio.filter((i) => !i.completed).map((i) => i.name);

  // 1. Workout score (0 - 10)
  let workoutScore = 0;
  if (items.length === 0) {
    workoutScore = workoutDay?.isRestDay ? 9.0 : 5.0;
  } else {
    const doneRatio =
      (strengthDone.length + cardioDone.length) / Math.max(1, items.length);
    if (workoutDay?.isRestDay) {
      workoutScore = 7.5 + doneRatio * 2.5;
    } else {
      workoutScore = doneRatio * 10;
    }
  }

  // 2. Nutrition score (0 - 10)
  const routines = nutritionItems.filter((i) => i.kind === 'routine');
  const meals = nutritionItems.filter((i) => i.kind === 'meal');
  const waterCards = nutritionItems.filter((i) => i.kind === 'water');

  const routinesDone = routines.filter((i) => i.completed).map((i) => i.title);
  const routinesMissed = routines.filter((i) => !i.completed).map((i) => i.title);
  const mealsDone = meals.filter((i) => i.completed);
  const mealsMissed = meals.filter((i) => !i.completed).map((i) => i.title);

  const nonWaterTotal = routines.length + meals.length;
  const nonWaterDone = routinesDone.length + mealsDone.length;
  let nutritionScore = 0;
  if (nonWaterTotal > 0) {
    const completionRatio = nonWaterDone / nonWaterTotal;
    // Small detail bonus if meals actually have descriptive text logged
    const detailedMeals = mealsDone.filter((m) => (m.logText ?? '').trim().length >= 6).length;
    const detailBonus = meals.length > 0 ? (detailedMeals / meals.length) * 1.2 : 0;
    nutritionScore = Math.min(10, completionRatio * 8.8 + detailBonus);
  } else {
    nutritionScore = 5.0;
  }

  // 3. Hydration score (0 - 10)
  const totalWaterMl = waterCards.reduce((sum, w) => sum + (w.waterMl || 0), 0);
  const waterRatio = user.waterTargetMl > 0 ? totalWaterMl / user.waterTargetMl : 0;
  const hydrationScore = Math.min(10, waterRatio * 10);

  // Weighted total: Training 45%, Nutrition 35%, Hydration 20%
  const rawTotal =
    workoutScore * 0.45 + nutritionScore * 0.35 + hydrationScore * 0.2;

  const round1 = (n: number) => Math.max(0, Math.min(10, Math.round(n * 10) / 10));
  const score = round1(rawTotal);
  const wScore = round1(workoutScore);
  const nScore = round1(nutritionScore);
  const hScore = round1(hydrationScore);

  // Personalized verdict & next-day tips (BMI-aware)
  const tips: string[] = [];
  if (strengthMissed.length > 0) {
    tips.push(
      `Finish your strength block next time—${strengthMissed.slice(0, 2).join(' and ')} were left unchecked.`,
    );
  } else if (cardioMissed.length > 0) {
    tips.push(
      `Solid lifting session—wrap it up with ${cardioMissed[0]} to boost recovery and stamina.`,
    );
  }

  if (mealsMissed.length > 0) {
    tips.push(
      `Log ${mealsMissed.slice(0, 2).join(' and ')} by voice or photo so protein and calories stay visible.`,
    );
  } else if (routinesMissed.length > 0) {
    tips.push(
      `Check off ${routinesMissed[0]} early to keep your daily baseline consistent.`,
    );
  }

  if (waterRatio < 0.85) {
    const remainingL = ((user.waterTargetMl - totalWaterMl) / 1000).toFixed(1);
    tips.push(
      `Add ${remainingL} L more water across two spaced refills to hit your ${(user.waterTargetMl / 1000).toFixed(1)} L goal.`,
    );
  }

  if (user.bmi) {
    const cat = getBmiCategory(user.bmi);
    if (user.bmi < 18.5) {
      tips.push(
        `With a BMI of ${user.bmi.toFixed(1)} (${cat}), aim for a calorie-dense protein snack after training.`,
      );
    } else if (user.bmi >= 25) {
      tips.push(
        `With a BMI of ${user.bmi.toFixed(1)} (${cat}), prioritize lean protein, steady cardio, and hitting water targets.`,
      );
    } else if (tips.length < 3) {
      tips.push(
        `BMI ${user.bmi.toFixed(1)} (${cat}) is well positioned—focus on progressive overload and steady sleep.`,
      );
    }
  }

  if (tips.length === 0) {
    tips.push('Strong consistency across training, nutrition, and hydration—repeat the rhythm tomorrow.');
    tips.push('Consider adding one extra rep or slight incline bump on your next key lift.');
  }

  let verdict = 'Getting started—log a workout card or meal to build momentum.';
  if (score >= 9.0) {
    verdict = 'Outstanding discipline across training, meals, and hydration today.';
  } else if (score >= 7.5) {
    verdict = 'Strong, balanced day with solid follow-through on your core habits.';
  } else if (score >= 5.5) {
    verdict = 'Decent progress today—closing one or two missed checks will lift your score.';
  } else if (score >= 3.0) {
    verdict = 'Partial check-in recorded—focus on one key workout and hydration goal tomorrow.';
  }

  const lines: string[] = [
    `D:${date}(${DAY_LABELS[dayOfWeek] ?? 'Day'})`,
    `SPLIT:${workoutDay?.title ?? 'Unscheduled'}${workoutDay?.isRestDay ? '[REST]' : ''}`,
    `STR:${strengthDone.length}/${strength.length}` +
      (strengthDone.length ? ` done[${strengthDone.join(',')}]` : ''),
    `CRD:${cardioDone.length}/${cardio.length}` +
      (cardioDone.length ? ` done[${cardioDone.join(',')}]` : ''),
    `RTN:${routinesDone.length}/${routines.length}`,
    `MEAL:${mealsDone.length}/${meals.length}`,
    `H2O:${(totalWaterMl / 1000).toFixed(2)}/${(user.waterTargetMl / 1000).toFixed(2)}L`,
  ];
  if (user.bmi) {
    lines.push(`BMI:${user.bmi.toFixed(1)}(${getBmiCategory(user.bmi)})`);
  }

  return {
    date,
    score,
    workoutScore: wScore,
    nutritionScore: nScore,
    hydrationScore: hScore,
    verdict,
    tips: tips.slice(0, 3),
    compactContext: lines.join('\n'),
    evaluatedAt: new Date().toISOString(),
  };
}
