import { matchNutritionAnimation, matchWorkoutAnimation } from './animationCatalog.ts';
import { computeBmi, suggestWaterMl } from './nutritionEstimator.ts';
import type {
  DietPreference,
  EquipmentOption,
  ExperienceLevel,
  FitnessGoal,
  GenderOption,
} from '../shared/types.ts';

export interface QuestionnaireInput {
  gender: GenderOption;
  fitnessGoal: FitnessGoal;
  experienceLevel: ExperienceLevel;
  daysPerWeek: number; // 3..6
  equipment: EquipmentOption;
  dietPreference: DietPreference;
  weightKg: number | null;
  heightCm: number | null;
  manualBmi: number | null;
  bmiIsManual: boolean;
}

export interface GeneratedWorkoutItem {
  category: 'strength' | 'cardio';
  name: string;
  target: string;
  animationKey: string;
}

export interface GeneratedWorkoutDay {
  dayOfWeek: number; // 0 = Sun..6 = Sat
  title: string;
  subtitle: string;
  isRestDay: boolean;
  items: GeneratedWorkoutItem[];
}

export interface GeneratedNutritionCard {
  kind: 'routine' | 'meal' | 'water';
  title: string;
  subtitle: string;
  animationKey: string;
}

export interface GeneratedPlan {
  bmi: number | null;
  waterTargetMl: number;
  summary: string;
  aiVerdict: string;
  workoutDays: GeneratedWorkoutDay[];
  nutritionTemplates: GeneratedNutritionCard[];
}

function makeItem(
  category: 'strength' | 'cardio',
  name: string,
  target: string,
): GeneratedWorkoutItem {
  return {
    category,
    name,
    target,
    animationKey: matchWorkoutAnimation(name, category).key,
  };
}

function repScheme(goal: FitnessGoal, exp: ExperienceLevel): string {
  const sets = exp === 'beginner' ? 3 : exp === 'intermediate' ? 4 : 4;
  if (goal === 'strength') return `${sets} × 6 reps`;
  if (goal === 'muscle_gain') return `${sets} × 10 reps`;
  if (goal === 'fat_loss') return `${sets} × 12 reps`;
  if (goal === 'endurance') return `3 × 15 reps`;
  return `${sets} × 10 reps`;
}

function cardioDuration(goal: FitnessGoal): string {
  if (goal === 'fat_loss') return '22 min · brisk pace';
  if (goal === 'endurance') return '28 min · Zone 2';
  if (goal === 'strength') return '10 min · incline walk';
  return '15 min · moderate';
}

