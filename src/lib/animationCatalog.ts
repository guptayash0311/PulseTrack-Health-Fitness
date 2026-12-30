export type WorkoutAnimationKey =
  | 'lat_pulldown'
  | 'bench_press'
  | 'incline_press'
  | 'chest_fly'
  | 'row'
  | 'pull_up'
  | 'tricep_pushdown'
  | 'tricep_extension'
  | 'bicep_curl'
  | 'shoulder_press'
  | 'lateral_raise'
  | 'shrug'
  | 'squat'
  | 'leg_press'
  | 'lunge'
  | 'deadlift'
  | 'calf_raise'
  | 'push_up'
  | 'dips'
  | 'kettlebell'
  | 'treadmill'
  | 'bike'
  | 'rowing_machine'
  | 'jumping_jacks'
  | 'burpees'
  | 'mountain_climbers'
  | 'leg_raise'
  | 'plank'
  | 'twist'
  | 'stretch'
  | 'default_strength'
  | 'default_cardio';

export type NutritionAnimationKey =
  | 'protein_oats'
  | 'protein_shake'
  | 'meal_fuel'
  | 'water_pour'
  | 'supplement'
  | 'default_nutrition';

export interface AnimationMatchResult {
  key: string;
  label: string;
  isDefaultFallback: boolean;
}

const WORKOUT_MATCHERS: Array<{
  key: WorkoutAnimationKey;
  label: string;
  patterns: RegExp[];
}> = [
  { key: 'lat_pulldown', label: 'Lat Pulldown', patterns: [/lat\s*pull/i, /pulldown/i, /pull-down/i] },
  { key: 'pull_up', label: 'Pull-Up', patterns: [/pull[\s-]*up/i, /chin[\s-]*up/i] },
  { key: 'row', label: 'Cable / Barbell Row', patterns: [/seated.*row/i, /bent[\s-]*over.*row/i, /cable\s*row/i, /dumbbell\s*row/i, /face\s*pull/i, /\brow\b/i] },
  { key: 'rowing_machine', label: 'Rowing Machine', patterns: [/rowing\s*machine/i, /\berg\b/i, /rower/i] },
  { key: 'incline_press', label: 'Incline Press', patterns: [/incline.*press/i, /decline.*press/i, /reverse\s*incline/i] },
  { key: 'bench_press', label: 'Bench Press', patterns: [/bench\s*press/i, /barbell\s*press/i, /chest\s*press/i] },
  { key: 'chest_fly', label: 'Chest Fly', patterns: [/fly\b/i, /flye/i, /crossover/i, /pec\s*deck/i] },
  { key: 'push_up', label: 'Push-Up', patterns: [/push[\s-]*up/i] },
  { key: 'dips', label: 'Dips', patterns: [/\bdip/i] },
  { key: 'tricep_pushdown', label: 'Tricep Pushdown', patterns: [/tricep.*push/i, /rope\s*push/i, /pushdown/i] },
  { key: 'tricep_extension', label: 'Tricep Extension', patterns: [/tricep/i, /skull\s*crush/i, /overhead.*ext/i] },
  { key: 'bicep_curl', label: 'Bicep Curl', patterns: [/curl/i, /bicep/i, /hammer\s*curl/i] },
  { key: 'shoulder_press', label: 'Shoulder Press', patterns: [/overhead.*press/i, /shoulder\s*press/i, /military\s*press/i, /arnold/i] },
  { key: 'lateral_raise', label: 'Lateral Raise', patterns: [/lateral\s*raise/i, /side\s*raise/i, /front\s*raise/i, /delt/i] },
  { key: 'shrug', label: 'Shrugs', patterns: [/shrug/i, /trap/i] },
  { key: 'leg_press', label: 'Leg Press', patterns: [/leg\s*press/i, /hack\s*squat/i] },
  { key: 'squat', label: 'Squat', patterns: [/squat/i, /goblet/i] },
  { key: 'deadlift', label: 'Deadlift', patterns: [/deadlift/i, /rdl/i, /hip\s*thrust/i, /glute\s*bridge/i] },
  { key: 'lunge', label: 'Lunge', patterns: [/lunge/i, /split\s*squat/i, /step[\s-]*up/i] },
  { key: 'calf_raise', label: 'Calf Raise', patterns: [/calf/i] },
  { key: 'kettlebell', label: 'Kettlebell Swing', patterns: [/kettlebell/i, /swing/i] },
  { key: 'treadmill', label: 'Run / Treadmill', patterns: [/treadmill/i, /\brun\b/i, /\bwalk\b/i, /jog/i, /sprint/i, /high\s*knees/i] },
  { key: 'bike', label: 'Cycling', patterns: [/bike/i, /cycl/i, /spin/i] },
  { key: 'jumping_jacks', label: 'Jumping Jacks', patterns: [/jumping\s*jack/i, /star\s*jump/i] },
  { key: 'burpees', label: 'Burpees', patterns: [/burpee/i] },
  { key: 'mountain_climbers', label: 'Mountain Climbers', patterns: [/mountain\s*climber/i] },
  { key: 'leg_raise', label: 'Leg / Knee Raise', patterns: [/leg\s*raise/i, /knee\s*raise/i, /hanging/i, /crunch/i, /sit[\s-]*up/i] },
  { key: 'plank', label: 'Plank', patterns: [/plank/i] },
  { key: 'twist', label: 'Core Rotation', patterns: [/twist/i, /woodchop/i, /core/i, /ab\b/i] },
  { key: 'stretch', label: 'Mobility / Stretch', patterns: [/stretch/i, /mobility/i, /foam/i, /yoga/i, /cooldown/i] },
];

export function matchWorkoutAnimation(
  name: string,
  category: 'strength' | 'cardio' = 'strength',
): AnimationMatchResult {
  const clean = name.trim();
  for (const m of WORKOUT_MATCHERS) {
    if (m.patterns.some((re) => re.test(clean))) {
      return { key: m.key, label: m.label, isDefaultFallback: false };
    }
  }
  return category === 'cardio'
    ? { key: 'default_cardio', label: 'Cardio Pulse', isDefaultFallback: true }
    : { key: 'default_strength', label: 'Strength Rep', isDefaultFallback: true };
}

export function matchNutritionAnimation(
  title: string,
  kind: 'routine' | 'meal' | 'water' = 'routine',
): AnimationMatchResult {
  if (kind === 'water') {
    return { key: 'water_pour', label: 'Hydration Pour', isDefaultFallback: false };
  }
  const clean = title.trim();
  if (/oat/i.test(clean) || /porridge/i.test(clean) || /breakfast\s*bowl/i.test(clean)) {
    return { key: 'protein_oats', label: 'Protein Boost Bowl', isDefaultFallback: false };
  }
  if (/shake/i.test(clean) || /whey/i.test(clean) || /smoothie/i.test(clean) || /protein/i.test(clean)) {
    return { key: 'protein_shake', label: 'Protein Power', isDefaultFallback: false };
  }
  if (/creatine/i.test(clean) || /vitamin/i.test(clean) || /supplement/i.test(clean) || /omega/i.test(clean) || /pill/i.test(clean)) {
    return { key: 'supplement', label: 'Daily Supplement', isDefaultFallback: false };
  }
  if (kind === 'meal') {
    return { key: 'meal_fuel', label: 'Balanced Fuel', isDefaultFallback: false };
  }
  return { key: 'default_nutrition', label: 'Fuel Achievement', isDefaultFallback: true };
}
