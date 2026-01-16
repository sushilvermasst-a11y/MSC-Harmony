import React, { useState, useMemo, useEffect } from 'react';
import { User, ReflectionEntry, UserRole, YearGroup, Term, AIConfig, SELScore } from '../types';
import { YEAR_7_STUDENT_TEACHER_MAP, YEAR_8_STUDENT_TEACHER_MAP, YEAR_9_STUDENT_TEACHER_MAP, YEAR_10_STUDENT_TEACHER_MAP, CASEL_COMPETENCIES } from '../constants';
import { getStrategyDeepDive, getGlobalSELInsights } from '../services/geminiService';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, 
  LineChart, Line, Radar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  AreaChart, Area
} from 'recharts';

interface TeacherViewProps {
  user: User;
  entries: ReflectionEntry[];
  syncId: string | null;
  onLogout: () => void;
  aiConfig: AIConfig;
  onUpdateAiConfig: (config: AIConfig) => void;
}

type TabType = 'my_students' | 'students' | 'alerts' | 'cohort_analytics' | 'global_strategies' | 'settings';

const TERMS: { id: Term | 'ALL', label: string }[] = [
  { id: 'ALL', label: 'All Terms' },
  { id: 'term1_1', label: 'T 1.1' },
  { id: 'term1_2', label: 'T 1.2' },
  { id: 'term2_1', label: 'T 2.1' },
  { id: 'term2_2', label: 'T 2.2' },
  { id: 'term3_1', label: 'T 3.1' },
  { id: 'term3_2', label: 'T 3.2' },
];

const getScoreStatus = (score: number) => {
  if (score === 0) return { label: 'No Data', color: 'bg-slate-300', text: 'text-slate-400', border: 'border-slate-100', bg: 'bg-slate-50', icon: 'fa-minus' };
  if (score < 5.0) return { label: 'Requires Support', color: 'bg-red-500', text: 'text-red-600', border: 'border-red-200', bg: 'bg-red-50', icon: 'fa-exclamation-circle' };
  if (score < 8.0) return { label: 'Emerging', color: 'bg-amber-500', text: 'text-amber-600', border: 'border-amber-200', bg: 'bg-amber-50', icon: 'fa-chart-line' };
  return { label: 'Excellence', color: 'bg-emerald-500', text: 'text-emerald-600', border: 'border-emerald-200', bg: 'bg-emerald-50', icon: 'fa-award' };
};

const getStrategyIcon = (title: string, description: string) => {
  const content = (title + ' ' + description).toLowerCase();
  if (content.includes('udl') || content.includes('universal')) return 'fa-universal-access';
  if (content.includes('intervention') || content.includes('support')) return 'fa-hand-holding-heart';
  if (content.includes('framework') || content.includes('system')) return 'fa-project-diagram';
  if (content.includes('assessment') || content.includes('metric')) return 'fa-clipboard-check';
  if (content.includes('casel') || content.includes('ruler')) return 'fa-shapes';
  if (content.includes('success') || content.includes('impact')) return 'fa-star';
  return 'fa-lightbulb';
};

