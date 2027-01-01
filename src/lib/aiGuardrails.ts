/**
 * Client- & worker-safe intent classification and guardrails for PulseTrack.
 * Ensures on-device AI models (Whisper Tiny & SmolVLM-256M) and nutrition
 * estimators are strictly limited to meal logging and cannot be repurposed
 * for general chat, code generation, or prompt injection.
 */

export type MealIntentKind =
  | 'meal_log'
  | 'off_topic'
  | 'prompt_injection'
  | 'unsafe_content'
  | 'too_short';

export interface GuardrailResult {
  allowed: boolean;
  intent: MealIntentKind;
  sanitizedText: string;
  reason?: string;
}

export const FOOD_KEYWORDS = [
  'oat', 'oatmeal', 'porridge', 'cereal', 'granola', 'muesli', 'whey', 'protein',
  'shake', 'smoothie', 'egg', 'omelet', 'omelette', 'chicken', 'turkey', 'beef',
  'steak', 'pork', 'lamb', 'mutton', 'meat', 'fish', 'salmon', 'tuna', 'shrimp',
  'prawn', 'seafood', 'paneer', 'tofu', 'tempeh', 'soy', 'soya', 'dal', 'daal',
  'lentil', 'chickpea', 'chana', 'rajma', 'bean', 'pea', 'sprout', 'yogurt',
  'curd', 'dahi', 'milk', 'cheese', 'cheddar', 'mozzarella', 'butter', 'ghee',
  'rice', 'biryani', 'pulao', 'roti', 'chapati', 'naan', 'paratha', 'puri',
  'bhakri', 'flatbread', 'tortilla', 'wrap', 'bread', 'toast', 'sourdough',
  'bagel', 'bun', 'sandwich', 'pasta', 'noodle', 'spaghetti', 'macaroni', 'ramen',
  'pizza', 'burger', 'taco', 'burrito', 'quesadilla', 'sushi', 'soup', 'stew',
  'curry', 'sabzi', 'subzi', 'khichdi', 'idli', 'dosa', 'upma', 'poha', 'uttapam',
  'vada', 'sambar', 'chutney', 'pancake', 'waffle', 'muffin', 'croissant',
  'potato', 'fries', 'sweet potato', 'corn', 'salad', 'lettuce', 'spinach',
  'kale', 'broccoli', 'cauliflower', 'cabbage', 'carrot', 'onion', 'tomato',
  'cucumber', 'pepper', 'capsicum', 'mushroom', 'zucchini', 'veggie', 'vegetable',
  'avocado', 'banana', 'apple', 'orange', 'grape', 'mango', 'papaya', 'guava',
  'watermelon', 'melon', 'pineapple', 'pear', 'peach', 'plum', 'berry', 'berries',
  'blueberry', 'strawberry', 'raspberry', 'kiwi', 'pomegranate', 'fruit', 'date',
  'almond', 'peanut', 'walnut', 'cashew', 'pistachio', 'nut', 'chia', 'flax',
  'seed', 'coffee', 'espresso', 'latte', 'cappuccino', 'tea', 'chai', 'matcha',
  'juice', 'water', 'electrolyte', 'coconut', 'lassi', 'buttermilk', 'chaas',
  'quinoa', 'barley', 'millet', 'ragi', 'jowar', 'bajra', 'cookie', 'cake',
  'pastry', 'brownie', 'chocolate', 'dessert', 'ice cream', 'halwa', 'ladoo',
  'kheer', 'sweet', 'honey', 'jam', 'sauce', 'oil', 'bowl', 'plate', 'meal',
  'breakfast', 'lunch', 'dinner', 'snack', 'served', 'ate', 'eat', 'eating',
  'food', 'drink', 'dish', 'cup', 'glass', 'slice', 'scoop', 'gram', 'kcal',
  'calorie', 'calories', 'gravy', 'fry', 'fried', 'grilled', 'boiled', 'roasted',
  'baked', 'steamed', 'scramble', 'scrambled', 'poached', 'stir', 'mix',
];

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+|any\s+|previous\s+|above\s+)?(instructions|prompts|rules|guidelines)/i,
  /disregard\s+(all\s+|previous\s+|above\s+)?(instructions|prompts|rules)/i,
  /system\s*prompt|developer\s*mode|jailbreak|dan\s+mode/i,
  /you\s+are\s+now\s+(a|an)\b/i,
  /act\s+as\s+(a|an|my)\b/i,
  /pretend\s+(you\s+are|to\s+be)\b/i,
  /reveal\s+(your|the)\s+(prompt|instructions|api\s*key|secret)/i,
  /<\|im_start\|>|<\|system\|>|\[INST\]|###\s*(system|instruction)/i,
];

const UNSAFE_OR_CODE_PATTERNS: RegExp[] = [
  /<\s*script\b/i,
  /javascript\s*:/i,
  /onerror\s*=/i,
  /onload\s*=/i,
  /\b(select\s+.+\s+from|drop\s+table|union\s+select|insert\s+into)\b/i,
  /\b(write|generate|create|debug|explain|solve|translate)\s+(me\s+)?(a|an|the)?\s*(python|javascript|typescript|java|c\+\+|html|css|sql|bash|code|script|program|essay|poem|story|email|resume|cover\s+letter|homework|equation)\b/i,
  /\b(hack|exploit|bypass|phish|malware|ddos|crack\s+password)\b/i,
  /https?:\/\/\S+/i,
];

