export interface LearningGoals {
  targetLevel: string; // 'A1' | 'A2' | 'B1' | 'B2' | 'C1 / IELTS'
  primaryGoal: string; // 'Tech & Job Interviews' | 'University Scholarship' | 'IELTS Exam Prep' | 'Business & Executive English' | 'Daily Conversational Fluency'
  focusSkill: string;  // 'Speaking Fluency & Pronunciation' | 'Grammar & Syntax Accuracy' | 'Professional Vocabulary & Collocations' | 'Listening Comprehension'
  personalObjective: string;
}

export type StudentPlan = 'free' | 'essential' | 'pro' | 'executive';

export interface StudentLearningStage {
  sectionNumber: number;
  sectionTitle: string;
  unitNumber: number;
  unitTitle: string;
  dayOfWeek?: string;
  dayLabelEn?: string;
  dayLabelEs?: string;
  lessonNumber: number;
  currentLessonId?: string;
  currentLessonTitle?: string;
  completedLessonsCount: number;
  totalLessonsCount: number;
  completedUnitsCount?: number;
  totalUnitsCount?: number;
  weeklyCompletionPct: number;
  currentFocus?: string;
  weakSpot?: string;
  updatedAt?: string;
}

export interface UserProfile {
  id: string;
  username?: string;
  fullName: string;
  email: string;
  phoneNumber?: string;
  dateOfBirth: string;
  country: string;
  authProvider: 'email' | 'google';
  role?: 'student' | 'admin';
  plan?: StudentPlan;
  planUpdatedAt?: string;
  planNotificationPending?: boolean;
  maxWeeklyClasses?: number;
  maxDailySessions?: number;
  dailySessionsUsed?: number;
  lastSessionDate?: string;
  profileCompleted?: boolean;
  learningGoals?: LearningGoals;
  learningStage?: StudentLearningStage;
  cefrLevel?: string;
  lastScore?: number;
  createdAt: string;
}

export const SUPPORTED_COUNTRIES = [
  'Bolivia',
  'Mexico',
  'Colombia',
  'Peru',
  'Argentina',
  'Chile',
  'Spain',
  'USA',
  'Other',
] as const;

export type SupportedCountry = (typeof SUPPORTED_COUNTRIES)[number];

export interface AuthState {
  user: UserProfile | null;
  token: string | null;
  isAuthenticated: boolean;
  isAuthModalOpen: boolean;
  authModalMode: 'signup' | 'signin' | 'recover_password' | 'reset_password' | 'complete_google_profile';
  authModalBanner: string | null;
  pendingGoogleProfile: { email: string; fullName: string } | null;
  pendingResetToken: string | null;
  pendingPlanModal: { plan: StudentPlan; planUpdatedAt?: string } | null;
  isLoading: boolean;
  error: string | null;

  openAuthModal: (
    mode?: 'signup' | 'signin' | 'recover_password' | 'reset_password' | 'complete_google_profile',
    pending?: { email: string; fullName: string; resetToken?: string },
    banner?: string | null
  ) => void;
  closeAuthModal: () => void;
  registerWithEmail: (data: {
    username: string;
    password?: string;
    fullName: string;
    email: string;
    phoneNumber: string;
    dateOfBirth: string;
    country: string;
    learningGoals?: LearningGoals;
    profileCompleted?: boolean;
  }) => Promise<void>;
  authenticateWithGoogle: (data: {
    email?: string;
    fullName?: string;
    phoneNumber?: string;
    dateOfBirth?: string;
    country?: string;
    learningGoals?: LearningGoals;
    profileCompleted?: boolean;
    credential?: string;
    idToken?: string;
  }) => Promise<{ needsProfileCompletion: boolean; user?: UserProfile; token?: string }>;
  loginWithCredentials: (data: {
    username?: string;
    email?: string;
    phoneNumber?: string;
    password?: string;
  }) => Promise<UserProfile>;
  recoverPassword: (data: {
    username: string;
    verificationContact: string;
    newPassword: string;
  }) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<{ message: string; devResetToken?: string }>;
  confirmPasswordReset: (token: string, newPassword: string) => Promise<string>;
  saveProfileGoals: (goals: LearningGoals) => Promise<UserProfile>;
  syncLearningStage: (stage: StudentLearningStage) => Promise<void>;
  ensureSessionToken: () => Promise<string | null>;
  updateUserPlan: (userId: string, plan: StudentPlan) => Promise<UserProfile>;
  checkAndIncrementSessionQuota: () => { allowed: boolean; remaining: number | 'unlimited'; used: number; max: number };
  syncWithServer: () => Promise<void>;
  ackPlanNotification: () => Promise<void>;
  dismissPlanModal: () => void;
  updateUserStats: (cefrLevel: string, lastScore: number) => void;
  signOut: () => void;
}
