
import React, { useState, useMemo, useEffect } from 'react';
import { User, ReflectionEntry, InterventionStatus, Term, SELScore, MSCStrand, AIConfig, MCQ } from '../types';
import { analyzeReflection, getSubjectiveStarter, getTopicMCQs } from '../services/geminiService';
import { CURRICULUM_MAP, CASEL_COMPETENCIES } from '../constants';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, ResponsiveContainer, Tooltip } from 'recharts';

interface StudentViewProps {
  user: User;
  entries: ReflectionEntry[];
  onAddEntry: (entry: ReflectionEntry) => Promise<void>;
  onLogout: () => void;
  aiConfig: AIConfig;
}

const SUBMISSION_MESSAGES = [
  "Running emotional intelligence layer...",
  "Cross-referencing MCQ judgments...",
  "Applying year-specific SEL focus...",
  "Synthesizing personalized feedback...",
  "Finalizing your SEL profile..."
];

const StudentView: React.FC<StudentViewProps> = ({ user, entries, onAddEntry, onLogout, aiConfig }) => {
  const [step, setStep] = useState(1);
  const activeTerm = useMemo(() => user.selectedTerm || 'term1_1', [user.selectedTerm]);
  const [selectedTopic, setSelectedTopic] = useState<string>('');
  
  // MCQ State
  const [mcqs, setMcqs] = useState<MCQ[]>([]);
  const [currentMcqIndex, setCurrentMcqIndex] = useState(0);
  const [mcqAnswers, setMcqAnswers] = useState<Record<string, string>>({});
  const [isLoadingMcqs, setIsLoadingMcqs] = useState(false);

  // Reflection State
  const [subjectiveQuestion, setSubjectiveQuestion] = useState('How did you find today\'s session?');
  const [comment, setComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionMessageIndex, setSubmissionMessageIndex] = useState(0);
  const [showReveal, setShowReveal] = useState<{show: boolean, scores: SELScore, summary: string, band: string} | null>(null);
  const [isLoadingQuestion, setIsLoadingQuestion] = useState(false);

  const studentEntries = useMemo(() => 
    (Array.isArray(entries) ? entries : []).filter(e => e.studentName === user.name).sort((a, b) => b.timestamp - a.timestamp),
    [entries, user.name]
  );

  const yearCurriculum = CURRICULUM_MAP[user.yearGroup || 7] || CURRICULUM_MAP[7];
  const currentTopics = yearCurriculum[activeTerm] || [];
  const selectedTopicObj = currentTopics.find(t => t.topic === selectedTopic);

  useEffect(() => {
    let interval: number;
    if (isSubmitting) {
      interval = window.setInterval(() => {
        setSubmissionMessageIndex((prev) => (prev + 1) % SUBMISSION_MESSAGES.length);
      }, 1500);
    }
    return () => window.clearInterval(interval);
  }, [isSubmitting]);

  const handleTopicSelect = async (topic: string) => {
    setSelectedTopic(topic);
    setStep(2); // Move to MCQ step
    setIsLoadingMcqs(true);
    
    try {
      const [mcqList, question] = await Promise.all([
        getTopicMCQs(user.yearGroup || 7, topic),
        getSubjectiveStarter(user.yearGroup || 7, topic)
      ]);

      setMcqs(mcqList);
      setSubjectiveQuestion(question);
      
      // If no MCQs were returned, skip diagnostic step
      if (!mcqList || mcqList.length === 0) {
        setStep(3);
      }
    } catch (err) {
      console.error("Failed to load diagnostic layer", err);
      setStep(3); // Graceful fallback to reflection
    } finally {
      setIsLoadingMcqs(false);
    }
  };

  const handleMcqSelect = (optionId: string) => {
    const currentQ = mcqs[currentMcqIndex];
    if (currentQ) {
      setMcqAnswers(prev => ({ ...prev, [currentQ.id]: optionId }));
    }
  };

  const nextMcq = () => {
    if (currentMcqIndex < mcqs.length - 1) {
      setCurrentMcqIndex(prev => prev + 1);
    } else {
      setStep(3); // Proceed to Reflection
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTopic || !comment.trim() || isSubmitting) return;

    setIsSubmitting(true);
    setSubmissionMessageIndex(0);
    try {
      // Calculate MCQ stats
      const correctAnswers = mcqs.filter(q => mcqAnswers[q.id] === q.correctOption).length;
      
      const result = await analyzeReflection(
        comment, 
        user.yearGroup || 7, 
        selectedTopic, 
        { correct: correctAnswers, total: mcqs.length },
        aiConfig.reflectionInstructions
      );

      const calculatedOverall = (result.scores.selfAwareness + result.scores.selfManagement + result.scores.socialAwareness + result.scores.relationshipSkills + result.scores.responsibleDecisionMaking) / 5;
      
      let band = "Emerging";
      if (calculatedOverall >= 8.0) band = "Excellence";
      else if (calculatedOverall < 5) band = "Requires Support";

      const newEntry: ReflectionEntry = {
        id: Math.random().toString(36).substr(2, 9),
        studentId: user.id, studentName: user.name,
        teacherId: user.chosenTeacherId || 'T1',
        yearGroup: user.yearGroup || 7, term: activeTerm,
        week: selectedTopicObj?.week || 1, topicTitle: selectedTopic,
        mscStrand: (selectedTopicObj?.strand || 'Moral') as MSCStrand,
        timestamp: Date.now(), content: comment,
        scores: { ...result.scores, overall: calculatedOverall },
        mcqResults: {
          totalQuestions: mcqs.length,
          correctAnswers: correctAnswers,
          answers: mcqs.map(q => ({
            questionId: q.id,
            selectedId: mcqAnswers[q.id],
            isCorrect: mcqAnswers[q.id] === q.correctOption
          }))
        },
        interventionFlag: result.interventionFlag || calculatedOverall < 5,
        status: (result.interventionFlag || calculatedOverall < 5) ? InterventionStatus.OPEN : InterventionStatus.CLOSED,
        reviewed: false, teacherFeedback: result.suggestions.join('|')
      };

      await onAddEntry(newEntry);
      
      setShowReveal({ 
        show: true, scores: { ...result.scores, overall: calculatedOverall }, 
        summary: result.summary, band 
      });

      // Reset
      setStep(1); 
      setComment(''); 
      setSelectedTopic('');
      setMcqs([]);
      setCurrentMcqIndex(0);
      setMcqAnswers({});
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto py-8 px-4 sm:px-6 lg:px-8 space-y-8 animate-in fade-in duration-500">
      
      {/* Header Profile Card */}
      <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-sm flex flex-col md:flex-row justify-between items-center gap-6">
        <div className="flex items-center gap-5">
           <div className="w-14 h-14 bg-indigo-600 rounded-2xl flex items-center justify-center text-white text-2xl shadow-xl shadow-indigo-100">
             {user.name.charAt(0)}
           </div>
           <div>
             <h2 className="text-2xl font-black text-slate-800 tracking-tight">Hi, {user.name}</h2>
             <div className="flex items-center gap-3 mt-1">
               <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Year {user.yearGroup}</p>
               <span className="w-1 h-1 bg-slate-200 rounded-full"></span>
               <span className="px-3 py-1 bg-indigo-50 text-indigo-600 rounded-full text-[9px] font-black uppercase tracking-widest">
                 {activeTerm.replace('term', 'Term ').replace('_', '.')} Session
               </span>
             </div>
           </div>
        </div>
        <div className="flex items-center gap-4 bg-slate-50 px-6 py-3 rounded-2xl border border-slate-100">
           <i className="fas fa-info-circle text-slate-300"></i>
           <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Diagnostic Reflection Active</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Main Action Area */}
        <div className="lg:col-span-8">
          {step === 1 && (
            <div className="bg-white p-10 rounded-[3rem] border border-slate-100 shadow-sm space-y-8 h-full">
              <div className="flex items-center gap-3">
                <i className="fas fa-book-open text-indigo-600"></i>
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Choose a lesson to start your journey</span>
              </div>
              
              {currentTopics.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {currentTopics.map((item, idx) => (
                    <button key={idx} onClick={() => handleTopicSelect(item.topic)}
                      className="p-8 rounded-[2rem] bg-slate-50 border-2 border-transparent hover:border-indigo-200 text-left transition-all group relative overflow-hidden h-full flex flex-col"
                    >
                      <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                         <i className={`fas ${item.strand === 'Moral' ? 'fa-balance-scale' : item.strand === 'Social' ? 'fa-users' : 'fa-landmark'} text-5xl`}></i>
                      </div>
                      <div className="flex-1">
                        <span className="text-[8px] font-black text-slate-400 uppercase">Week {item.week} • {item.strand} Strand</span>
                        <h4 className="font-bold text-slate-800 mt-2 text-lg group-hover:text-indigo-600 transition-colors">{item.topic}</h4>
                        <p className="text-xs text-slate-400 mt-2 line-clamp-3 leading-relaxed">{item.summary}</p>
                      </div>
                      <div className="mt-4 flex items-center gap-2 text-indigo-600 text-[9px] font-black uppercase tracking-widest opacity-0 group-hover:opacity-100 -translate-x-2 group-hover:translate-x-0 transition-all">
                        Begin Diagnostic <i className="fas fa-arrow-right"></i>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="py-32 text-center space-y-4 opacity-40">
                  <i className="fas fa-calendar-times text-4xl text-slate-200"></i>
                  <p className="text-xs font-black uppercase tracking-widest">No lessons scheduled for this term</p>
                </div>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="bg-white p-10 rounded-[3rem] border border-slate-100 shadow-sm space-y-8 animate-in slide-in-from-right-4 h-full relative overflow-hidden">
               {isLoadingMcqs ? (
                 <div className="flex flex-col items-center justify-center py-32 space-y-6">
                    <div className="w-12 h-12 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
                    <p className="text-[10px] font-black text-indigo-600 uppercase tracking-[0.3em]">Preparing Diagnostic Tool...</p>
                 </div>
               ) : (
                 <div className="space-y-8">
                   <div className="flex justify-between items-center">
                     <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Part 1: Social Judgment Check</span>
                     <div className="flex gap-1">
                       {mcqs.map((_, i) => (
                         <div key={i} className={`h-1 w-8 rounded-full transition-all ${i <= currentMcqIndex ? 'bg-indigo-600' : 'bg-slate-100'}`}></div>
                       ))}
                     </div>
                   </div>

                   {mcqs[currentMcqIndex] && (
                     <>
                        <div className="p-8 bg-slate-900 rounded-[2.5rem] text-white shadow-xl relative overflow-hidden group">
                          <div className="absolute top-0 right-0 p-6 opacity-10 text-6xl"><i className="fas fa-brain"></i></div>
                          <div className="relative z-10">
                            <h3 className="font-black text-xl leading-tight mb-2">
                              {mcqs[currentMcqIndex].question}
                            </h3>
                            <div className="flex items-center gap-2 text-indigo-400 text-[9px] font-black uppercase tracking-widest">
                              <i className="fas fa-info-circle"></i> Question {currentMcqIndex + 1} of {mcqs.length}
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-4">
                          {mcqs[currentMcqIndex].options?.map((opt) => (
                            <button
                              key={opt.id}
                              onClick={() => handleMcqSelect(opt.id)}
                              className={`p-6 text-left rounded-3xl border-2 transition-all flex items-center gap-5 group ${
                                mcqAnswers[mcqs[currentMcqIndex].id] === opt.id 
                                  ? 'bg-indigo-50 border-indigo-600 text-indigo-900' 
                                  : 'bg-white border-slate-100 text-slate-600 hover:border-slate-200'
                              }`}
                            >
                              <span className={`w-8 h-8 rounded-xl flex items-center justify-center font-black text-xs shrink-0 ${
                                mcqAnswers[mcqs[currentMcqIndex].id] === opt.id ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-400 group-hover:bg-slate-200'
                              }`}>{opt.id}</span>
                              <span className="font-bold text-sm leading-relaxed">{opt.text}</span>
                            </button>
                          ))}
                        </div>

                        <div className="flex justify-between items-center pt-4">
                          <button onClick={() => setStep(1)} className="text-[9px] font-black text-slate-400 uppercase tracking-widest hover:text-slate-800 transition-colors">
                            Abandon
                          </button>
                          <button
                            onClick={nextMcq}
                            disabled={!mcqAnswers[mcqs[currentMcqIndex].id]}
                            className={`px-12 py-4 rounded-2xl font-black uppercase tracking-widest text-[10px] shadow-xl transition-all ${
                              mcqAnswers[mcqs[currentMcqIndex].id] ? 'bg-slate-900 text-white hover:bg-black' : 'bg-slate-100 text-slate-300'
                            }`}
                          >
                            {currentMcqIndex === mcqs.length - 1 ? 'Continue to Reflection' : 'Next Question'} <i className="fas fa-arrow-right ml-2"></i>
                          </button>
                        </div>
                     </>
                   )}
                   
                   {!isLoadingMcqs && mcqs.length === 0 && (
                     <div className="text-center py-20 space-y-6">
                        <i className="fas fa-exclamation-circle text-3xl text-slate-200"></i>
                        <p className="text-sm font-bold text-slate-500">Could not initialize diagnostic questions for this topic.</p>
                        <button onClick={() => setStep(3)} className="px-8 py-3 bg-indigo-600 text-white rounded-xl font-black uppercase text-[10px] tracking-widest shadow-lg">Proceed to Reflection</button>
                     </div>
                   )}
                 </div>
               )}
            </div>
          )}

          {step === 3 && (
            <div className="bg-white p-10 rounded-[3rem] border border-slate-100 shadow-sm space-y-8 animate-in slide-in-from-bottom-4 h-full">
              <div className="flex justify-between items-center">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Part 2: Personal Reflection</span>
                <div className="flex items-center gap-2 px-3 py-1 bg-indigo-50 rounded-full">
                   <span className="w-1.5 h-1.5 bg-indigo-600 rounded-full animate-pulse"></span>
                   <span className="text-[8px] font-black text-indigo-600 uppercase tracking-widest">SEL Context Logic Active</span>
                </div>
              </div>

              <div className="p-8 bg-slate-900 rounded-[2.5rem] text-white shadow-xl relative overflow-hidden group">
                <div className="absolute top-0 right-0 p-6 opacity-10 text-6xl group-hover:scale-110 transition-transform"><i className="fas fa-feather"></i></div>
                <div className="relative z-10">
                  <h3 className="font-black text-xl leading-tight mb-2">
                    {isLoadingQuestion ? "Synthesizing reflection prompt..." : subjectiveQuestion}
                  </h3>
                  <div className="flex items-center gap-2 text-indigo-400 text-[9px] font-black uppercase tracking-widest">
                    <i className="fas fa-tag"></i> {selectedTopic}
                  </div>
                </div>
              </div>

              {isSubmitting ? (
                <div className="flex flex-col items-center justify-center py-16 space-y-6">
                  <div className="w-16 h-16 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
                  <p className="text-indigo-600 font-black uppercase text-[10px] tracking-[0.3em] animate-pulse">
                    {SUBMISSION_MESSAGES[submissionMessageIndex]}
                  </p>
                </div>
              ) : (
                <>
                  <div className="space-y-4">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Your Honest Thoughts</label>
                    <textarea value={comment} onChange={(e) => setComment(e.target.value)}
                      className="w-full min-h-[200px] p-8 rounded-[2.5rem] bg-slate-50 border-2 border-slate-100 focus:border-indigo-400 focus:bg-white outline-none transition-all text-sm leading-relaxed"
                      placeholder="Share your reflection here..."
                    />
                  </div>

                  <div className="flex justify-center pt-4">
                    <button onClick={handleSubmit} disabled={isSubmitting || !comment.trim()}
                      className={`group relative px-16 py-5 rounded-[2rem] font-black uppercase tracking-widest text-xs shadow-2xl transition-all ${
                        isSubmitting || !comment.trim() ? 'bg-slate-100 text-slate-300' : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-indigo-100 hover:scale-[1.03]'
                      }`}
                    >
                      Reveal SEL Insights
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Growth Sidebar */}
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-white p-8 rounded-[2rem] border border-slate-100 shadow-sm flex flex-col h-fit">
            <h3 className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-6 flex items-center gap-2">
              <i className="fas fa-chart-line text-indigo-400"></i> My SEL Progress
            </h3>
            {studentEntries.length > 0 ? (
              <div className="space-y-6">
                <div className="h-40 w-full bg-slate-50 rounded-2xl p-4 border border-slate-100">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={[...studentEntries].slice(0, 10).reverse()}>
                      <Line type="monotone" dataKey="scores.overall" stroke="#4f46e5" strokeWidth={4} dot={{r: 4, fill: '#4f46e5', strokeWidth: 0}} activeDot={{r: 6}} />
                      <Tooltip 
                        contentStyle={{borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)', fontSize: '10px', fontWeight: 'bold'}}
                        labelStyle={{display: 'none'}}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-3">
                  {studentEntries.slice(0, 4).map(e => (
                    <div key={e.id} className="p-4 bg-slate-50/50 rounded-2xl border border-slate-100 flex items-center justify-between group hover:bg-white transition-all cursor-default">
                      <div className="flex-1 min-w-0 pr-3">
                        <p className="text-[10px] font-bold text-slate-800 truncate">{e.topicTitle}</p>
                        <span className="text-[7px] font-black text-slate-400 uppercase">{e.term.replace('term','Term ').replace('_','.')}</span>
                      </div>
                      <div className="w-9 h-9 bg-white border border-slate-100 rounded-xl flex items-center justify-center font-black text-[10px] text-indigo-600 shadow-sm group-hover:scale-110 transition-transform">
                        {(e.scores?.overall || 0).toFixed(1)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="py-20 text-center opacity-30">
                <div className="w-12 h-12 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4">
                   <i className="fas fa-seedling text-slate-300"></i>
                </div>
                <p className="text-[8px] font-black uppercase">Start reflecting to see your growth chart</p>
              </div>
            )}
          </div>

          <div className="bg-emerald-600 rounded-[2rem] p-8 text-white shadow-xl shadow-emerald-100 relative overflow-hidden group">
             <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full blur-2xl -mr-16 -mt-16 group-hover:scale-110 transition-transform"></div>
             <i className="fas fa-shield-alt text-emerald-200 mb-4 block"></i>
             <h4 className="font-black text-sm uppercase tracking-wider mb-2">Diagnostic Integrity</h4>
             <p className="text-[10px] font-medium leading-relaxed opacity-80">Triangulating MCQ responses with reflections ensures high accuracy SEL modeling.</p>
          </div>
        </div>
      </div>

      {/* REVEAL MODAL */}
      {showReveal && (
        <div className="fixed inset-0 z-[100] bg-slate-900/90 backdrop-blur-2xl flex items-center justify-center p-6 animate-in fade-in duration-500">
          <div className="bg-white rounded-[3.5rem] max-w-xl w-full p-12 text-center shadow-2xl relative overflow-hidden border border-white/20">
            <div className={`absolute top-0 inset-x-0 h-2.5 ${showReveal.band === 'Excellence' ? 'bg-emerald-500' : showReveal.band === 'Emerging' ? 'bg-indigo-500' : 'bg-red-500'}`}></div>
            
            <div className="mb-6">
              <div className={`w-20 h-20 mx-auto rounded-[2rem] flex items-center justify-center text-3xl mb-6 shadow-2xl ${
                showReveal.band === 'Excellence' ? 'bg-emerald-50 text-emerald-600' : showReveal.band === 'Emerging' ? 'bg-indigo-50 text-indigo-600' : 'bg-red-50 text-red-600'
              }`}>
                <i className={`fas ${showReveal.band === 'Excellence' ? 'fa-trophy' : showReveal.band === 'Emerging' ? 'fa-rocket' : 'fa-heartbeat'}`}></i>
              </div>
              <h2 className="text-3xl font-black text-slate-800 tracking-tight mb-2">Reflect & Reveal</h2>
              <div className="inline-flex items-center gap-2 px-4 py-2 bg-slate-50 rounded-full border border-slate-100">
                <span className={`text-[10px] font-black uppercase tracking-widest ${
                  showReveal.band === 'Excellence' ? 'text-emerald-600' : showReveal.band === 'Emerging' ? 'text-indigo-600' : 'text-red-600'
                }`}>{showReveal.band}</span>
                <span className="w-1 h-1 bg-slate-300 rounded-full"></span>
                <span className="text-[10px] font-black text-slate-400">Score: {showReveal.scores.overall.toFixed(1)} / 10</span>
              </div>
            </div>
            
            <div className="grid grid-cols-5 gap-3 mb-10">
              {CASEL_COMPETENCIES.map(c => (
                <div key={c.key} className="space-y-2">
                  <div className="w-full bg-slate-50 h-28 rounded-2xl relative overflow-hidden border border-slate-100">
                    <div className="absolute bottom-0 inset-x-0 transition-all duration-1000 ease-out" 
                         style={{ 
                           height: `${(showReveal.scores as any)[c.key] * 10}%`, 
                           backgroundColor: c.color,
                           opacity: 0.9
                         }}>
                      <div className="absolute top-0 inset-x-0 h-1 bg-white/20"></div>
                    </div>
                  </div>
                  <span className="text-[7px] font-black uppercase text-slate-400 truncate block px-1">{c.label}</span>
                </div>
              ))}
            </div>

            <div className="bg-slate-50 p-8 rounded-[2rem] text-sm font-bold text-slate-700 leading-relaxed mb-10 border border-slate-100">
              <i className="fas fa-quote-left text-slate-200 text-3xl block mb-2 opacity-50"></i>
              "{showReveal.summary}"
            </div>

            <button onClick={() => setShowReveal(null)} className="w-full py-5 bg-slate-900 text-white rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-black hover:scale-[1.02] active:scale-95 transition-all shadow-xl shadow-slate-200">
              Dismiss to Dashboard
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudentView;
