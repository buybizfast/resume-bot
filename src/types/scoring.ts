/** One thing we checked, the points it gave, and what we saw. */
export interface ScoreCheck {
  label: string;
  earned: number;
  possible: number;
  evidence: string;
}

export interface CategoryScore {
  score: number;
  /** 0 means there was nothing to score, so the category is left out of the total. */
  maxScore: number;
  checks: ScoreCheck[];
}

export interface ATSScoreResult {
  /** 0 to 100: points earned out of the points that could be scored. */
  totalScore: number;
  breakdown: {
    keywordMatch: CategoryScore;
    experienceRelevance: CategoryScore;
    sectionStructure: CategoryScore;
    measurableImpact: CategoryScore;
    formattingQuality: CategoryScore;
    completeness: CategoryScore;
  };
  matchedKeywords: string[];
  missingKeywords: string[];
  suggestions: Suggestion[];
  /** Things the reader should know about how far to trust this score. */
  notes: string[];
}

export interface Suggestion {
  priority: 'high' | 'medium' | 'low';
  category: string;
  message: string;
  action: string;
}