function buildExercises(
  focus: 'chest_tri' | 'back_bi' | 'legs' | 'shoulders_core' | 'full_upper' | 'full_body' | 'recovery',
  input: QuestionnaireInput,
): GeneratedWorkoutItem[] {
  const reps = repScheme(input.fitnessGoal, input.experienceLevel);
  const cardioTime = cardioDuration(input.fitnessGoal);
  const eq = input.equipment;

  if (focus === 'recovery') {
    return [
      makeItem('cardio', 'Easy Outdoor Walk', '30 min steady'),
      makeItem('cardio', 'Full-Body Stretch Flow', '12 min mobility'),
    ];
  }

  if (focus === 'chest_tri') {
    if (eq === 'bodyweight') {
      return [
        makeItem('strength', 'Push-Ups', reps),
        makeItem('strength', 'Incline Push-Ups', '3 × 12 reps'),
        makeItem('strength', 'Dips', '3 × 10 reps'),
        makeItem('strength', 'Diamond Push-Ups', '3 × 10 reps'),
        makeItem('cardio', 'Jumping Jacks', '3 × 45 sec'),
        makeItem('cardio', 'Burpees', input.experienceLevel === 'beginner' ? '3 × 8 reps' : '3 × 12 reps'),
        makeItem('cardio', 'Front Leg Raises', '3 × 15 reps'),
      ];
    }
    if (eq === 'home_dumbbells') {
      return [
        makeItem('strength', 'Flat Dumbbell Bench Press', reps),
        makeItem('strength', 'Incline Chest Press', reps),
        makeItem('strength', 'Chest Fly', '3 × 12 reps'),
        makeItem('strength', 'Overhead Tricep Extension', '3 × 12 reps'),
        makeItem('strength', 'Push-Ups', '3 × 12 reps'),
        makeItem('cardio', 'Jumping Jacks', '3 × 45 sec'),
        makeItem('cardio', 'Burpees', '3 × 10 reps'),
      ];
    }
    return [
      makeItem('strength', 'Barbell Press', reps),
      makeItem('strength', 'Flat Bench Press', reps),
      makeItem('strength', 'Incline Chest Press', '3 × 10 reps'),
      makeItem('strength', 'Reverse Incline Chest Press', '3 × 10 reps'),
      makeItem('strength', 'Chest Fly', '3 × 12 reps'),
      makeItem('strength', 'Tricep Rope Pushdowns', '3 × 12 reps'),
      makeItem('strength', 'Overhead Tricep Extension', '3 × 12 reps'),
      makeItem('cardio', 'Treadmill Run', cardioTime),
      makeItem('cardio', 'Jumping Jacks', '3 × 45 sec'),
      makeItem('cardio', 'Burpees', '3 × 12 reps'),
      makeItem('cardio', 'Front Leg Raises', '3 × 15 reps'),
    ];
  }

  if (focus === 'back_bi') {
    if (eq === 'bodyweight') {
      return [
        makeItem('strength', 'Pull-Ups (Assisted or BW)', reps),
        makeItem('strength', 'Inverted Bodyweight Row', '3 × 10 reps'),
        makeItem('strength', 'Superman Hold', '3 × 30 sec'),
        makeItem('cardio', 'Mountain Climbers', '3 × 40 sec'),
        makeItem('cardio', 'Hanging Knee Raises', '3 × 12 reps'),
        makeItem('cardio', 'Easy Outdoor Walk', cardioTime),
      ];
    }
    if (eq === 'home_dumbbells') {
      return [
        makeItem('strength', 'Dumbbell Bent-Over Row', reps),
        makeItem('strength', 'Single-Arm Dumbbell Row', reps),
        makeItem('strength', 'Rear Delt Fly', '3 × 15 reps'),
        makeItem('strength', 'Dumbbell Hammer Curls', '3 × 12 reps'),
        makeItem('strength', 'Alternating Bicep Curls', '3 × 12 reps'),
        makeItem('cardio', 'Mountain Climbers', '3 × 40 sec'),
        makeItem('cardio', 'Front Leg Raises', '3 × 15 reps'),
      ];
    }
    return [
      makeItem('strength', 'Lat Pulldown', reps),
      makeItem('strength', 'Seated Cable Row', reps),
      makeItem('strength', 'Barbell Bent-Over Row', '3 × 8 reps'),
      makeItem('strength', 'Face Pulls', '3 × 15 reps'),
      makeItem('strength', 'Dumbbell Hammer Curls', '3 × 12 reps'),
      makeItem('strength', 'EZ-Bar Bicep Curls', '3 × 10 reps'),
      makeItem('cardio', 'Incline Treadmill Walk', cardioTime),
      makeItem('cardio', 'Mountain Climbers', '3 × 40 sec'),
      makeItem('cardio', 'Hanging Knee Raises', '3 × 12 reps'),
    ];
  }

  if (focus === 'legs') {
    if (eq === 'bodyweight') {
      return [
        makeItem('strength', 'Bodyweight Squats', '4 × 15 reps'),
        makeItem('strength', 'Walking Lunges', '3 × 12 each leg'),
        makeItem('strength', 'Glute Bridge', '3 × 15 reps'),
        makeItem('strength', 'Standing Calf Raises', '4 × 20 reps'),
        makeItem('cardio', 'Jump Squats', '3 × 12 reps'),
        makeItem('cardio', 'Plank Hold', '3 × 45 sec'),
      ];
    }
    if (eq === 'home_dumbbells') {
      return [
        makeItem('strength', 'Goblet Squats', reps),
        makeItem('strength', 'Romanian Deadlift', reps),
        makeItem('strength', 'Walking Lunges', '3 × 12 each leg'),
        makeItem('strength', 'Standing Calf Raises', '4 × 15 reps'),
        makeItem('cardio', 'Jump Squats', '3 × 15 reps'),
        makeItem('cardio', 'Plank Hold', '3 × 60 sec'),
      ];
    }
    return [
      makeItem('strength', 'Barbell Back Squat', reps),
      makeItem('strength', 'Romanian Deadlift', '3 × 10 reps'),
      makeItem('strength', 'Leg Press', '3 × 12 reps'),
      makeItem('strength', 'Walking Lunges', '3 × 12 each leg'),
      makeItem('strength', 'Standing Calf Raises', '4 × 15 reps'),
      makeItem('cardio', 'Stationary Bike Sprints', cardioTime),
      makeItem('cardio', 'Jump Squats', '3 × 15 reps'),
      makeItem('cardio', 'Plank Hold', '3 × 60 sec'),
    ];
  }

  if (focus === 'shoulders_core') {
    return [
      makeItem('strength', eq === 'bodyweight' ? 'Pike Push-Ups' : 'Overhead Dumbbell Press', reps),
      makeItem('strength', eq === 'bodyweight' ? 'Push-Ups' : 'Lateral Raises', '4 × 15 reps'),
      makeItem('strength', eq === 'bodyweight' ? 'Plank Hold' : 'Rear Delt Fly', '3 × 15 reps'),
      ...(eq === 'full_gym'
        ? [
            makeItem('strength', 'Barbell Shrugs', '3 × 12 reps'),
            makeItem('strength', 'Cable Woodchoppers', '3 × 12 each side'),
          ]
        : [makeItem('cardio', 'Russian Twists', '3 × 20 reps')]),
      makeItem('cardio', eq === 'full_gym' ? 'Rowing Machine' : 'High Knees', eq === 'full_gym' ? cardioTime : '3 × 40 sec'),
      makeItem('cardio', 'Front Leg Raises', '3 × 15 reps'),
    ];
  }

  if (focus === 'full_upper') {
    return [
      makeItem('strength', eq === 'bodyweight' ? 'Push-Ups' : 'Incline Dumbbell Press', reps),
      makeItem('strength', eq === 'full_gym' ? 'Lat Pulldown' : eq === 'home_dumbbells' ? 'Dumbbell Row' : 'Pull-Ups (Assisted or BW)', reps),
      makeItem('strength', eq === 'full_gym' ? 'Chest Fly' : 'Dips', '3 × 12 reps'),
      makeItem('strength', eq === 'bodyweight' ? 'Plank Hold' : 'Alternating Bicep Curls', '3 × 12 reps'),
      makeItem('cardio', eq === 'full_gym' ? 'Treadmill Run' : 'Burpees', eq === 'full_gym' ? cardioTime : '3 × 12 reps'),
      makeItem('cardio', 'Jumping Jacks', '3 × 45 sec'),
    ];
  }

  // full_body
  return [
    makeItem('strength', eq === 'full_gym' ? 'Leg Press' : eq === 'home_dumbbells' ? 'Kettlebell Swings' : 'Bodyweight Squats', reps),
    makeItem('strength', eq === 'bodyweight' ? 'Push-Ups' : 'Flat Bench Press', reps),
    makeItem('strength', eq === 'full_gym' ? 'Seated Cable Row' : 'Dumbbell Bent-Over Row', '3 × 10 reps'),
    makeItem('cardio', eq === 'full_gym' ? 'Treadmill Run' : 'Mountain Climbers', eq === 'full_gym' ? cardioTime : '3 × 40 sec'),
    makeItem('cardio', 'Burpees', '3 × 10 reps'),
    makeItem('cardio', 'Full-Body Stretch Flow', '10 min cooldown'),
  ];
}

