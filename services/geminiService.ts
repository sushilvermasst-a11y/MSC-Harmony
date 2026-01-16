
import { GoogleGenAI, Type } from "@google/genai";
import { SELScore, YearGroup, ReflectionEntry, MCQ } from "../types";

function extractJSON(text: string) {
  if (!text) return {};
  try {
    const trimmed = text.trim();
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      return JSON.parse(trimmed);
    }
    const match = text.match(/\[[\s\S]*\]/) || text.match(/\{[\s\S]*\}/);
    if (match) {
      return JSON.parse(match[0]);
    }
    return {};
  } catch (e) {
    console.error("JSON Extraction Error:", e);
    return {};
  }
}

export const getTopicMCQs = async (year: number, topic: string): Promise<MCQ[]> => {
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    let selFocus = "";
    if (year === 7) selFocus = "Self & Social Awareness";
    if (year === 8) selFocus = "Empathy & Relationship Skills";
    if (year === 9) selFocus = "Responsible Decision-Making";
    if (year === 10) selFocus = "Comprehensive SEL Integration";

    const prompt = `Generate 4 diagnostic MCQs for a Year ${year} student on: ${topic}. 
    Focus: ${selFocus}. 
    Return a JSON array of objects: [{id, question, options:[{id, text}], correctOption, selRational}]. 
    Assess judgment, not recall. Keep it fast and simple.`;

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: { responseMimeType: "application/json" }
    });
    
    const data = extractJSON(response.text || '[]');
    return Array.isArray(data) ? data : [];
  } catch (e) {
    console.error("MCQ Generation Error:", e);
    return [];
  }
};

export const getSubjectiveStarter = async (year: number, topic: string): Promise<string> => {
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    const prompt = `Student mentor role. Year ${year}. Topic: ${topic}.
    Provide one reflection question and one sentence starter. Max 40 words total. 
    Format: [Question] [Starter]`;

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt
    });
    return response.text || "How did today's lesson impact you? You could start with: 'Today I learned...'";
  } catch (e) {
    return "What was your main takeaway? Try starting with: 'I felt that...'";
  }
};

export const analyzeReflection = async (
  text: string, 
  yearGroup: YearGroup, 
  lessonTopic: string, 
  mcqResults: { correct: number; total: number },
  customInstructions?: string
): Promise<{ scores: SELScore; interventionFlag: boolean; summary: string; suggestions: string[] }> => {
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    
    const prompt = `Analyze Year ${yearGroup} student reflection.
    TOPIC: ${lessonTopic}
    TEXT: "${text}"
    MCQ: ${mcqResults.correct}/${mcqResults.total}
    
    ${customInstructions ? `EXTRA_CONTEXT: ${customInstructions}` : ''}
    
    Score 1-10 on CASEL areas. Intervention if avg < 5.
    Return JSON: {selfAwareness, selfManagement, socialAwareness, relationshipSkills, responsibleDecisionMaking, interventionFlag, summary, suggestions:[4 strategies]}`;

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: { 
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            selfAwareness: { type: Type.NUMBER },
            selfManagement: { type: Type.NUMBER },
            socialAwareness: { type: Type.NUMBER },
            relationshipSkills: { type: Type.NUMBER },
            responsibleDecisionMaking: { type: Type.NUMBER },
            interventionFlag: { type: Type.BOOLEAN },
            summary: { type: Type.STRING },
            suggestions: { type: Type.ARRAY, items: { type: Type.STRING } }
          },
          required: ["selfAwareness", "selfManagement", "socialAwareness", "relationshipSkills", "responsibleDecisionMaking", "interventionFlag", "summary", "suggestions"]
        }
      }
    });

    const data = extractJSON(response.text || '{}');
    
    const scores: SELScore = {
      selfAwareness: data.selfAwareness || 5,
      selfManagement: data.selfManagement || 5,
      socialAwareness: data.socialAwareness || 5,
      relationshipSkills: data.relationshipSkills || 5,
      responsibleDecisionMaking: data.responsibleDecisionMaking || 5,
      overall: 0 
    };

    return { 
      scores, 
      interventionFlag: data.interventionFlag || false, 
      summary: data.summary || "Insight captured.", 
      suggestions: data.suggestions || ["Review goals.", "Peer talk.", "Visual aid.", "Teacher check."]
    };
  } catch (error) {
    console.error("Analysis Error:", error);
    return {
      scores: { selfAwareness: 5, selfManagement: 5, socialAwareness: 5, relationshipSkills: 5, responsibleDecisionMaking: 5, overall: 5 },
      interventionFlag: false,
      summary: "Reflection saved.",
      suggestions: ["Scaffolding suggested."]
    };
  }
};

export const getStrategyDeepDive = async (strategy: string, studentName: string, context: string): Promise<string> => {
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    const prompt = `Deep dive: "${strategy}" for ${studentName} in "${context}".
    Include: 1. UDL basis, 2. Steps, 3. Impact. Max 120 words.`;
    const res = await ai.models.generateContent({ model: "gemini-3-flash-preview", contents: prompt });
    return res.text || "Insight unavailable.";
  } catch (e) { return "Analysis failed."; }
};

export const getGlobalSELInsights = async (): Promise<any[]> => {
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    // Using Pro for high-quality research grounding
    const res = await ai.models.generateContent({
      model: 'gemini-3-pro-preview',
      contents: `Research and provide 4 real-world secondary school SEL success stories or global strategies. Focus on evidence-based impact. Include location and specific framework (e.g., CASEL, RULER).`,
      config: { tools: [{ googleSearch: {} }] }
    });
    
    const structured = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Convert this research into a JSON array of objects with keys: title, location, description, url. 
      Ensure URLs are extracted from the grounding metadata if available. 
      Content: ${res.text}`,
      config: { responseMimeType: "application/json" }
    });
    return extractJSON(structured.text || "[]");
  } catch (e) { 
    console.error("Global Insights Error:", e);
    return []; 
  }
};
