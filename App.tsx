
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { AppState, User, ReflectionEntry, UserRole, YearGroup, Term, AIConfig } from './types';
import { MOCK_USERS, STUDENT_DIRECTORY, YEAR_7_STUDENT_TEACHER_MAP, YEAR_8_STUDENT_TEACHER_MAP, YEAR_9_STUDENT_TEACHER_MAP, YEAR_10_STUDENT_TEACHER_MAP } from './constants';
import StudentView from './components/StudentView';
import TeacherView from './components/TeacherView';

const CLOUD_API_BASE = 'https://jsonblob.com/api/jsonBlob';

const App: React.FC = () => {
  const searchParams = new URLSearchParams(window.location.search);
  const urlSyncId = searchParams.get('syncId');
  const urlMode = searchParams.get('mode');
  const urlTeacherId = searchParams.get('tid');
  const urlStudentName = searchParams.get('name');
  const urlYear = searchParams.get('year');
  const urlTerm = searchParams.get('term');

  const nameInputRef = useRef<HTMLInputElement>(null);

  const [state, setState] = useState<AppState>(() => {
    let savedEntries: ReflectionEntry[] = [];
    let savedUser: User | null = null;
    let savedAiConfig: AIConfig = { reflectionInstructions: '', reportInstructions: '' };
    
    try {
      const entriesRaw = localStorage.getItem('sel_harmony_local');
      if (entriesRaw) savedEntries = JSON.parse(entriesRaw);
      
      const userRaw = localStorage.getItem('sel_harmony_user');
      if (userRaw) savedUser = JSON.parse(userRaw);

      const aiConfigRaw = localStorage.getItem('sel_harmony_ai_config');
      if (aiConfigRaw) savedAiConfig = JSON.parse(aiConfigRaw);
    } catch (e) {
      console.error("Failed to parse local storage:", e);
    }
    
    return {
      currentUser: savedUser,
      entries: Array.isArray(savedEntries) ? savedEntries : [],
      users: MOCK_USERS,
      syncId: urlSyncId || "1372517866380926976",
      aiConfig: savedAiConfig
    };
  });

  const [isStudentMode, setIsStudentMode] = useState(urlMode === 'student' || (!urlMode && state.currentUser?.role !== UserRole.TEACHER && state.currentUser?.role !== UserRole.LEADER));
  
  const initialYear = useMemo(() => {
    const y = parseInt(urlYear || '7');
    return ([7, 8, 9, 10].includes(y) ? y : 7) as YearGroup;
  }, [urlYear]);

  const initialTerm = useMemo(() => {
    const validTerms = ['term1_1', 'term1_2', 'term2_1', 'term2_2', 'term3_1', 'term3_2'];
    return (validTerms.includes(urlTerm || '') ? urlTerm : 'term1_1') as Term;
  }, [urlTerm]);

  const [loginForm, setLoginForm] = useState({ 
    name: '', 
    year: initialYear, 
    teacherId: urlTeacherId || 'T1',
    term: initialTerm
  });
  
  const [cloudStatus, setCloudStatus] = useState<'online' | 'offline'>('offline');
  const [showSuggestions, setShowSuggestions] = useState(false);

  useEffect(() => {
    if (!state.currentUser && nameInputRef.current) {
      nameInputRef.current.focus();
    }
  }, [state.currentUser, isStudentMode]);

  useEffect(() => {
    if (!state.currentUser && urlStudentName && urlYear && urlTerm) {
      const yearInt = parseInt(urlYear);
      const validYear = ([7, 8, 9, 10].includes(yearInt) ? yearInt : 7) as YearGroup;
      const validTerms = ['term1_1', 'term1_2', 'term2_1', 'term2_2', 'term3_1', 'term3_2'];
      const termStr = (validTerms.includes(urlTerm) ? urlTerm : 'term1_1') as Term;
      
      let autoTeacherId = 'T1';
      const maps = [YEAR_7_STUDENT_TEACHER_MAP, YEAR_8_STUDENT_TEACHER_MAP, YEAR_9_STUDENT_TEACHER_MAP, YEAR_10_STUDENT_TEACHER_MAP];
      for (const map of maps) {
        if (map[urlStudentName]) {
          autoTeacherId = map[urlStudentName];
          break;
        }
      }

      const newUser: User = { 
        id: `S_${urlStudentName.replace(/\s+/g, '_')}`, 
        name: urlStudentName, 
        role: UserRole.STUDENT, 
        yearGroup: validYear,
        chosenTeacherId: autoTeacherId,
        selectedTerm: termStr
      };
      
      localStorage.setItem('sel_harmony_user', JSON.stringify(newUser));
      setState(prev => ({ ...prev, currentUser: newUser }));
    }
  }, [urlStudentName, urlYear, urlTerm, state.currentUser]);

  const nameSuggestions = useMemo(() => {
    if (!loginForm.name || loginForm.name.length < 1) return [];
    const dir = STUDENT_DIRECTORY[loginForm.year] || [];
    return dir.filter(name => 
      name.toLowerCase().includes(loginForm.name.toLowerCase()) && 
      name.toLowerCase() !== loginForm.name.toLowerCase()
    ).slice(0, 5);
  }, [loginForm.name, loginForm.year]);

  const pushToCloud = useCallback(async (id: string, currentEntries: ReflectionEntry[]) => {
    try {
      await fetch(`${CLOUD_API_BASE}/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entries: currentEntries, updatedAt: Date.now() })
      });
      setCloudStatus('online');
    } catch (e) {
      setCloudStatus('offline');
    }
  }, []);

  const pullFromCloud = useCallback(async (id: string) => {
    try {
      const res = await fetch(`${CLOUD_API_BASE}/${id}`);
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.entries)) {
          setState(prev => ({ ...prev, entries: data.entries }));
          setCloudStatus('online');
        }
      }
    } catch (e) {
      setCloudStatus('offline');
    }
  }, []);

  useEffect(() => {
    if (state.syncId) {
      const interval = setInterval(() => pullFromCloud(state.syncId!), 5000);
      return () => clearInterval(interval);
    }
  }, [state.syncId, pullFromCloud]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const name = loginForm.name.trim();
    if (!name) return;

    if (isStudentMode) {
      let autoTeacherId = 'T1';
      const maps = [YEAR_7_STUDENT_TEACHER_MAP, YEAR_8_STUDENT_TEACHER_MAP, YEAR_9_STUDENT_TEACHER_MAP, YEAR_10_STUDENT_TEACHER_MAP];
      for (const map of maps) {
        if (map[name]) {
          autoTeacherId = map[name];
          break;
        }
      }

      const newUser: User = { 
        id: `S_${name.replace(/\s+/g, '_')}`, 
        name, 
        role: UserRole.STUDENT, 
        yearGroup: loginForm.year,
        chosenTeacherId: autoTeacherId,
        selectedTerm: loginForm.term
      };
      localStorage.setItem('sel_harmony_user', JSON.stringify(newUser));
      setState(prev => ({ ...prev, currentUser: newUser }));
    } else {
      const staff = MOCK_USERS.find(u => u.name.toUpperCase() === name.toUpperCase());
      if (staff) {
        localStorage.setItem('sel_harmony_user', JSON.stringify(staff));
        setState(prev => ({ ...prev, currentUser: staff }));
      }
    }
  };

  const handleAddEntry = async (entry: ReflectionEntry) => {
    setState(prev => {
      const nextLocalEntries = [entry, ...(Array.isArray(prev.entries) ? prev.entries : [])];
      localStorage.setItem('sel_harmony_local', JSON.stringify(nextLocalEntries));
      return { ...prev, entries: nextLocalEntries };
    });
    
    if (state.syncId) {
      try {
        const res = await fetch(`${CLOUD_API_BASE}/${state.syncId}`);
        if (res.ok) {
          const data = await res.json();
          const cloudEntries = Array.isArray(data.entries) ? data.entries : [];
          const exists = cloudEntries.some((ce: any) => ce.id === entry.id);
          if (!exists) {
            const merged = [entry, ...cloudEntries];
            await pushToCloud(state.syncId, merged);
          }
        }
      } catch (e) {
        pushToCloud(state.syncId, [entry, ...state.entries]).catch(err => console.error("Cloud push failed:", err));
      }
    }
  };

  const handleUpdateAiConfig = (config: AIConfig) => {
    setState(prev => ({ ...prev, aiConfig: config }));
    localStorage.setItem('sel_harmony_ai_config', JSON.stringify(config));
  };

  const logout = () => {
    localStorage.removeItem('sel_harmony_user');
    setState(prev => ({ ...prev, currentUser: null }));
    window.history.replaceState({}, '', window.location.pathname);
  };

  if (!state.currentUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 to-indigo-50 p-6">
        <div className="max-w-md w-full bg-white rounded-[3.5rem] shadow-2xl p-10 border border-white relative overflow-hidden">
          <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-transparent via-indigo-600 to-transparent opacity-20"></div>
          <div className="text-center mb-10">
            <div className="w-16 h-16 bg-indigo-600 rounded-[1.5rem] flex items-center justify-center mx-auto mb-4 text-white text-2xl shadow-xl shadow-indigo-100">
              <i className="fas fa-brain"></i>
            </div>
            <h1 className="text-2xl font-black text-slate-800 tracking-tight">SEL Harmony</h1>
            <p className="text-slate-400 font-bold uppercase text-[9px] tracking-widest mt-2">Insights Portal</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-5">
            {!isStudentMode ? (
              <div className="space-y-5 animate-in slide-in-from-left-4 duration-300">
                <input 
                  required 
                  type="text" 
                  ref={nameInputRef}
                  placeholder="Staff Name..." 
                  className="w-full p-5 bg-slate-50 border-2 border-slate-100 rounded-3xl font-bold text-sm outline-none focus:border-indigo-500 transition-all" 
                  value={loginForm.name} 
                  onChange={e => setLoginForm({...loginForm, name: e.target.value})} 
                />
                <button type="submit" className="w-full py-4 bg-slate-900 text-white rounded-2xl font-black uppercase text-xs tracking-widest shadow-xl shadow-slate-200 hover:bg-black transition-all">Staff Access</button>
                <button type="button" onClick={() => setIsStudentMode(true)} className="w-full text-[9px] font-black text-slate-400 uppercase tracking-widest hover:text-indigo-600 transition-colors">Switch to Student Portal</button>
              </div>
            ) : (
              <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
                <div className="space-y-2">
                  <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-1">Select Year Group</label>
                  <div className="flex p-1 bg-slate-100 rounded-2xl gap-1">
                    {[7, 8, 9, 10].map(yr => (
                      <button key={yr} type="button" onClick={() => setLoginForm({...loginForm, year: yr as YearGroup})} className={`flex-1 py-2.5 rounded-xl text-[10px] font-black transition-all ${loginForm.year === yr ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-500 hover:text-slate-800'}`}>Yr {yr}</button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-1">Select Current Term</label>
                  <div className="flex flex-wrap p-1 bg-slate-100 rounded-2xl gap-1">
                    {['term1_1', 'term1_2', 'term2_1', 'term2_2', 'term3_1', 'term3_2'].map(t => (
                      <button 
                        key={t} 
                        type="button" 
                        onClick={() => setLoginForm({...loginForm, term: t as Term})} 
                        className={`flex-1 min-w-[30%] py-2 rounded-xl text-[8px] font-black uppercase tracking-widest transition-all ${loginForm.term === t ? 'bg-indigo-500 text-white shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}
                      >
                        {t.replace('term', '').replace('_', '.')}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 relative">
                  <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-1">Student Name</label>
                  <input 
                    required 
                    type="text" 
                    ref={nameInputRef}
                    placeholder="Search your name..." 
                    autoComplete="off"
                    className="w-full p-5 bg-slate-50 border-2 border-slate-100 rounded-3xl font-bold text-sm outline-none focus:border-indigo-500 transition-all" 
                    value={loginForm.name} 
                    onChange={e => {
                      setLoginForm({...loginForm, name: e.target.value});
                      setShowSuggestions(true);
                    }}
                    onFocus={() => setShowSuggestions(true)}
                  />
                  
                  {showSuggestions && nameSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 bg-white border border-slate-100 rounded-2xl shadow-2xl overflow-hidden animate-in fade-in slide-in-from-top-2">
                      <div className="p-3 border-b border-slate-50 bg-slate-50/50">
                        <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest">Select your name</span>
                      </div>
                      {nameSuggestions.map((name) => (
                        <button
                          key={name}
                          type="button"
                          className="w-full p-4 text-left text-xs font-bold text-slate-600 hover:bg-indigo-50 hover:text-indigo-600 border-b border-slate-50 last:border-0 transition-all flex items-center justify-between group"
                          onClick={() => {
                            setLoginForm({ ...loginForm, name });
                            setShowSuggestions(false);
                          }}
                        >
                          {name}
                          <i className="fas fa-chevron-right text-[10px] opacity-0 group-hover:opacity-100 -translate-x-2 group-hover:translate-x-0 transition-all"></i>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-4 pt-2">
                  <button type="button" onClick={() => setIsStudentMode(false)} className="py-4 bg-slate-50 text-slate-400 rounded-2xl font-black uppercase text-[10px] tracking-widest border border-slate-100 hover:bg-slate-100 transition-all">Staff Portal</button>
                  <button type="submit" className="py-4 bg-indigo-600 text-white rounded-2xl font-black uppercase text-[10px] tracking-widest shadow-xl shadow-indigo-100 hover:bg-indigo-700 transition-all">Enter Portal</button>
                </div>
              </div>
            )}
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50/50 flex flex-col">
      <nav className="sticky top-0 z-[60] bg-white/80 backdrop-blur-2xl border-b border-slate-100 px-8 py-4 shadow-sm">
        <div className="max-w-7xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white text-lg shadow-lg shadow-indigo-100"><i className="fas fa-brain"></i></div>
            <div>
              <span className="font-black text-slate-800 text-lg block leading-none">SEL Harmony</span>
              <div className="flex items-center gap-2 mt-1">
                <div className="flex items-center gap-1.5 px-2 py-0.5 bg-slate-50 rounded-full border border-slate-100">
                  <span className={`w-1.5 h-1.5 rounded-full ${cloudStatus === 'online' ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`}></span>
                  <span className={`text-[8px] font-black uppercase tracking-widest ${cloudStatus === 'online' ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {cloudStatus === 'online' ? 'Connected' : 'Offline'}
                  </span>
                </div>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-6">
            <div className="text-right hidden sm:block">
              <p className="text-sm font-black text-slate-800 leading-none">{state.currentUser.name}</p>
              <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest mt-1">{state.currentUser.role} &bull; {state.currentUser.role === UserRole.STUDENT ? `Year ${state.currentUser.yearGroup}` : 'Staff'}</p>
            </div>
            <button onClick={logout} className="w-11 h-11 bg-slate-50 text-slate-400 rounded-2xl flex items-center justify-center hover:bg-red-50 hover:text-red-500 transition-all group">
              <i className="fas fa-power-off group-hover:scale-110 transition-transform"></i>
            </button>
          </div>
        </div>
      </nav>

      <main className="flex-1 animate-in fade-in duration-500">
        {state.currentUser.role === UserRole.STUDENT ? (
          <StudentView 
            user={state.currentUser} 
            entries={state.entries} 
            onAddEntry={handleAddEntry} 
            onLogout={logout}
            aiConfig={state.aiConfig}
          />
        ) : (
          <TeacherView 
            user={state.currentUser} 
            entries={state.entries} 
            syncId={state.syncId} 
            onLogout={logout}
            aiConfig={state.aiConfig}
            onUpdateAiConfig={handleUpdateAiConfig}
          />
        )}
      </main>
    </div>
  );
};

export default App;