export function generatePersonalizedPlan(input: QuestionnaireInput): GeneratedPlan {
  const bmi = input.bmiIsManual
    ? input.manualBmi
    : input.weightKg && input.heightCm
      ? computeBmi(input.weightKg, input.heightCm)
      : null;

  let waterTargetMl = input.weightKg ? suggestWaterMl(input.weightKg) : 3000;
  if (input.fitnessGoal === 'fat_loss' || input.fitnessGoal === 'endurance') {
    waterTargetMl = Math.min(4500, waterTargetMl + 250);
  }

  const daysCount = Math.max(3, Math.min(6, input.daysPerWeek));

  // Choose weekly split structure based on days/week
  const schedule: Array<{
    dow: number;
    title: string;
    subtitle: string;
    focus: Parameters<typeof buildExercises>[0];
    isRest: boolean;
  }> =
    daysCount === 3
      ? [
          { dow: 1, title: 'Full Body A', subtitle: 'Compound strength & core', focus: 'full_body', isRest: false },
          { dow: 2, title: 'Active Recovery', subtitle: 'Walk & stretch', focus: 'recovery', isRest: true },
          { dow: 3, title: 'Upper Body Push & Pull', subtitle: 'Strength & conditioning', focus: 'full_upper', isRest: false },
          { dow: 4, title: 'Active Recovery', subtitle: 'Walk & mobility', focus: 'recovery', isRest: true },
          { dow: 5, title: 'Legs & Core', subtitle: 'Lower power & stamina', focus: 'legs', isRest: false },
          { dow: 6, title: 'Active Recovery', subtitle: 'Light cardio & mobility', focus: 'recovery', isRest: true },
          { dow: 0, title: 'Active Recovery', subtitle: 'Rest & reset for Monday', focus: 'recovery', isRest: true },
        ]
      : daysCount === 4
        ? [
            { dow: 1, title: 'Chest & Triceps', subtitle: 'Push strength & cardio', focus: 'chest_tri', isRest: false },
            { dow: 2, title: 'Back & Biceps', subtitle: 'Pull strength & core', focus: 'back_bi', isRest: false },
            { dow: 3, title: 'Active Recovery', subtitle: 'Walk & stretch', focus: 'recovery', isRest: true },
            { dow: 4, title: 'Legs & Core', subtitle: 'Lower body power', focus: 'legs', isRest: false },
            { dow: 5, title: 'Shoulders & Abs', subtitle: 'Overhead stability', focus: 'shoulders_core', isRest: false },
            { dow: 6, title: 'Active Recovery', subtitle: 'Mobility flow', focus: 'recovery', isRest: true },
            { dow: 0, title: 'Active Recovery', subtitle: 'Rest & reset', focus: 'recovery', isRest: true },
          ]
        : daysCount === 5
          ? [
              { dow: 1, title: 'Chest & Triceps', subtitle: 'Push strength & conditioning', focus: 'chest_tri', isRest: false },
              { dow: 2, title: 'Back & Biceps', subtitle: 'Pull strength & core cardio', focus: 'back_bi', isRest: false },
              { dow: 3, title: 'Legs & Core', subtitle: 'Lower body power & stamina', focus: 'legs', isRest: false },
              { dow: 4, title: 'Shoulders & Abs', subtitle: 'Overhead stability & conditioning', focus: 'shoulders_core', isRest: false },
              { dow: 5, title: 'Upper Body Circuit', subtitle: 'Balanced hypertrophy & cardio', focus: 'full_upper', isRest: false },
              { dow: 6, title: 'Active Recovery', subtitle: 'Light walk & mobility', focus: 'recovery', isRest: true },
              { dow: 0, title: 'Active Recovery', subtitle: 'Rest & reset for Monday', focus: 'recovery', isRest: true },
            ]
          : [
              { dow: 1, title: 'Chest & Triceps', subtitle: 'Push strength & conditioning', focus: 'chest_tri', isRest: false },
              { dow: 2, title: 'Back & Biceps', subtitle: 'Pull strength & core cardio', focus: 'back_bi', isRest: false },
              { dow: 3, title: 'Legs & Core', subtitle: 'Lower body power & stamina', focus: 'legs', isRest: false },
              { dow: 4, title: 'Shoulders & Abs', subtitle: 'Overhead stability & conditioning', focus: 'shoulders_core', isRest: false },
              { dow: 5, title: 'Upper Body Circuit', subtitle: 'Balanced hypertrophy & cardio', focus: 'full_upper', isRest: false },
              { dow: 6, title: 'Full Body Conditioning', subtitle: 'Metabolic stamina & mobility', focus: 'full_body', isRest: false },
              { dow: 0, title: 'Active Recovery', subtitle: 'Rest, walk & reset', focus: 'recovery', isRest: true },
            ];

  const workoutDays: GeneratedWorkoutDay[] = schedule.map((s) => ({
    dayOfWeek: s.dow,
    title: s.title,
    subtitle: s.subtitle,
    isRestDay: s.isRest,
    items: buildExercises(s.focus, input),
  }));

  // Tailored nutrition routine cards based on diet preference & goal
  const proteinRoutineTitle =
    input.dietPreference === 'vegan'
      ? 'High Protein Chia & Oats'
      : input.dietPreference === 'veg'
        ? 'High Protein Oats & Whey'
        : 'High Protein Oats';

  const proteinRoutineSub =
    input.dietPreference === 'vegan'
      ? 'Plant protein, soy milk, chia & berries'
      : input.dietPreference === 'veg'
        ? 'Oats, scoop of whey/paneer side, berries'
        : input.dietPreference === 'eggetarian'
          ? 'Oats + whey or 3 boiled eggs morning boost'
          : 'Morning protein routine · oats, whey & berries';

  const mealHint =
    input.dietPreference === 'vegan'
      ? 'Tofu, lentils, beans & veggies'
      : input.dietPreference === 'veg'
        ? 'Paneer, dal, Greek yogurt & veggies'
        : input.dietPreference === 'eggetarian'
          ? 'Eggs, paneer, dal & balanced carbs'
          : 'Lean meat, eggs, rice & greens';

  const rawNutrition: Array<{ kind: 'routine' | 'meal' | 'water'; title: string; subtitle: string }> = [
    { kind: 'routine', title: proteinRoutineTitle, subtitle: proteinRoutineSub },
    ...(input.fitnessGoal === 'muscle_gain' || input.fitnessGoal === 'strength'
      ? [
          {
            kind: 'routine' as const,
            title: input.dietPreference === 'vegan' ? 'Plant Protein Shake' : 'Post-Workout Protein Shake',
            subtitle: 'Quick recovery protein within 60 min of training',
          },
        ]
      : []),
    { kind: 'meal', title: 'Breakfast', subtitle: `Log via photo, voice, or text · ${mealHint}` },
    { kind: 'meal', title: 'Lunch', subtitle: `Log via photo, voice, or text · ${mealHint}` },
    { kind: 'meal', title: 'Snacks', subtitle: 'Mid-day nuts, fruit, or protein bite' },
    { kind: 'meal', title: 'Dinner', subtitle: `Light balanced recovery meal · ${mealHint}` },
    {
      kind: 'water',
      title: 'Daily Water Intake',
      subtitle: `Track water toward your ${(waterTargetMl / 1000).toFixed(1)} L daily goal`,
    },
  ];

  const nutritionTemplates: GeneratedNutritionCard[] = rawNutrition.map((n) => ({
    ...n,
    animationKey: matchNutritionAnimation(n.title, n.kind).key,
  }));

  const goalLabel = input.fitnessGoal.replace(/_/g, ' ');
  const equipLabel =
    input.equipment === 'full_gym'
      ? 'full gym'
      : input.equipment === 'home_dumbbells'
        ? 'home dumbbells'
        : 'bodyweight';

  return {
    bmi,
    waterTargetMl,
    summary: `${daysCount}-day ${goalLabel} plan tailored for ${input.experienceLevel} level using ${equipLabel}${bmi ? ` · BMI ${bmi.toFixed(1)}` : ''}.`,
    aiVerdict:
      'On-device Whisper Tiny & SmolVLM-256M excel at voice notes and meal photo analysis, while PulseTrack’s coaching engine builds your safe, structured Mon–Sun plan immediately offline so every workout matches your goal without API limits.',
    workoutDays,
    nutritionTemplates,
  };
}
