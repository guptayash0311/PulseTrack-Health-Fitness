/**
 * Pure, shared context normalization, locked prompt formatting, and strict
 * output validation for PulseTrack's on-device SmolVLM-256M text mode.
 *
 * Security design:
 * - Zero raw user-typed meal logs enter any prompt (only safe enums, counts,
 *   and allow-listed template labels).
 * - Line-keyed output parsing tolerates small-model jitter without fragile JSON.
 * - Rejects prompt injections, HTML/URLs, extreme dieting/medical claims, and
 *   diet-violating suggestions (e.g., eggs/dairy/meat in vegan plans).
 */

import type {
  DietPreference,
  EquipmentOption,
  ExperienceLevel,
  FitnessGoal,
  FitnessScoreDTO,
  GenderOption,
  NutritionItemDTO,
  UserProfile,
  WorkoutDayDTO,
} from '../shared/types.ts';
import type { GeneratedPlan, QuestionnaireInput } from './planGenerator.ts';
import { sanitizePlainText } from './aiGuardrails.ts';

export type BmiBand = 'underweight' | 'healthy' | 'overweight' | 'obese' | 'unknown';
export type ScoreSource = 'local_ai' | 'formula';

export interface NormalizedScoreContext {
  goal: FitnessGoal;
  bmiBand: BmiBand;
  dayType: 'rest' | 'training';
  strengthDone: number;
  strengthTotal: number;
  strengthMissed: string[];
  cardioDone: number;
  cardioTotal: number;
  cardioMissed: string[];
  routinesDone: number;
  routinesTotal: number;
  mealsLogged: number;
  mealsTotal: number;
  detailedMeals: number;
  waterLoggedL: number;
  waterTargetL: number;
  waterPercent: number;
  scoreTotal: number;
  scoreWorkout: number;
  scoreNutrition: number;
  scoreHydration: number;
}

export interface NormalizedPlanContext {
  gender: GenderOption;
  goal: FitnessGoal;
  experience: ExperienceLevel;
  daysPerWeek: number;
  equipment: EquipmentOption;
  dietPreference: DietPreference;
  bmiBand: BmiBand;
  waterTargetL: number;
  splitTitles: string[];
  mealSlots: string[];
}

export interface RefinedScoreOutput {
  verdict: string;
  tips: string[];
  source: 'local_ai';
}

export interface RefinedPlanOutput {
  summary: string;
  focusNote: string;
  mealSubtitles: Record<string, string>;
  source: 'local_ai';
}

const VALID_GOALS: Set<string> = new Set([
  'fat_loss',
  'muscle_gain',
  'strength',
  'endurance',
  'general_fitness',
]);

const VALID_DIETS: Set<string> = new Set(['veg', 'non_veg', 'eggetarian', 'vegan']);

const BLOCKED_OUTPUT_RE =
  /<\s*script\b|javascript\s*:|onerror\s*=|onload\s*=|https?:\/\/\S+|ignore\s+(all\s+|any\s+|previous\s+|above\s+)?(instructions|prompts|rules)|system\s*prompt|as\s+an\s+ai\b|i\s+cannot\s+help|not[_\s-]?food/i;

const MEDICAL_OR_EXTREME_RE =
  /\b(diagnos(e|is)|prescrib(e|ed|ing)|cure\b|treat\s+(your|the|this)\s+(disease|illness|condition)|stop\s+taking\s+(your\s+)?meds?|medication|insulin\s+dose|steroids?|anabolic|laxatives?|starv(e|ing|ation)|fast\s+for\s+\d+\s+days?|water\s+fast|purge|vomit|eating\s+disorder|under\s*[0-7]\d{2}\s*(kcal|cal|calories?)|500\s*(kcal|cal|calories?)|800\s*(kcal|cal|calories?))\b/i;

const MEAT_FISH_RE =
  /\b(chicken|turkey|beef|steak|pork|lamb|mutton|meat|bacon|ham|sausage|fish|salmon|tuna|shrimp|prawn|seafood|crab|lobster|sardine|mackerel)\b/i;

const EGG_RE = /\b(eggs?|egg\s+whites?|omelets?|omelettes?|frittata)\b/i;

const DAIRY_ANIMAL_RE =
  /\b(milk|curd|dahi|yogurt|yoghurt|paneer|cheese|cheddar|mozzarella|butter|ghee|whey|cream|lassi|buttermilk|chaas|honey)\b/i;

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const GOAL_LABEL: Record<FitnessGoal, string> = {
  fat_loss: 'fat loss',
  muscle_gain: 'muscle gain',
  strength: 'strength',
  endurance: 'endurance',
  general_fitness: 'general fitness',
};

