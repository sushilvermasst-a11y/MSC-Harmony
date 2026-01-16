
export enum UserRole {
  STUDENT = 'STUDENT',
  TEACHER = 'TEACHER',
  LEADER = 'LEADER'
}

export enum InterventionStatus {
  OPEN = 'OPEN',
  CLOSED = 'CLOSED',
  EMERGING = 'EMERGING',
  EXCELLENCE = 'EXCELLENCE'
}

export type MSCStrand = 'Moral' | 'Social' | 'Cultural';
export type YearGroup = 7 | 8 | 9 | 10;
export type Term = 'term1_1' | 'term1_2' | 'term2_1' | 'term2_2' | 'term3_1' | 'term3_2';

export interface SELScore {
  selfAwareness: number;
  selfManagement: number;
  socialAwareness: number;
  relationshipSkills: number;
  responsibleDecisionMaking: number;
  overall: number;
}

export interface MCQ {
  id: string;
  question: string;
  options: {
    id: 'A' | 'B' | 'C' | 'D';
    text: string;
  }[];
  correctOption: 'A' | 'B' | 'C' | 'D';
  selRational: string;
}

export interface ReflectionEntry {
  id: string;
  studentId: string;
  studentName: string;
  teacherId: string;
  yearGroup: number;
  term: Term;
  week: number;
  topicTitle: string;
  mscStrand: MSCStrand;
  timestamp: number;
  content: string;
  scores: SELScore;
  mcqResults?: {
    totalQuestions: number;
    correctAnswers: number;
    answers: { questionId: string; selectedId: string; isCorrect: boolean }[];
  };
  interventionFlag: boolean;
  reviewed: boolean;
  status: InterventionStatus;
  teacherFeedback?: string;
}

export interface User {
  id: string;
  name: string;
  role: UserRole;
  chosenTeacherId?: string;
  yearGroup?: YearGroup;
  selectedTerm?: Term;
}

export interface AIConfig {
  reflectionInstructions: string;
  reportInstructions: string;
}

export interface AppState {
  currentUser: User | null;
  entries: ReflectionEntry[];
  users: User[];
  syncId: string | null;
  aiConfig: AIConfig;
}