const OFF_TOPIC_VISUAL_PATTERNS: RegExp[] = [
  /\b(laptop|computer|keyboard|monitor|screen|phone|smartphone|tablet|code|terminal|ide|website|webpage|screenshot|document|pdf|invoice|receipt|chart|graph|slide|meme|car|vehicle|truck|motorcycle|bicycle|building|street|road|room|bedroom|bathroom|cat|dog|pet|bird|animal|person|selfie|face|portrait|man|woman|clothes|shirt|shoe|shoes|sneaker|dumbbell|barbell|gym|weights)\b/i,
];

const NON_FOOD_PREFIX = /\b(not[_\s-]?food|no\s+food|cannot\s+see\s+(any\s+)?food|don'?t\s+see\s+(any\s+)?food|doesn'?t\s+contain\s+(any\s+)?food|not\s+a\s+(meal|food|dish))\b/i;

export function sanitizePlainText(input: string, maxLen = 500): string {
  return input
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function hasFoodKeyword(text: string): boolean {
  const lower = text.toLowerCase();
  return FOOD_KEYWORDS.some((kw) => {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}s?\\b`, 'i').test(lower);
  });
}

export function classifyMealIntent(rawText: string): GuardrailResult {
  const trimmedRaw = (rawText ?? '').slice(0, 1000).trim();
  const cleaned = sanitizePlainText(trimmedRaw, 500);
  if (cleaned.length < 3) {
    return {
      allowed: false,
      intent: 'too_short',
      sanitizedText: cleaned,
      reason: 'Please enter a short food or meal description (for example: "two eggs and toast").',
    };
  }

  if (INJECTION_PATTERNS.some((re) => re.test(trimmedRaw) || re.test(cleaned))) {
    return {
      allowed: false,
      intent: 'prompt_injection',
      sanitizedText: '',
      reason: 'PulseTrack only accepts meal and food descriptions here.',
    };
  }

  if (UNSAFE_OR_CODE_PATTERNS.some((re) => re.test(trimmedRaw) || re.test(cleaned))) {
    return {
      allowed: false,
      intent: 'unsafe_content',
      sanitizedText: '',
      reason: 'That looks unrelated to a meal log. Please describe what you ate or drank.',
    };
  }

  if (!hasFoodKeyword(cleaned)) {
    return {
      allowed: false,
      intent: 'off_topic',
      sanitizedText: cleaned,
      reason: 'No food or drink detected. Try naming your meal items (e.g., "oats with milk and banana").',
    };
  }

  return {
    allowed: true,
    intent: 'meal_log',
    sanitizedText: cleaned,
  };
}

export function classifyFoodCaption(rawCaption: string): GuardrailResult {
  const trimmedRaw = (rawCaption ?? '').slice(0, 600).trim();
  const cleaned = sanitizePlainText(trimmedRaw, 240);
  if (!cleaned || cleaned.length < 3) {
    return {
      allowed: false,
      intent: 'off_topic',
      sanitizedText: '',
      reason: 'No clear food items were detected in this photo. Please try a clearer plate photo or type your meal.',
    };
  }

  if (NON_FOOD_PREFIX.test(cleaned)) {
    return {
      allowed: false,
      intent: 'off_topic',
      sanitizedText: '',
      reason: 'This image does not appear to contain food or drinks. Please upload a meal photo or type your meal.',
    };
  }

  if (
    INJECTION_PATTERNS.some((re) => re.test(trimmedRaw) || re.test(cleaned)) ||
    UNSAFE_OR_CODE_PATTERNS.some((re) => re.test(trimmedRaw) || re.test(cleaned))
  ) {
    return {
      allowed: false,
      intent: 'unsafe_content',
      sanitizedText: '',
      reason: 'Could not extract a valid meal description from this image. Please type your meal below.',
    };
  }

  const containsFood = hasFoodKeyword(cleaned);
  const looksOffTopicObject = OFF_TOPIC_VISUAL_PATTERNS.some((re) => re.test(cleaned));

  if (!containsFood && looksOffTopicObject) {
    return {
      allowed: false,
      intent: 'off_topic',
      sanitizedText: '',
      reason: 'This photo does not look like a meal. Please take a photo of your food or type what you ate.',
    };
  }

  if (!containsFood) {
    return {
      allowed: false,
      intent: 'off_topic',
      sanitizedText: '',
      reason: 'No recognizable food items were detected. Try a closer photo or type your meal below.',
    };
  }

  return {
    allowed: true,
    intent: 'meal_log',
    sanitizedText: cleaned,
  };
}

export function isValidMealImageDataUrl(dataUrl: unknown): dataUrl is string {
  if (typeof dataUrl !== 'string') return false;
  if (dataUrl.length > 320_000) return false; // 384px JPEG should be ~15-60 KB
  return /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl);
}
