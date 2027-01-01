import { classifyMealIntent } from './aiGuardrails.ts';

export interface EstimatedMacros {
  kcal: number;
  proteinG: number;
  matchedItems: string[];
  note: string;
  valid?: boolean;
}

interface FoodEntry {
  keywords: string[];
  label: string;
  kcal: number;
  proteinG: number;
}

// Curated reference portions for common meals & fitness foods
const FOOD_TABLE: FoodEntry[] = [
  { keywords: ['oat', 'oatmeal', 'porridge'], label: 'oats', kcal: 240, proteinG: 8 },
  { keywords: ['whey', 'protein shake', 'protein powder'], label: 'whey protein', kcal: 130, proteinG: 25 },
  { keywords: ['scrambled egg', 'boiled egg', 'egg', 'omelet', 'omelette'], label: 'eggs (2)', kcal: 155, proteinG: 13 },
  { keywords: ['egg white'], label: 'egg whites', kcal: 68, proteinG: 14 },
  { keywords: ['chicken breast', 'grilled chicken', 'chicken'], label: 'chicken', kcal: 240, proteinG: 34 },
  { keywords: ['salmon', 'fish', 'tuna', 'shrimp', 'prawn'], label: 'fish', kcal: 220, proteinG: 28 },
  { keywords: ['paneer', 'cottage cheese'], label: 'paneer', kcal: 260, proteinG: 18 },
  { keywords: ['tofu', 'tempeh'], label: 'tofu', kcal: 145, proteinG: 15 },
  { keywords: ['lentil', 'dal', 'daal', 'chickpea', 'chana', 'rajma', 'bean'], label: 'legumes/dal', kcal: 190, proteinG: 12 },
  { keywords: ['greek yogurt', 'yogurt', 'curd', 'dahi'], label: 'yogurt', kcal: 120, proteinG: 12 },
  { keywords: ['milk', 'latte', 'cappuccino'], label: 'milk', kcal: 110, proteinG: 7 },
  { keywords: ['rice', 'biryani', 'pulao', 'fried rice'], label: 'rice', kcal: 210, proteinG: 4 },
  { keywords: ['roti', 'chapati', 'naan', 'paratha', 'flatbread', 'tortilla', 'wrap'], label: 'roti/bread', kcal: 140, proteinG: 4 },
  { keywords: ['toast', 'sourdough', 'bread', 'bagel', 'sandwich'], label: 'bread/toast', kcal: 160, proteinG: 6 },
  { keywords: ['pasta', 'noodle', 'spaghetti', 'ramen'], label: 'pasta/noodles', kcal: 270, proteinG: 9 },
  { keywords: ['potato', 'fries', 'sweet potato'], label: 'potato', kcal: 170, proteinG: 3 },
  { keywords: ['salad', 'lettuce', 'spinach', 'broccoli', 'veggie', 'vegetable', 'cucumber', 'tomato'], label: 'vegetables', kcal: 65, proteinG: 3 },
  { keywords: ['avocado'], label: 'avocado', kcal: 160, proteinG: 2 },
  { keywords: ['banana'], label: 'banana', kcal: 105, proteinG: 1 },
  { keywords: ['apple', 'orange', 'berries', 'blueberry', 'strawberry', 'kiwi', 'mango', 'fruit'], label: 'fruit', kcal: 85, proteinG: 1 },
  { keywords: ['almond', 'peanut', 'walnut', 'nut', 'cashew', 'chia', 'seed'], label: 'nuts/seeds', kcal: 170, proteinG: 6 },
  { keywords: ['peanut butter', 'almond butter'], label: 'nut butter', kcal: 190, proteinG: 7 },
  { keywords: ['burger', 'pizza', 'taco', 'burrito'], label: 'savory meal', kcal: 420, proteinG: 18 },
  { keywords: ['coffee', 'espresso', 'tea', 'matcha', 'black coffee'], label: 'coffee/tea', kcal: 15, proteinG: 0 },
  { keywords: ['smoothie', 'juice'], label: 'smoothie/juice', kcal: 180, proteinG: 5 },
  { keywords: ['beef', 'steak', 'meat', 'lamb', 'pork', 'mutton'], label: 'red meat', kcal: 290, proteinG: 30 },
  { keywords: ['cheese', 'cheddar', 'mozzarella'], label: 'cheese', kcal: 110, proteinG: 7 },
  { keywords: ['quinoa'], label: 'quinoa', kcal: 185, proteinG: 7 },
  { keywords: ['idli', 'dosa', 'upma', 'poha'], label: 'breakfast dish', kcal: 220, proteinG: 6 },
  { keywords: ['cookie', 'cake', 'chocolate', 'dessert', 'ice cream', 'brownie'], label: 'dessert', kcal: 240, proteinG: 3 },
];

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  half: 0.5,
  double: 2,
};

