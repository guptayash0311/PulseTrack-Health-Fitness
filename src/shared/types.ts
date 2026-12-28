export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  photoUrl: string | null;
  waterTargetMl: number;
}

export interface WorkoutItemDTO {
  id: number;
  workoutDayId: number;
  category: 'strength' | 'cardio';
  name: string;
  target: string;
  sortOrder: number;
  isActive: boolean;
  completed?: boolean;
  completedAt?: string | null;
}

export interface WorkoutDayDTO {
  id: number;
  dayOfWeek: number; // 0 = Sun, 1 = Mon, ..., 6 = Sat
  title: string;
  subtitle: string | null;
  isRestDay: boolean;
  items: WorkoutItemDTO[];
}

export interface NutritionItemDTO {
  id: number;
  kind: 'routine' | 'meal' | 'water';
  title: string;
  subtitle: string | null;
  sortOrder: number;
  isActive: boolean;
  completed: boolean;
  inputSource: 'check' | 'text' | 'voice' | 'photo' | null;
  logText: string | null;
  aiNote: string | null;
  waterMl: number;
  updatedAt: string | null;
}

export interface FitnessScoreDTO {
  date: string;
  score: number;
  workoutScore: number;
  nutritionScore: number;
  hydrationScore: number;
  verdict: string;
  tips: string[];
  compactContext: string;
  evaluatedAt: string;
}

export interface DailyStateResponse {
  date: string;
  dayOfWeek: number;
  user: UserProfile;
  workoutDay: WorkoutDayDTO | null;
  nutritionItems: NutritionItemDTO[];
  score: FitnessScoreDTO | null;
}
