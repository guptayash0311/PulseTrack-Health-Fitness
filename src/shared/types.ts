export type GenderOption = 'male' | 'female';
export type FitnessGoal =
  | 'fat_loss'
  | 'muscle_gain'
  | 'strength'
  | 'endurance'
  | 'general_fitness';
export type ExperienceLevel = 'beginner' | 'intermediate' | 'advanced';
export type EquipmentOption = 'full_gym' | 'home_dumbbells' | 'bodyweight';
export type DietPreference = 'veg' | 'non_veg' | 'eggetarian' | 'vegan';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  photoUrl: string | null;
  waterTargetMl: number;
  weightKg: number | null;
  heightCm: number | null;
  bmi: number | null;
  bmiIsManual: boolean;
  gender: GenderOption | null;
  fitnessGoal: FitnessGoal | null;
  experienceLevel: ExperienceLevel | null;
  daysPerWeek: number | null;
  equipment: EquipmentOption | null;
  dietPreference: DietPreference | null;
  questionnaireCompleted: boolean;
  onboardingCompleted: boolean;
  isOwner?: boolean;
}

export type FeedbackType = 'suggestion' | 'bug' | 'feature';
export type FeedbackSeverity = 'low' | 'medium' | 'high';
export type FeedbackStatus = 'open' | 'in_review' | 'planned' | 'resolved';

export interface FeedbackReportDTO {
  id: number;
  userId: number;
  userEmail: string;
  userName: string | null;
  type: FeedbackType;
  category: string;
  severity: FeedbackSeverity | null;
  title: string;
  description: string;
  pageContext: string | null;
  status: FeedbackStatus;
  adminNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminOverviewDTO {
  counts: {
    users: number;
    workoutDays: number;
    workoutItems: number;
    nutritionTemplates: number;
    dailyWorkoutLogs: number;
    dailyNutritionLogs: number;
    dailyFitnessScores: number;
    feedbackReports: number;
    openFeedback: number;
  };
  users: Array<{
    id: number;
    email: string;
    displayName: string | null;
    waterTargetMl: number;
    weightKg: number | null;
    heightCm: number | null;
    bmi: number | null;
    gender: string | null;
    fitnessGoal: string | null;
    experienceLevel: string | null;
    daysPerWeek: number | null;
    equipment: string | null;
    dietPreference: string | null;
    questionnaireCompleted: boolean;
    onboardingCompleted: boolean;
    createdAt: string;
  }>;
  recentScores: Array<{
    date: string;
    userEmail: string;
    score: number;
    verdict: string;
  }>;
  feedbackReports: FeedbackReportDTO[];
}

export interface WorkoutItemDTO {
  id: number;
  workoutDayId: number;
  category: 'strength' | 'cardio';
  name: string;
  target: string;
  animationKey: string;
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
  animationKey: string;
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