function detectQuantityMultiplier(text: string, keyword: string): number {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const numRegex = new RegExp(`(\\d+(?:\\.\\d+)?|one|two|three|four|five|half|double)\\s+${escaped}`, 'i');
  const match = text.match(numRegex);
  if (!match) return 1;
  const raw = match[1].toLowerCase();
  const parsed = NUMBER_WORDS[raw] ?? parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return 1;
  // Base table already assumes ~2 eggs
  if (keyword === 'egg' || keyword === 'boiled egg' || keyword === 'scrambled egg') {
    return Math.min(4, Math.max(0.5, parsed / 2));
  }
  return Math.min(3.5, Math.max(0.5, parsed));
}

export function estimateMacrosFromText(text: string): EstimatedMacros {
  const intentCheck = classifyMealIntent(text);
  if (!intentCheck.allowed) {
    return {
      kcal: 0,
      proteinG: 0,
      matchedItems: [],
      note: 'Enter a food or meal description to estimate',
      valid: false,
    };
  }

  const clean = intentCheck.sanitizedText.toLowerCase();
  let kcal = 0;
  let proteinG = 0;
  const matchedItems: string[] = [];

  for (const entry of FOOD_TABLE) {
    const foundKw = entry.keywords.find((kw) => clean.includes(kw));
    if (foundKw) {
      const mult = detectQuantityMultiplier(clean, foundKw);
      kcal += entry.kcal * mult;
      proteinG += entry.proteinG * mult;
      matchedItems.push(entry.label);
    }
  }

  if (matchedItems.length === 0) {
    // Valid food phrase (passed food intent guardrail) using a dish not in the base table
    kcal = 320;
    proteinG = 14;
    return {
      kcal,
      proteinG,
      matchedItems: [],
      note: `~${kcal} kcal · ~${proteinG}g P (est.)`,
      valid: true,
    };
  }

  const roundedKcal = Math.round(kcal / 10) * 10;
  const roundedProtein = Math.round(proteinG);
  return {
    kcal: roundedKcal,
    proteinG: roundedProtein,
    matchedItems,
    note: `~${roundedKcal} kcal · ~${roundedProtein}g P`,
    valid: true,
  };
}

export function computeBmi(weightKg: number, heightCm: number): number {
  const hM = heightCm / 100;
  if (hM <= 0 || weightKg <= 0) return 0;
  return Math.round((weightKg / (hM * hM)) * 10) / 10;
}

export function getBmiCategory(bmi: number | null | undefined): string {
  if (!bmi || bmi <= 0) return 'Not set';
  if (bmi < 18.5) return 'Underweight';
  if (bmi < 25) return 'Healthy range';
  if (bmi < 30) return 'Overweight';
  return 'Obese';
}

export function suggestWaterMl(weightKg: number | null | undefined): number {
  if (!weightKg || weightKg <= 0) return 3000;
  const raw = weightKg * 33;
  return Math.min(5500, Math.max(1500, Math.round(raw / 100) * 100));
}