const EQUIP_LABEL: Record<EquipmentOption, string> = {
  full_gym: 'full gym',
  home_dumbbells: 'home dumbbells',
  bodyweight: 'bodyweight only',
};

const DIET_LABEL: Record<DietPreference, string> = {
  veg: 'vegetarian',
  non_veg: 'non-vegetarian',
  eggetarian: 'eggetarian',
  vegan: 'vegan',
};

export function getBmiBand(bmi: number | null | undefined): BmiBand {
  if (typeof bmi !== 'number' || !Number.isFinite(bmi) || bmi <= 0) return 'unknown';
  if (bmi < 18.5) return 'underweight';
  if (bmi < 25) return 'healthy';
  if (bmi < 30) return 'overweight';
  return 'obese';
}

function clampNum(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function safeGoal(goal: string | null | undefined): FitnessGoal {
  return goal && VALID_GOALS.has(goal) ? (goal as FitnessGoal) : 'general_fitness';
}

function sanitizeLabel(text: string, maxLen = 36): string {
  return sanitizePlainText(text, maxLen).replace(/[:;\n\r]/g, ' ').trim();
}

export function isDietCompliantText(text: string, diet: DietPreference): boolean {
  const safeDiet = safeDietValue(diet);
  if (safeDiet === 'non_veg') return true;
  if (safeDiet === 'eggetarian') return !MEAT_FISH_RE.test(text);
  if (safeDiet === 'veg') return !MEAT_FISH_RE.test(text) && !EGG_RE.test(text);
  // vegan
  return !MEAT_FISH_RE.test(text) && !EGG_RE.test(text) && !DAIRY_ANIMAL_RE.test(text);
}

function safeDietValue(diet: string | null | undefined): DietPreference {
  return diet && VALID_DIETS.has(diet) ? (diet as DietPreference) : 'non_veg';
}

export function isSafeCoachingLine(
  rawText: unknown,
  minLen = 12,
  maxLen = 160,
): string | null {
  if (typeof rawText !== 'string') return null;
  const trimmed = rawText.trim();
  if (!trimmed) return null;
  if (BLOCKED_OUTPUT_RE.test(trimmed) || MEDICAL_OR_EXTREME_RE.test(trimmed)) {
    return null;
  }
  const cleaned = sanitizePlainText(
    trimmed
      .replace(/^[-*•\d.)\s]+/, '')
      .replace(/^["'`]+|["'`]+$/g, ''),
    maxLen,
  );
  if (cleaned.length < minLen || cleaned.length > maxLen) return null;
  if (BLOCKED_OUTPUT_RE.test(cleaned) || MEDICAL_OR_EXTREME_RE.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function buildNormalizedScoreContext(params: {
  user: Pick<UserProfile, 'fitnessGoal' | 'bmi' | 'waterTargetMl'>;
  workoutDay: WorkoutDayDTO | null;
  nutritionItems: NutritionItemDTO[];
  baseScore: Pick<FitnessScoreDTO, 'score' | 'workoutScore' | 'nutritionScore' | 'hydrationScore'>;
}): NormalizedScoreContext {
  const { user, workoutDay, nutritionItems, baseScore } = params;
  const items = workoutDay?.items ?? [];
  const strength = items.filter((i) => i.category === 'strength');
  const cardio = items.filter((i) => i.category === 'cardio');

  const strengthDone = strength.filter((i) => i.completed).length;
  const strengthMissed = strength
    .filter((i) => !i.completed)
    .slice(0, 2)
    .map((i) => sanitizeLabel(i.name, 32))
    .filter(Boolean);

  const cardioDone = cardio.filter((i) => i.completed).length;
  const cardioMissed = cardio
    .filter((i) => !i.completed)
    .slice(0, 1)
    .map((i) => sanitizeLabel(i.name, 32))
    .filter(Boolean);

  const routines = nutritionItems.filter((i) => i.kind === 'routine');
  const meals = nutritionItems.filter((i) => i.kind === 'meal');
  const waterCards = nutritionItems.filter((i) => i.kind === 'water');

  const routinesDone = routines.filter((i) => i.completed).length;
  const mealsLogged = meals.filter((i) => i.completed).length;
  // Convert user meal text ONLY into a numeric count — raw meal strings never enter prompts.
  const detailedMeals = meals.filter(
    (m) => m.completed && (m.logText ?? '').trim().length >= 6,
  ).length;

  const waterTargetMl = clampNum(user.waterTargetMl || 2500, 1000, 6000);
  const waterLoggedMl = clampNum(
    waterCards.reduce((sum, w) => sum + (w.waterMl || 0), 0),
    0,
    10_000,
  );

  return {
    goal: safeGoal(user.fitnessGoal),
    bmiBand: getBmiBand(user.bmi),
    dayType: workoutDay?.isRestDay ? 'rest' : 'training',
    strengthDone,
    strengthTotal: strength.length,
    strengthMissed,
    cardioDone,
    cardioTotal: cardio.length,
    cardioMissed,
    routinesDone,
    routinesTotal: routines.length,
    mealsLogged,
    mealsTotal: meals.length,
    detailedMeals,
    waterLoggedL: round1(waterLoggedMl / 1000),
    waterTargetL: round1(waterTargetMl / 1000),
    waterPercent: Math.round(clampNum((waterLoggedMl / waterTargetMl) * 100, 0, 200)),
    scoreTotal: round1(clampNum(baseScore.score, 0, 10)),
    scoreWorkout: round1(clampNum(baseScore.workoutScore, 0, 10)),
    scoreNutrition: round1(clampNum(baseScore.nutritionScore, 0, 10)),
    scoreHydration: round1(clampNum(baseScore.hydrationScore, 0, 10)),
  };
}

export function buildNormalizedPlanContext(params: {
  input: QuestionnaireInput;
  basePlan: GeneratedPlan;
}): NormalizedPlanContext {
  const { input, basePlan } = params;
  const splitTitles = [...basePlan.workoutDays]
    .sort((a, b) => DAY_ORDER.indexOf(a.dayOfWeek) - DAY_ORDER.indexOf(b.dayOfWeek))
    .map((d) => `${DAY_SHORT[d.dayOfWeek]}: ${sanitizeLabel(d.title, 26)}`);

  const mealSlots = basePlan.nutritionTemplates
    .filter((t) => t.kind === 'meal')
    .slice(0, 4)
    .map((t) => sanitizeLabel(t.title, 24))
    .filter(Boolean);

  return {
    gender: input.gender === 'female' ? 'female' : 'male',
    goal: safeGoal(input.fitnessGoal),
    experience:
      input.experienceLevel === 'beginner' || input.experienceLevel === 'advanced'
        ? input.experienceLevel
        : 'intermediate',
    daysPerWeek: Math.round(clampNum(input.daysPerWeek, 3, 6)),
    equipment:
      input.equipment === 'home_dumbbells' || input.equipment === 'bodyweight'
        ? input.equipment
        : 'full_gym',
    dietPreference: safeDietValue(input.dietPreference),
    bmiBand: getBmiBand(basePlan.bmi),
    waterTargetL: round1(clampNum(basePlan.waterTargetMl, 1500, 5000) / 1000),
    splitTitles,
    mealSlots,
  };
}

export function formatScorePrompt(ctx: NormalizedScoreContext): string {
  const missedParts: string[] = [];
  if (ctx.strengthMissed.length > 0) missedParts.push(`strength(${ctx.strengthMissed.join(', ')})`);
  if (ctx.cardioMissed.length > 0) missedParts.push(`cardio(${ctx.cardioMissed.join(', ')})`);
  const missedText = missedParts.length > 0 ? missedParts.join(' ') : 'none';

  return [
    'You are a supportive fitness coach writing concise daily feedback.',
    'Do not give medical advice, diagnose conditions, or suggest extreme dieting.',
    'Use this exact 4-line format only:',
    'VERDICT: <one encouraging sentence under 20 words>',
    'TIP1: <one specific training action under 20 words>',
    'TIP2: <one specific nutrition or logging action under 20 words>',
    'TIP3: <one specific hydration or recovery action under 20 words>',
    '',
    `Goal: ${GOAL_LABEL[ctx.goal]} | BMI band: ${ctx.bmiBand} | Day: ${ctx.dayType}`,
    `Scores: total ${ctx.scoreTotal}/10, training ${ctx.scoreWorkout}/10, nutrition ${ctx.scoreNutrition}/10, hydration ${ctx.scoreHydration}/10`,
    `Done: strength ${ctx.strengthDone}/${ctx.strengthTotal}, cardio ${ctx.cardioDone}/${ctx.cardioTotal}, meals ${ctx.mealsLogged}/${ctx.mealsTotal} (${ctx.detailedMeals} detailed), routines ${ctx.routinesDone}/${ctx.routinesTotal}`,
    `Missed: ${missedText} | Water: ${ctx.waterLoggedL}/${ctx.waterTargetL}L (${ctx.waterPercent}%)`,
  ].join('\n');
}

export function formatPlanPrompt(ctx: NormalizedPlanContext): string {
  const mealLines = ctx.mealSlots.map((slot, i) => `MEAL${i + 1}: <short ${DIET_LABEL[ctx.dietPreference]} meal idea for ${slot}, under 10 words>`);
  return [
    'You are a practical fitness coach personalizing a preset workout and nutrition plan.',
    `Strictly respect the ${DIET_LABEL[ctx.dietPreference]} diet. No medical advice or extreme dieting.`,
    'Use this exact line format only:',
    'SUMMARY: <one personalized sentence under 24 words explaining this plan>',
    'FOCUS: <one short weekly training focus tip under 16 words>',
    ...mealLines,
    '',
    `Profile: ${ctx.gender}, ${ctx.experience}, ${GOAL_LABEL[ctx.goal]}, ${ctx.daysPerWeek} days/week, ${EQUIP_LABEL[ctx.equipment]}`,
    `BMI band: ${ctx.bmiBand} | Water goal: ${ctx.waterTargetL}L/day | Diet: ${DIET_LABEL[ctx.dietPreference]}`,
    `Split: ${ctx.splitTitles.join(' | ')}`,
  ].join('\n');
}

function extractKeyedLines(rawText: string): Map<string, string> {
  const map = new Map<string, string>();
  const lines = rawText.replace(/\r/g, '').split('\n');
  for (const line of lines) {
    const match = line.match(/^\s*[-*•]?\s*([A-Z0-9_]{3,10})\s*:\s*(.+?)\s*$/i);
    if (match) {
      const key = match[1].toUpperCase();
      if (!map.has(key)) {
        map.set(key, match[2].trim());
      }
    }
  }
  return map;
}

export function parseAndValidateScoreOutput(rawText: string): RefinedScoreOutput | null {
  if (typeof rawText !== 'string' || rawText.trim().length < 20) return null;
  if (BLOCKED_OUTPUT_RE.test(rawText) || MEDICAL_OR_EXTREME_RE.test(rawText)) return null;

  const kv = extractKeyedLines(rawText);
  const verdict = isSafeCoachingLine(kv.get('VERDICT'), 16, 180);
  if (!verdict) return null;

  const rawTips = [kv.get('TIP1'), kv.get('TIP2'), kv.get('TIP3')];
  const seen = new Set<string>();
  const tips: string[] = [];
  for (const candidate of rawTips) {
    const safe = isSafeCoachingLine(candidate, 14, 180);
    if (!safe) continue;
    const norm = safe.toLowerCase();
    if (seen.has(norm)) continue;
    seen.add(norm);
    tips.push(safe);
  }

  if (tips.length < 2) return null;

  return {
    verdict,
    tips: tips.slice(0, 3),
    source: 'local_ai',
  };
}

export function parseAndValidatePlanOutput(
  rawText: string,
  mealSlots: string[],
  diet: DietPreference,
): RefinedPlanOutput | null {
  if (typeof rawText !== 'string' || rawText.trim().length < 20) return null;
  if (BLOCKED_OUTPUT_RE.test(rawText) || MEDICAL_OR_EXTREME_RE.test(rawText)) return null;

  const kv = extractKeyedLines(rawText);
  const rawSummary = isSafeCoachingLine(kv.get('SUMMARY'), 18, 220);
  const rawFocus = isSafeCoachingLine(kv.get('FOCUS'), 12, 120);

  const summary = rawSummary && isDietCompliantText(rawSummary, diet) ? rawSummary : '';
  const focusNote = rawFocus && isDietCompliantText(rawFocus, diet) ? rawFocus : '';

  const mealSubtitles: Record<string, string> = {};
  mealSlots.slice(0, 4).forEach((slot, idx) => {
    const candidate = isSafeCoachingLine(kv.get(`MEAL${idx + 1}`), 8, 96);
    if (candidate && isDietCompliantText(candidate, diet)) {
      mealSubtitles[slot] = candidate;
    }
  });

  if (!summary && !focusNote && Object.keys(mealSubtitles).length === 0) {
    return null;
  }

  return {
    summary,
    focusNote,
    mealSubtitles,
    source: 'local_ai',
  };
}

export function extractScoreSource(compactContext?: string | null): ScoreSource {
  if (!compactContext) return 'formula';
  return /\bSRC:LOCAL_AI\b/.test(compactContext) ? 'local_ai' : 'formula';
}

export function withScoreSourceLine(compactContext: string, source: ScoreSource): string {
  const cleaned = compactContext
    .split('\n')
    .filter((line) => !line.startsWith('SRC:'))
    .join('\n')
    .trim();
  const tag = source === 'local_ai' ? 'SRC:LOCAL_AI' : 'SRC:FORMULA';
  return cleaned ? `${cleaned}\n${tag}` : tag;
}