const TeacherView: React.FC<TeacherViewProps> = ({ user, entries, syncId, onLogout, aiConfig, onUpdateAiConfig }) => {
  const isLeader = user.role === UserRole.LEADER;
  const [activeTab, setActiveTab] = useState<TabType>('my_students');
  const [selectedTerm, setSelectedTerm] = useState<Term | 'ALL'>('ALL');
  const [yearFilter, setYearFilter] = useState<YearGroup | 'ALL'>('ALL');
  const [selectedStudent, setSelectedStudent] = useState<string | null>(null);
  
  const [searchQuery, setSearchQuery] = useState('');
  const [isDeepDiving, setIsDeepDiving] = useState(false);
  const [deepDiveData, setDeepDiveData] = useState<{ title: string; content: string; sourceUrl?: string } | null>(null);
  const [globalTrends, setGlobalTrends] = useState<any[]>([]);
  const [isLoadingGlobal, setIsLoadingGlobal] = useState(false);
  const [tempConfig, setTempConfig] = useState<AIConfig>(aiConfig);

  useEffect(() => { setTempConfig(aiConfig); }, [aiConfig]);

  const processedData = useMemo(() => {
    const rawEntries = Array.isArray(entries) ? entries : [];
    let filtered = isLeader ? rawEntries : rawEntries.filter(e => e.teacherId === user.id);
    if (yearFilter !== 'ALL') filtered = filtered.filter(e => e.yearGroup === yearFilter);
    if (selectedTerm !== 'ALL') filtered = filtered.filter(e => e.term === selectedTerm);
    return filtered;
  }, [entries, isLeader, user.id, yearFilter, selectedTerm]);

  const studentStats = useMemo(() => {
    const stats: Record<string, any> = {};
    processedData.forEach(e => {
      if (!stats[e.studentName]) {
        stats[e.studentName] = {
          name: e.studentName,
          totalScore: 0,
          count: 0,
          entries: [],
          year: e.yearGroup,
          flags: 0,
          competencies: { selfAwareness: 0, selfManagement: 0, socialAwareness: 0, relationshipSkills: 0, responsibleDecisionMaking: 0 }
        };
      }
      stats[e.studentName].totalScore += e.scores.overall;
      stats[e.studentName].count += 1;
      stats[e.studentName].entries.push(e);
      stats[e.studentName].competencies.selfAwareness += e.scores.selfAwareness;
      stats[e.studentName].competencies.selfManagement += e.scores.selfManagement;
      stats[e.studentName].competencies.socialAwareness += e.scores.socialAwareness;
      stats[e.studentName].competencies.relationshipSkills += e.scores.relationshipSkills;
      stats[e.studentName].competencies.responsibleDecisionMaking += e.scores.responsibleDecisionMaking;
      if (e.scores.overall < 5.0 || e.interventionFlag) stats[e.studentName].flags += 1;
    });

    return Object.values(stats).map(s => ({
      ...s,
      avg: s.totalScore / s.count,
      competencyAvg: {
        selfAwareness: s.competencies.selfAwareness / s.count,
        selfManagement: s.competencies.selfManagement / s.count,
        socialAwareness: s.competencies.socialAwareness / s.count,
        relationshipSkills: s.competencies.relationshipSkills / s.count,
        responsibleDecisionMaking: s.competencies.responsibleDecisionMaking / s.count
      },
      entries: [...s.entries].sort((a: any, b: any) => a.timestamp - b.timestamp)
    })).sort((a, b) => a.name.localeCompare(b.name));
  }, [processedData]);

  const priorityCount = useMemo(() => {
    return studentStats.filter(s => s.avg < 5.0 || s.flags > 0).length;
  }, [studentStats]);

  const assignedRoster = useMemo(() => {
    const maps = [
      { yg: 7, map: YEAR_7_STUDENT_TEACHER_MAP },
      { yg: 8, map: YEAR_8_STUDENT_TEACHER_MAP },
      { yg: 9, map: YEAR_9_STUDENT_TEACHER_MAP },
      { yg: 10, map: YEAR_10_STUDENT_TEACHER_MAP }
    ];
    let roster: any[] = [];
    maps.forEach(({ yg, map }) => {
      if (yearFilter !== 'ALL' && yearFilter !== (yg as any)) return;
      Object.entries(map).forEach(([name, tid]) => {
        if (isLeader || tid === user.id) {
          const stats = studentStats.find(s => s.name === name);
          roster.push({
            name,
            year: yg,
            avg: stats?.avg || 0,
            count: stats?.count || 0,
            isCritical: stats ? stats.avg < 5.0 || stats.flags > 0 : false
          });
        }
      });
    });
    return roster.sort((a, b) => a.name.localeCompare(b.name));
  }, [user.id, isLeader, yearFilter, studentStats]);

  const currentStudentData = useMemo(() => 
    studentStats.find(s => s.name === selectedStudent), 
    [studentStats, selectedStudent]
  );

  const radarData = useMemo(() => {
    if (!currentStudentData) return [];
    const comps = currentStudentData.competencyAvg;
    return [
      { subject: 'Self-Awareness', A: comps.selfAwareness, fullMark: 10 },
      { subject: 'Self-Management', A: comps.selfManagement, fullMark: 10 },
      { subject: 'Social Awareness', A: comps.socialAwareness, fullMark: 10 },
      { subject: 'Relationship Skills', A: comps.relationshipSkills, fullMark: 10 },
      { subject: 'Decision-Making', A: comps.responsibleDecisionMaking, fullMark: 10 },
    ];
  }, [currentStudentData]);

  const barData = useMemo(() => {
    if (!currentStudentData) return [];
    const comps = currentStudentData.competencyAvg;
    return [
      { name: 'Self-Aware', val: comps.selfAwareness, color: CASEL_COMPETENCIES[0].color },
      { name: 'Self-Mgmt', val: comps.selfManagement, color: CASEL_COMPETENCIES[1].color },
      { name: 'Social', val: comps.socialAwareness, color: CASEL_COMPETENCIES[2].color },
      { name: 'Relationship', val: comps.relationshipSkills, color: CASEL_COMPETENCIES[3].color },
      { name: 'Decision', val: comps.responsibleDecisionMaking, color: CASEL_COMPETENCIES[4].color },
    ];
  }, [currentStudentData]);

  const termAvgData = useMemo(() => {
    const termScores: Record<string, { total: number, count: number }> = {};
    const academicTerms = ['term1_1', 'term1_2', 'term2_1', 'term2_2', 'term3_1', 'term3_2'];
    academicTerms.forEach(t => termScores[t] = { total: 0, count: 0 });
    const baseEntries = isLeader ? entries : entries.filter(e => e.teacherId === user.id);
    baseEntries.forEach(e => {
      if (yearFilter === 'ALL' || e.yearGroup === yearFilter) {
        if (termScores[e.term]) {
          termScores[e.term].total += e.scores.overall;
          termScores[e.term].count += 1;
        }
      }
    });
    return academicTerms.map(t => ({
      name: t.replace('term', '').replace('_', '.'),
      val: termScores[t].count > 0 ? termScores[t].total / termScores[t].count : 0,
      count: termScores[t].count
    }));
  }, [entries, isLeader, user.id, yearFilter]);

  const fetchGlobalTrends = async () => {
    setIsLoadingGlobal(true);
    try {
      const trends = await getGlobalSELInsights();
      setGlobalTrends(trends);
    } catch (e) { console.error(e); } finally { setIsLoadingGlobal(false); }
  };

  const handleDeepDive = async (strategy: string, studentName?: string, context?: string, sourceUrl?: string) => {
    setIsDeepDiving(true);
    setDeepDiveData({ title: strategy, content: "", sourceUrl });
    try {
      const targetName = studentName || "the current cohort";
      const targetContext = context || currentStudentData?.entries[0]?.content || 'General Education Framework';
      const content = await getStrategyDeepDive(strategy, targetName, targetContext);
      setDeepDiveData({ title: strategy, content, sourceUrl });
    } catch (e) { setDeepDiveData({ title: strategy, content: "Pedagogical analysis unavailable.", sourceUrl }); }
    finally { setIsDeepDiving(false); }
  };

  const downloadCSV = () => {
    const headers = ['Name', 'Year', 'Term', 'Topic', 'Strand', 'Self-Aware', 'Self-Mgmt', 'Social', 'Relationship', 'Decision', 'Overall'];
    const rows = processedData.map(e => [
      e.studentName, e.yearGroup, e.term, e.topicTitle, e.mscStrand,
      e.scores.selfAwareness, e.scores.selfManagement, e.scores.socialAwareness, e.scores.relationshipSkills, e.scores.responsibleDecisionMaking, e.scores.overall
    ]);
    const csvContent = [headers, ...rows].map(r => r.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `SEL_Evidence_${selectedTerm}_${new Date().toLocaleDateString()}.csv`;
    link.click();
  };

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-white p-4 rounded-2xl shadow-2xl border border-slate-100 flex flex-col gap-1">
          <p className="text-[10px] font-black text-slate-800 uppercase tracking-widest">{label}</p>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-indigo-600"></span>
            <p className="text-sm font-bold text-slate-600">Avg Score: {payload[0].value.toFixed(2)}</p>
          </div>
          {payload[0].payload.count !== undefined && (
            <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{payload[0].payload.count} Reflections</p>
          )}
        </div>
      );
    }
    return null;
  };

  const DistributionTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-slate-900 text-white p-4 rounded-2xl shadow-2xl border border-slate-700 flex flex-col gap-1">
          <p className="text-[10px] font-black uppercase tracking-widest opacity-60">Student Identifier</p>
          <p className="text-sm font-black tracking-tight">{label}</p>
          <div className="h-px bg-white/10 my-2"></div>
          <p className="text-xl font-black text-indigo-400">{payload[0].value.toFixed(2)}</p>
          <p className="text-[9px] font-black uppercase tracking-widest opacity-60">Cumulative SEL Average</p>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="max-w-7xl mx-auto py-8 px-4 sm:px-6 lg:px-8 space-y-8 animate-in fade-in duration-500">
      
      {/* Priority Alert Banner */}
      {priorityCount > 0 && (
        <div className="bg-rose-600 text-white px-8 py-4 rounded-3xl shadow-xl flex items-center justify-between animate-in slide-in-from-top-4">
          <div className="flex items-center gap-4">
             <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center text-xl">
               <i className="fas fa-exclamation-triangle animate-pulse"></i>
             </div>
             <div>
               <p className="text-xs font-black uppercase tracking-widest opacity-80 leading-none">High Priority Attention</p>
               <h4 className="text-sm font-black mt-1">{priorityCount} student{priorityCount > 1 ? 's' : ''} require immediate support or intervention.</h4>
             </div>
          </div>
          <button 
            onClick={() => setActiveTab('alerts')}
            className="px-6 py-2 bg-white text-rose-600 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-rose-50 transition-colors shadow-lg shadow-rose-900/20"
          >
            Review Critical Logs
          </button>
        </div>
      )}

      {/* Strategy Modal */}
      {deepDiveData && (
        <div className="fixed inset-0 z-[100] bg-slate-900/80 backdrop-blur-md flex items-center justify-center p-6">
          <div className="bg-white rounded-[2.5rem] max-w-2xl w-full p-10 shadow-2xl overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in duration-300">
            <div className="flex justify-between items-start mb-6">
              <div>
                <h3 className="text-2xl font-black text-slate-800 tracking-tight">{deepDiveData.title}</h3>
                <p className="text-[9px] font-black text-indigo-600 uppercase tracking-widest mt-1">AI-Synthesized Pedagogical Report</p>
              </div>
              <button onClick={() => setDeepDiveData(null)} className="w-10 h-10 rounded-full bg-slate-50 flex items-center justify-center text-slate-400 hover:text-red-500 transition-colors">
                <i className="fas fa-times"></i>
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 prose prose-slate max-w-none text-sm leading-relaxed mb-8">
              {isDeepDiving ? (
                <div className="space-y-6">
                  <div className="flex items-center gap-4 text-indigo-600">
                    <i className="fas fa-sync fa-spin"></i>
                    <span className="text-[10px] font-black uppercase tracking-widest">Synthesizing insights...</span>
                  </div>
                  <div className="animate-pulse space-y-4">
                    <div className="h-4 bg-slate-100 rounded w-3/4"></div>
                    <div className="h-4 bg-slate-100 rounded"></div>
                    <div className="h-4 bg-slate-100 rounded w-5/6"></div>
                  </div>
                </div>
              ) : (
                <div className="whitespace-pre-wrap">{deepDiveData.content}</div>
              )}
            </div>

            {deepDiveData.sourceUrl && !isDeepDiving && (
              <div className="pt-6 border-t border-slate-50 flex flex-col sm:flex-row gap-4">
                <div className="flex-1 flex items-center gap-3 px-4 py-3 bg-slate-50 rounded-2xl">
                   <i className="fas fa-link text-slate-300"></i>
                   <p className="text-[10px] font-black text-slate-500 uppercase tracking-tight truncate">Reference: {deepDiveData.sourceUrl}</p>
                </div>
                <a 
                  href={deepDiveData.sourceUrl} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="px-8 py-4 bg-slate-900 text-white rounded-2xl font-black uppercase text-[10px] tracking-widest hover:bg-black transition-all shadow-xl shadow-slate-200 text-center flex items-center justify-center gap-2"
                >
                  Visit Original Source <i className="fas fa-external-link-alt"></i>
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Global Term Toggler */}
      <div className="bg-white p-2 rounded-3xl border border-slate-200 shadow-sm flex items-center gap-2 overflow-x-auto no-scrollbar">
        {TERMS.map(t => (
          <button
            key={t.id}
            onClick={() => { setSelectedTerm(t.id); setSelectedStudent(null); }}
            className={`px-6 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest whitespace-nowrap transition-all ${
              selectedTerm === t.id ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-400 hover:text-slate-600'
            }`}
          >
            {t.label}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-2 pr-2">
          <button onClick={downloadCSV} className="p-3 bg-emerald-50 text-emerald-600 rounded-xl hover:bg-emerald-100 transition-colors">
            <i className="fas fa-file-csv"></i>
          </button>
        </div>
      </div>

      {/* Internal Navigation Tab Bar */}
      <div className="flex flex-wrap gap-4 border-b border-slate-200 pb-2">
        {[
          { id: 'my_students', label: 'My Students', icon: 'fa-user-graduate' },
          { id: 'students', label: 'Evidence Log', icon: 'fa-folder-open' },
          { id: 'cohort_analytics', label: 'Cohort Analytics', icon: 'fa-chart-area' },
          { id: 'alerts', label: 'Priority Support', icon: 'fa-bullhorn', count: priorityCount },
          { id: 'global_strategies', label: 'AI Strategy Hub', icon: 'fa-lightbulb' },
          { id: 'settings', label: 'System', icon: 'fa-cog', show: isLeader },
        ].filter(t => t.show !== false).map(tab => (
          <button 
            key={tab.id} onClick={() => setActiveTab(tab.id as TabType)}
            className={`flex items-center gap-2 px-6 py-3 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all relative ${
              activeTab === tab.id ? 'text-indigo-600 bg-indigo-50 shadow-inner' : 'text-slate-400 hover:text-slate-600 hover:bg-slate-50'
            }`}
          >
            <i className={`fas ${tab.icon}`}></i> 
            {tab.label}
            {tab.count !== undefined && tab.count > 0 && (
              <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-rose-500 text-[9px] text-white font-black shadow-lg animate-bounce">
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="flex-1 space-y-8">
        {activeTab === 'my_students' && (
          <div className="space-y-8 animate-in slide-in-from-bottom-4">
             <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                <div>
                   <h3 className="text-2xl font-black text-slate-800 tracking-tight">Mentorship Roster</h3>
                   <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Year {yearFilter} • {assignedRoster.length} Total Students</p>
                </div>
                <div className="flex items-center gap-2 bg-white p-1 rounded-2xl border border-slate-200">
                   {['ALL', 7, 8, 9, 10].map(y => (
                      <button key={y} onClick={() => setYearFilter(y as any)} className={`px-4 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all ${yearFilter === y ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-400 hover:text-slate-600'}`}>
                        {y === 'ALL' ? 'All Years' : `Yr ${y}`}
                      </button>
                   ))}
                </div>
             </div>

             <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
                {assignedRoster.filter(s => s.name.toLowerCase().includes(searchQuery.toLowerCase())).map(s => {
                  const status = getScoreStatus(s.avg);
                  const isCritical = s.isCritical;
                  return (
                    <div key={s.name} className={`bg-white p-8 rounded-[2.5rem] border-2 transition-all group relative overflow-hidden shadow-sm hover:shadow-xl ${
                      isCritical ? 'border-rose-200 bg-rose-50/20 shadow-rose-100' : 'border-slate-200'
                    }`}>
                       <div className="absolute top-0 right-0 w-24 h-24 bg-slate-50 rounded-full -mr-12 -mt-12 group-hover:scale-110 transition-transform"></div>
                       <div className="flex justify-between items-start mb-6 relative z-10">
                          <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-black text-sm shadow-sm ${
                            isCritical ? 'bg-rose-100 text-rose-600' : 'bg-slate-100 text-slate-400'
                          }`}>
                             {s.name.charAt(0)}
                          </div>
                          <div className="flex flex-col items-end gap-2">
                             <div className={`px-3 py-1 rounded-full text-[8px] font-black uppercase tracking-widest ${status.bg} ${status.text} border ${status.border}`}>
                                {status.label}
                             </div>
                             {isCritical && (
                               <div className="px-3 py-1 bg-rose-600 text-white rounded-full text-[8px] font-black uppercase tracking-widest flex items-center gap-1 shadow-lg shadow-rose-200">
                                 <i className="fas fa-flag text-[7px]"></i> Priority
                               </div>
                             )}
                          </div>
                       </div>
                       <div className="relative z-10">
                          <h4 className="font-black text-slate-800 tracking-tight truncate">{s.name}</h4>
                          <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-6">Year {s.year}</p>
                          
                          <div className={`flex items-center justify-between p-4 rounded-2xl mb-6 ${isCritical ? 'bg-rose-50 border border-rose-100' : 'bg-slate-50'}`}>
                             <div>
                                <span className={`block text-xl font-black ${isCritical ? 'text-rose-600' : 'text-slate-800'}`}>{s.avg > 0 ? s.avg.toFixed(1) : '--'}</span>
                                <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest">Avg Score</span>
                             </div>
                             <div className="text-right">
                                <span className="block text-xl font-black text-slate-800">{s.count}</span>
                                <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest">Logs</span>
                             </div>
                          </div>

                          <button 
                            onClick={() => { setSelectedStudent(s.name); setActiveTab('students'); }}
                            className={`w-full py-3 text-white rounded-xl font-black uppercase text-[10px] tracking-widest transition-colors shadow-lg shadow-slate-100 ${
                              isCritical ? 'bg-rose-600 hover:bg-rose-700 shadow-rose-100' : 'bg-slate-900 hover:bg-indigo-600'
                            }`}
                          >
                            View Evidence
                          </button>
                       </div>
                    </div>
                  );
                })}
             </div>
          </div>
        )}

        {activeTab === 'students' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 h-[calc(100vh-320px)] min-h-[700px]">
            {/* Sidebar: Student Roster */}
            <div className="lg:col-span-3 bg-white rounded-[2.5rem] border border-slate-200 shadow-sm overflow-hidden flex flex-col">
              <div className="p-6 border-b border-slate-100 bg-slate-50/50">
                <input 
                  type="text" placeholder="Filter current view..." value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                  className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-xs font-bold outline-none focus:border-indigo-400 transition-all"
                />
              </div>
              <div className="flex-1 overflow-y-auto custom-scrollbar">
                {studentStats.filter(s => s.name.toLowerCase().includes(searchQuery.toLowerCase())).map(s => (
                  <button
                    key={s.name}
                    onClick={() => setSelectedStudent(s.name)}
                    className={`w-full p-5 text-left flex items-center justify-between border-b border-slate-50 transition-all ${
                      selectedStudent === s.name ? 'bg-indigo-50 border-r-4 border-indigo-600' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-4">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-xs ${
                          selectedStudent === s.name ? 'bg-indigo-600 text-white' : (s.flags > 0 ? 'bg-rose-100 text-rose-600' : 'bg-slate-100 text-slate-400')
                        }`}>
                          {s.name.charAt(0)}
                        </div>
                        <div>
                          <p className="font-bold text-xs text-slate-700">{s.name}</p>
                          <p className="text-[8px] text-slate-400 font-black uppercase tracking-widest">Year {s.year} • {s.count} Logs</p>
                        </div>
                    </div>
                    {s.flags > 0 && <span className="w-2.5 h-2.5 bg-rose-500 rounded-full animate-pulse shadow-sm shadow-rose-200"></span>}
                  </button>
                ))}
              </div>
            </div>

            {/* Evidence & Analytics Hub */}
            <div className="lg:col-span-9 flex flex-col gap-6">
              <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 space-y-8">
                {selectedStudent && currentStudentData ? (
                  <div className="space-y-8 animate-in slide-in-from-right-4">
                    {/* Snapshot Panel */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
                       <div className={`md:col-span-8 p-10 rounded-[2.5rem] border shadow-sm flex items-center justify-between bg-white ${
                         currentStudentData.avg < 5.0 ? 'border-rose-200' : 'border-slate-200'
                       }`}>
                          <div>
                             <h3 className={`text-4xl font-black tracking-tight ${currentStudentData.avg < 5.0 ? 'text-rose-600' : 'text-slate-800'}`}>
                               {currentStudentData.avg.toFixed(1)}
                             </h3>
                             <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mt-1">Average SEL Score</p>
                          </div>
                          <div className="flex flex-col items-end gap-2">
                             <div className={`px-6 py-4 rounded-[1.5rem] border flex items-center gap-3 ${getScoreStatus(currentStudentData.avg).bg} ${getScoreStatus(currentStudentData.avg).border}`}>
                                <i className={`fas ${getScoreStatus(currentStudentData.avg).icon} ${getScoreStatus(currentStudentData.avg).text}`}></i>
                                <span className={`text-[10px] font-black uppercase tracking-widest ${getScoreStatus(currentStudentData.avg).text}`}>
                                  {getScoreStatus(currentStudentData.avg).label}
                                </span>
                             </div>
                             {currentStudentData.flags > 0 && (
                               <div className="px-4 py-1.5 bg-rose-600 text-white rounded-full text-[8px] font-black uppercase tracking-widest">
                                 <i className="fas fa-flag mr-1.5"></i> Action Required
                               </div>
                             )}
                          </div>
                       </div>
                       <div className="md:col-span-4 bg-slate-900 p-10 rounded-[2.5rem] text-white flex flex-col justify-center">
                          <span className="text-[9px] font-black uppercase tracking-[0.2em] opacity-60">Evidence Count</span>
                          <h4 className="text-3xl font-black">{currentStudentData.count} <span className="text-sm opacity-60">entries</span></h4>
                       </div>
                    </div>

                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
                       <div className="bg-white p-8 rounded-[2.5rem] border border-slate-200 shadow-sm">
                          <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-6">Social-Emotional Profile</h4>
                          <div className="h-72 w-full">
                             <ResponsiveContainer width="100%" height="100%">
                                <RadarChart data={radarData}>
                                   <PolarGrid stroke="#e2e8f0" />
                                   <PolarAngleAxis dataKey="subject" tick={{fontSize: 8, fontWeight: 'bold'}} />
                                   <PolarRadiusAxis domain={[0, 10]} axisLine={false} tick={false} />
                                   <Radar name={selectedStudent} dataKey="A" stroke="#6366f1" fill="#6366f1" fillOpacity={0.5} />
                                </RadarChart>
                             </ResponsiveContainer>
                          </div>
                       </div>

                       <div className="bg-white p-8 rounded-[2.5rem] border border-slate-200 shadow-sm">
                          <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-6">Competency Breakdown</h4>
                          <div className="h-72 w-full">
                             <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={barData} layout="vertical" margin={{ left: 20 }}>
                                   <XAxis type="number" domain={[0, 10]} hide />
                                   <YAxis dataKey="name" type="category" tick={{fontSize: 8, fontWeight: 'bold'}} axisLine={false} />
                                   <Tooltip contentStyle={{borderRadius: '16px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)'}} />
                                   <Bar dataKey="val" radius={[0, 10, 10, 0]}>
                                      {barData.map((entry, index) => <Cell key={`cell-${index}`} fill={entry.color} />)}
                                   </Bar>
                                </BarChart>
                             </ResponsiveContainer>
                          </div>
                       </div>
                    </div>

                    <div className="bg-white p-10 rounded-[2.5rem] border border-slate-200 shadow-sm">
                       <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-8">Score Progression</h4>
                       <div className="h-64 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                             <LineChart data={currentStudentData.entries}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                                <XAxis dataKey="topicTitle" hide />
                                <YAxis domain={[0, 10]} tick={{fontSize: 9}} axisLine={false} tickLine={false} />
                                <Tooltip 
                                  contentStyle={{borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)', fontSize: '10px'}} 
                                  formatter={(value: number) => [value.toFixed(1), 'Score']}
                                />
                                <Line type="monotone" dataKey="scores.overall" stroke="#6366f1" strokeWidth={4} dot={{r: 6, fill: '#6366f1', strokeWidth: 0}} />
                             </LineChart>
                          </ResponsiveContainer>
                       </div>
                    </div>

                    <div className="space-y-4 pt-8">
                       <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-4">Detailed Evidence Logs</h4>
                       {currentStudentData.entries.map((e: ReflectionEntry) => (
                         <div key={e.id} className={`bg-white p-8 rounded-[2rem] border shadow-sm space-y-6 transition-all ${e.interventionFlag ? 'border-rose-100 bg-rose-50/10' : 'border-slate-100'}`}>
                            <div className="flex justify-between items-start">
                               <div>
                                  <div className="flex items-center gap-2">
                                     <span className="text-[9px] font-black text-indigo-600 bg-indigo-50 px-3 py-1 rounded-full uppercase tracking-widest">{e.mscStrand} Strand</span>
                                     {e.interventionFlag && <span className="text-[9px] font-black text-rose-600 bg-rose-50 px-3 py-1 rounded-full uppercase tracking-widest border border-rose-100"><i className="fas fa-flag mr-1"></i> Alert</span>}
                                  </div>
                                  <h4 className="text-xl font-black text-slate-800 mt-2">{e.topicTitle}</h4>
                                  <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mt-1">{new Date(e.timestamp).toLocaleDateString()} • {e.term.replace('term', 'Term ').replace('_','.')}</p>
                               </div>
                               <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-lg font-black ${getScoreStatus(e.scores.overall).bg} ${getScoreStatus(e.scores.overall).text}`}>
                                  {e.scores.overall.toFixed(1)}
                               </div>
                            </div>
                            <p className="text-sm text-slate-600 italic leading-relaxed bg-slate-50 p-6 rounded-2xl border border-slate-50 border-dashed">"{e.content}"</p>
                            <div className="flex flex-wrap gap-2">
                               {(e.teacherFeedback || "Reflect on goals.|Peer check-in.|Mentorship session.").split('|').map((s, idx) => (
                                 <button key={idx} onClick={() => handleDeepDive(s, selectedStudent || 'Student', e.content)} className="px-4 py-2 bg-slate-900 text-white rounded-xl text-[9px] font-black uppercase tracking-widest hover:bg-indigo-600 transition-colors">
                                   {s}
                                 </button>
                               ))}
                            </div>
                         </div>
                       ))}
                    </div>
                  </div>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center py-40 opacity-30 text-center">
                     <i className="fas fa-search-plus text-5xl mb-6"></i>
                     <p className="text-xs font-black uppercase tracking-widest">Select a student from the sidebar roster</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'cohort_analytics' && (
          <div className="space-y-12 animate-in slide-in-from-bottom-4">
             <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="bg-white p-10 rounded-[3rem] border border-slate-200 shadow-sm space-y-8">
                   <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Cumulative Academic Performance (Term Groupings)</h4>
                   <div className="h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                         <BarChart data={termAvgData}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                            <XAxis dataKey="name" tick={{fontSize: 9, fontWeight: 'bold'}} axisLine={false} tickLine={false} />
                            <YAxis domain={[0, 10]} tick={{fontSize: 9}} axisLine={false} tickLine={false} />
                            <Tooltip content={<CustomTooltip />} cursor={{fill: '#f8fafc'}} />
                            <Bar dataKey="val" fill="#6366f1" radius={[10, 10, 0, 0]} />
                         </BarChart>
                      </ResponsiveContainer>
                   </div>
                </div>
                <div className="bg-white p-10 rounded-[3rem] border border-slate-200 shadow-sm space-y-8">
                   <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Individual Student Distribution Curve</h4>
                   <div className="h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                         <AreaChart data={[...studentStats].sort((a, b) => a.avg - b.avg).map(s => ({ name: s.name, val: s.avg }))}>
                            <defs>
                               <linearGradient id="distColor" x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="5%" stopColor="#6366f1" stopOpacity={0.3}/>
                                  <stop offset="95%" stopColor="#6366f1" stopOpacity={0}/>
                               </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                            <XAxis dataKey="name" hide />
                            <YAxis domain={[0, 10]} tick={{fontSize: 9}} axisLine={false} tickLine={false} />
                            <Tooltip content={<DistributionTooltip />} />
                            <Area type="monotone" dataKey="val" stroke="#6366f1" strokeWidth={3} fillOpacity={1} fill="url(#distColor)" />
                         </AreaChart>
                      </ResponsiveContainer>
                   </div>
                </div>
             </div>
          </div>
        )}

        {activeTab === 'alerts' && (
          <div className="space-y-8 animate-in slide-in-from-bottom-4">
             <div className="bg-rose-50 border border-rose-100 p-8 rounded-[2.5rem] flex items-center gap-6">
                <div className="w-14 h-14 bg-rose-600 rounded-2xl flex items-center justify-center text-white text-2xl shadow-xl shadow-rose-200"><i className="fas fa-bullhorn"></i></div>
                <div>
                   <h3 className="text-xl font-black text-rose-900">Priority Support Monitoring</h3>
                   <p className="text-sm font-bold text-rose-700 opacity-80 mt-1">Direct intervention logs for flagged students.</p>
                </div>
             </div>
             <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {studentStats.filter(s => s.avg < 5.0 || s.flags > 0).map(s => (
                   <div key={s.name} className="bg-white p-8 rounded-[2.5rem] border-2 border-rose-100 shadow-sm flex flex-col justify-between group">
                      <div className="flex justify-between items-start mb-6">
                         <div>
                            <h4 className="font-black text-slate-800">{s.name}</h4>
                            <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Year {s.year}</p>
                         </div>
                         <div className="w-10 h-10 bg-rose-600 text-white rounded-xl flex items-center justify-center font-black text-xs">{s.avg.toFixed(1)}</div>
                      </div>
                      <button onClick={() => { setSelectedStudent(s.name); setActiveTab('students'); }} className="w-full py-3 bg-rose-600 text-white rounded-xl font-black uppercase text-[10px] tracking-widest hover:bg-rose-700 transition-colors">
                         Review Evidence
                      </button>
                   </div>
                ))}
                {studentStats.filter(s => s.avg < 5.0 || s.flags > 0).length === 0 && (
                  <div className="col-span-full py-20 text-center opacity-30 border-2 border-dashed border-slate-200 rounded-[3rem]">
                     <i className="fas fa-check-circle text-4xl mb-4 text-emerald-500"></i>
                     <p className="text-xs font-black uppercase tracking-widest">No priority support required</p>
                  </div>
                )}
             </div>
          </div>
        )}

        {activeTab === 'global_strategies' && (
          <div className="space-y-8 animate-in slide-in-from-bottom-4">
             <div className="flex justify-between items-center bg-slate-900 p-8 rounded-[2.5rem] text-white relative overflow-hidden shadow-2xl">
                <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-600/20 rounded-full blur-3xl -mr-20 -mt-20"></div>
                <div className="flex items-center gap-6 relative z-10">
                   <div className="w-14 h-14 bg-white/10 rounded-2xl flex items-center justify-center text-indigo-400 text-2xl backdrop-blur-md">
                     <i className={`fas ${isLoadingGlobal ? 'fa-sync fa-spin' : 'fa-brain'}`}></i>
                   </div>
                   <div>
                      <h3 className="text-xl font-black tracking-tight">Global SEL Strategy Hub</h3>
                      <p className="text-xs opacity-60 mt-1">Grounding pedagogic research via Gemini Pro.</p>
                   </div>
                </div>
                <button onClick={fetchGlobalTrends} disabled={isLoadingGlobal} className="relative z-10 px-8 py-3 bg-indigo-600 text-white rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-indigo-700 transition-all">
                   {isLoadingGlobal ? 'Researching...' : 'Research Benchmarks'}
                </button>
             </div>

             <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {isLoadingGlobal ? (
                  [1, 2, 3, 4].map(i => (
                    <div key={i} className="bg-white p-8 rounded-[2.5rem] border border-slate-100 animate-pulse h-64"></div>
                  ))
                ) : (
                  globalTrends.map((t, idx) => (
                    <div key={idx} className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-sm flex flex-col justify-between group hover:shadow-2xl transition-all border-l-4 border-l-indigo-600 relative overflow-hidden">
                       <div className="absolute top-0 right-0 p-8 opacity-[0.03] text-8xl pointer-events-none group-hover:scale-110 transition-transform">
                          <i className={`fas ${getStrategyIcon(t.title, t.description)}`}></i>
                       </div>
                       <div className="relative z-10">
                          <span className="px-3 py-1 bg-indigo-50 text-indigo-600 rounded-full text-[8px] font-black uppercase tracking-widest">{t.location}</span>
                          <h4 className="text-lg font-black text-slate-800 mt-4 leading-tight">{t.title}</h4>
                          <p className="text-xs text-slate-500 leading-relaxed mt-4 line-clamp-4 font-medium">{t.description}</p>
                       </div>
                       <div className="mt-8 pt-6 border-t border-slate-50 flex items-center gap-4 relative z-10">
                          <button 
                            onClick={() => handleDeepDive(t.title, undefined, t.description, t.url)}
                            className="flex-1 py-3 bg-indigo-600 text-white rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-indigo-700 transition-colors shadow-lg shadow-indigo-100"
                          >
                            AI Deep Dive
                          </button>
                          {t.url && (
                            <a 
                              href={t.url} 
                              target="_blank" 
                              rel="noopener noreferrer"
                              className="px-6 py-3 bg-slate-50 text-slate-400 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-slate-100 hover:text-slate-600 transition-all border border-slate-100 flex items-center justify-center gap-2"
                            >
                               Source <i className="fas fa-external-link-alt text-[8px]"></i>
                            </a>
                          )}
                       </div>
                    </div>
                  ))
                )}
                
                {globalTrends.length === 0 && !isLoadingGlobal && (
                  <div className="col-span-full py-20 text-center opacity-30 border-2 border-dashed border-slate-200 rounded-[2.5rem]">
                     <i className="fas fa-microchip text-4xl mb-4 text-slate-300"></i>
                     <p className="text-xs font-black uppercase tracking-widest">Click 'Research Benchmarks' to fetch insights</p>
                  </div>
                )}
             </div>
          </div>
        )}

        {activeTab === 'settings' && isLeader && (
          <div className="bg-white p-10 rounded-[3rem] border border-slate-200 shadow-sm space-y-10 max-w-4xl mx-auto animate-in slide-in-from-bottom-4">
             <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-2xl flex items-center justify-center text-xl shadow-inner"><i className="fas fa-cog"></i></div>
                <h3 className="text-2xl font-black text-slate-800 tracking-tight">System Configuration</h3>
             </div>
             <div className="space-y-6">
                <div className="space-y-2">
                   <label className="text-[11px] font-black text-slate-800 uppercase tracking-widest ml-1">AI Assessment Grounding Rules</label>
                   <textarea
                     value={tempConfig.reflectionInstructions}
                     onChange={e => setTempConfig({...tempConfig, reflectionInstructions: e.target.value})}
                     placeholder="Provide behavioral markers for AI analysis..."
                     className="w-full h-48 p-8 rounded-[2rem] bg-slate-50 border border-slate-200 outline-none focus:border-indigo-400 focus:bg-white transition-all text-sm leading-relaxed"
                   />
                </div>
                <div className="flex justify-end">
                   <button onClick={() => { onUpdateAiConfig(tempConfig); alert('System rules updated.'); }} className="px-12 py-4 bg-slate-900 text-white rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-black shadow-xl shadow-slate-200">
                     Save Parameters
                   </button>
                </div>
             </div>
          </div>
        )}

      </div>
    </div>
  );
};

export default TeacherView;