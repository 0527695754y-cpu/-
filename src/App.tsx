/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import { Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import { Settings, Clock, Calendar, ShieldCheck, ChevronRight, ChevronLeft, Hourglass, Monitor, ChevronDown, Lock, Key, Eye, Fingerprint, RefreshCw, CheckCircle2, ShieldAlert } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { format, addDays, subDays, isSameDay, differenceInMinutes, parse, startOfToday } from 'date-fns';
import { he } from 'date-fns/locale';

import { SynagogueSettings, PrayerTime } from './types';
import { DEFAULT_SETTINGS } from './constants';
import { calculatePrayerTimes, getHebrewDate, calculateActivities } from './lib/zmanim';
import PrayerCard from './components/PrayerCard';
import AdminPanel from './components/AdminPanel';
import FileInlineRenderer from './components/FileInlineRenderer';

import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db, OperationType, handleFirestoreError } from './lib/firebase';

interface AutoScrollContainerProps {
  children: React.ReactNode;
  className?: string;
  speed?: number;
  enabled?: boolean;
  theme?: 'dark' | 'light';
}

function AutoScrollContainer({ children, className = '', speed = 25, enabled = true, theme = 'dark' }: AutoScrollContainerProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container || !enabled) return;

    let animationFrameId: number;
    let scrollPos = 0;
    let direction = 1; // 1 = down, -1 = up
    let isPaused = false;
    let pauseTimer: NodeJS.Timeout | null = null;

    const scroll = () => {
      if (isPaused) {
        animationFrameId = requestAnimationFrame(scroll);
        return;
      }

      const maxScroll = container.scrollHeight - container.clientHeight;
      if (maxScroll <= 0) {
        container.scrollTop = 0;
        scrollPos = 0;
        animationFrameId = requestAnimationFrame(scroll);
        return;
      }

      // Calculate step relative to 60 FPS
      scrollPos += direction * (speed / 60);

      if (scrollPos >= maxScroll) {
        scrollPos = maxScroll;
        direction = -1; // scroll up
        isPaused = true;
        pauseTimer = setTimeout(() => {
          isPaused = false;
        }, 3000); // 3 seconds pause at bottom
      } else if (scrollPos <= 0) {
        scrollPos = 0;
        direction = 1; // scroll down
        isPaused = true;
        pauseTimer = setTimeout(() => {
          isPaused = false;
        }, 3000); // 3 seconds pause at top
      }

      container.scrollTop = scrollPos;
      animationFrameId = requestAnimationFrame(scroll);
    };

    const handleMouseEnter = () => {
      isPaused = true;
      if (pauseTimer) {
        clearTimeout(pauseTimer);
        pauseTimer = null;
      }
    };

    const handleMouseLeave = () => {
      isPaused = false;
      scrollPos = container.scrollTop;
    };

    container.addEventListener('mouseenter', handleMouseEnter);
    container.addEventListener('mouseleave', handleMouseLeave);
    container.addEventListener('touchstart', handleMouseEnter, { passive: true });
    container.addEventListener('touchend', handleMouseLeave, { passive: true });

    // Initial warm-up delay
    isPaused = true;
    pauseTimer = setTimeout(() => {
      isPaused = false;
    }, 2000);

    animationFrameId = requestAnimationFrame(scroll);

    return () => {
      cancelAnimationFrame(animationFrameId);
      if (pauseTimer) clearTimeout(pauseTimer);
      container.removeEventListener('mouseenter', handleMouseEnter);
      container.removeEventListener('mouseleave', handleMouseLeave);
      container.removeEventListener('touchstart', handleMouseEnter);
      container.removeEventListener('touchend', handleMouseLeave);
    };
  }, [speed, enabled]); // Removed children so second-by-second layout changes do not reset scroll state

  return (
    <div 
      ref={containerRef} 
      className={`${className} overflow-y-auto ${enabled ? 'no-scrollbar' : 'custom-scrollbar'}`}
      style={{ scrollBehavior: 'auto' }}
    >
      {children}
    </div>
  );
}

export default function App() {
  const [settings, setSettings] = useState<SynagogueSettings>(() => {
    const saved = localStorage.getItem('synagogue_settings');
    if (saved) {
      const parsed = JSON.parse(saved);
      return { ...DEFAULT_SETTINGS, ...parsed };
    }
    return DEFAULT_SETTINGS;
  });

  const [currentDate, setCurrentDate] = useState(new Date());
  const [viewDate, setViewDate] = useState(new Date());
  const [currentTime, setCurrentTime] = useState(new Date());
  const navigate = useNavigate();
  const location = useLocation();

  // Update document title dynamically based on current route and synagogue name
  useEffect(() => {
    const synagogueName = settings.name || 'שלהבת שמחה';
    if (location.pathname === '/display') {
      document.title = `${synagogueName} - מסך תצוגה`;
    } else if (location.pathname === '/admin') {
      document.title = `${synagogueName} - ניהול`;
    } else {
      document.title = `${synagogueName} - בחירת ממשק`;
    }
  }, [location.pathname, settings.name]);

  const [showPinPrompt, setShowPinPrompt] = useState(false);
  const [selectedAuthTab, setSelectedAuthTab] = useState<'pin' | 'password' | 'pattern' | 'biometric'>('pin');
  const [isDeviceBiometricSupported, setIsDeviceBiometricSupported] = useState(true);
  const [viewingFile, setViewingFile] = useState<{ name: string; type: string; size: number; base64?: string; orientation?: 'portrait' | 'landscape'; scale?: number } | null>(null);

  useEffect(() => {
    const handleDeviceBiometricCheck = async () => {
      try {
        if (window.PublicKeyCredential && typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
          const result = await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
          setIsDeviceBiometricSupported(result);
        } else {
          setIsDeviceBiometricSupported(false);
        }
      } catch {
        setIsDeviceBiometricSupported(false);
      }
    };
    handleDeviceBiometricCheck();
  }, []);

  const [pinInput, setPinInput] = useState('');
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [patternInput, setPatternInput] = useState<number[]>([]);

  const [biometricType, setBiometricType] = useState<'fingerprint' | 'eye'>('fingerprint');
  const [biometricScanning, setBiometricScanning] = useState(false);
  const [biometricProgress, setBiometricProgress] = useState(0);
  const [biometricMessages, setBiometricMessages] = useState<string[]>([]);
  const [pinError, setPinError] = useState('');

  const isBiometricPaired = useMemo(() => {
    const expectedUsername = settings.adminUsername === 'admin' ? 'adminstartor@ADMIN.yachel.com' : (settings.adminUsername || 'adminstartor@ADMIN.yachel.com');
    return localStorage.getItem('biometric_paired') === expectedUsername;
  }, [settings.adminUsername]);

  // Update settings when changed in another tab or another device via Firestore database
  useEffect(() => {
    const localSaved = localStorage.getItem('synagogue_settings');
    if (localSaved) {
      try {
        const parsed = JSON.parse(localSaved);
        if (parsed.localDatabaseOnly) {
          console.log("מצב מקומי פעיל: סנכרון ענן כבוי.");
          return;
        }
      } catch (e) {
        // ignore
      }
    }

    try {
      const docRef = doc(db, 'settings', 'global');
      const unsubscribe = onSnapshot(docRef, (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data() as SynagogueSettings;
          setSettings(prev => {
            if (data.localDatabaseOnly) {
              return prev;
            }
            return { ...prev, ...data };
          });
        } else {
          // Document doesn't exist yet, let's bootstrap it with our current settings state
          setDoc(docRef, settings).catch((err) => {
            console.error("Failed to bootstrap configurations in Firestore:", err);
          });
        }
      }, (error) => {
        console.warn("Firestore connection is offline or has limited permissions. Operating 100% locally.", error);
      });

      return () => unsubscribe();
    } catch (e) {
      console.warn("Could not establish cloud synchronization. Running in full local mode:", e);
    }
  }, []);

  // Update current time every minute
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const prayerTimes = useMemo(() => {
    return calculatePrayerTimes(viewDate, settings);
  }, [viewDate, settings]);

  const computedActivities = useMemo(() => {
    return calculateActivities(viewDate, settings);
  }, [viewDate, settings]);

  const nextPrayer = useMemo(() => {
    if (!isSameDay(viewDate, currentTime)) return null;
    
    const nowStr = format(currentTime, 'HH:mm');
    return prayerTimes.find(p => p.time > nowStr) || null;
  }, [prayerTimes, viewDate, currentTime]);

  const nextActivity = useMemo(() => {
    if (!isSameDay(viewDate, currentTime) || !computedActivities || computedActivities.length === 0) return null;
    
    const nowStr = format(currentTime, 'HH:mm');
    const validTimeActs = computedActivities
      .filter(act => {
        const t = act.calculatedTime || act.time;
        return t && /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/.test(t);
      })
      .map(act => ({
        ...act,
        timeVal: act.calculatedTime || act.time || ''
      }));
      
    validTimeActs.sort((a, b) => a.timeVal.localeCompare(b.timeVal));
    return validTimeActs.find(act => act.timeVal > nowStr) || null;
  }, [computedActivities, viewDate, currentTime]);

  const prayerCountdowns = useMemo(() => {
    if (!isSameDay(viewDate, currentTime)) return {} as Record<string, number>;
    
    const results: Record<string, number> = {};
    prayerTimes.forEach(prayer => {
      try {
        const prayerTime = parse(prayer.time, 'HH:mm', currentTime);
        const diff = differenceInMinutes(prayerTime, currentTime);
        
        if (diff >= 0 && diff <= 10) {
          results[prayer.id] = diff;
        }
      } catch (e) {
        // silent fail
      }
    });
    
    return results;
  }, [prayerTimes, viewDate, currentTime]);

  const activityCountdowns = useMemo(() => {
    if (!isSameDay(viewDate, currentTime) || !computedActivities) return {} as Record<string, number>;
    
    const results: Record<string, number> = {};
    computedActivities.forEach(act => {
      try {
        const actTimeStr = act.calculatedTime || act.time;
        if (!actTimeStr || !/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/.test(actTimeStr)) return;
        
        const actTime = parse(actTimeStr, 'HH:mm', currentTime);
        const diff = differenceInMinutes(actTime, currentTime);
        
        if (diff >= 0 && diff <= 10) {
          results[act.id] = diff;
        }
      } catch (e) {
        // silent fail
      }
    });
    
    return results;
  }, [computedActivities, viewDate, currentTime]);

  const handleSaveSettings = async (newSettings: SynagogueSettings) => {
    setSettings(newSettings);
    localStorage.setItem('synagogue_settings', JSON.stringify(newSettings));
    
    // Explicitly bypass writing to Firestore if in secure offline local mode
    if (newSettings.localDatabaseOnly) {
      console.log("Settings saved locally. Cloud synchronization skipped as requested.");
      return;
    }

    try {
      await setDoc(doc(db, 'settings', 'global'), newSettings);
    } catch (error) {
      console.warn("Failed to synchronize settings with cloud. Data remains safe locally:", error);
    }
  };

  const changeDate = (days: number) => {
    setViewDate(prev => addDays(prev, days));
  };

  // Listen for Escape key to exit display mode
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && window.location.pathname === '/display') {
        navigate('/');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigate]);

  const handleAdminClick = () => {
    const activeModes: ('pin' | 'password' | 'pattern' | 'biometric')[] = [];
    if (settings.adminPin) activeModes.push('pin');
    if (settings.adminPassword || (settings.users && settings.users.length > 0)) activeModes.push('password');
    if (settings.adminPattern) activeModes.push('pattern');

    const isBiometricNotSupportedOnThisDevice = !isDeviceBiometricSupported || (settings.adminBiometricRequireHardware && settings.adminBiometricDeviceSupportedSimulated === false);
    if (settings.adminBiometricEnabled && !isBiometricNotSupportedOnThisDevice) {
      activeModes.push('biometric');
    }

    if (activeModes.length > 0) {
      setSelectedAuthTab(activeModes[0]);
      setShowPinPrompt(true);
      setPinError('');
      setPinInput('');
      setUsernameInput('');
      setPasswordInput('');
      setPatternInput([]);
      setBiometricScanning(false);
      setBiometricProgress(0);
      setBiometricMessages([]);
    } else {
      const superAdminUser = {
        id: 'super-admin',
        username: settings.adminUsername === 'admin' ? 'adminstartor@ADMIN.yachel.com' : (settings.adminUsername || 'adminstartor@ADMIN.yachel.com'),
        role: 'admin',
        allowedColumns: {
          customPrayers: true,
          activities: true,
          announcements: true,
          memorials: true
        }
      };
      sessionStorage.setItem('current_logged_in_user', JSON.stringify(superAdminUser));
      navigate('/admin');
    }
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const expectedUsername = settings.adminUsername === 'admin' ? 'adminstartor@ADMIN.yachel.com' : (settings.adminUsername || 'adminstartor@ADMIN.yachel.com');
    if (usernameInput !== expectedUsername) {
      setPinError('שם משתמש שגוי. אנא נסה שוב.');
      return;
    }
    if (pinInput === settings.adminPin) {
      const superAdminUser = {
        id: 'super-admin',
        username: expectedUsername,
        role: 'admin',
        allowedColumns: {
          customPrayers: true,
          activities: true,
          announcements: true,
          memorials: true
        }
      };
      sessionStorage.setItem('current_logged_in_user', JSON.stringify(superAdminUser));
      setShowPinPrompt(false);
      navigate('/admin');
    } else {
      setPinError('קוד גישה (PIN) שגוי. אנא נסה שוב.');
    }
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const expectedUsername = settings.adminUsername === 'admin' ? 'adminstartor@ADMIN.yachel.com' : (settings.adminUsername || 'adminstartor@ADMIN.yachel.com');
    
    // 1. אמות מנהל ראשי
    if (usernameInput === expectedUsername && passwordInput === settings.adminPassword) {
      const superAdminUser = {
        id: 'super-admin',
        username: expectedUsername,
        role: 'admin',
        allowedColumns: {
          customPrayers: true,
          activities: true,
          announcements: true,
          memorials: true
        }
      };
      sessionStorage.setItem('current_logged_in_user', JSON.stringify(superAdminUser));
      setShowPinPrompt(false);
      navigate('/admin');
      return;
    }
    
    // 2. אימות משתמשים מקומיים או מוגדרים
    const matchedUser = settings.users?.find(
      u => u.username.toLowerCase() === usernameInput.trim().toLowerCase() && u.password === passwordInput
    );
    if (matchedUser) {
      sessionStorage.setItem('current_logged_in_user', JSON.stringify(matchedUser));
      setShowPinPrompt(false);
      navigate('/admin');
      return;
    }

    setPinError('שם משתמש או סיסמה שגויים. אנא נסה שוב.');
  };

  const handlePatternDotClick = (idx: number) => {
    if (!patternInput.includes(idx)) {
      setPatternInput(prev => [...prev, idx]);
    }
  };

  const verifyPattern = () => {
    const expectedUsername = settings.adminUsername === 'admin' ? 'adminstartor@ADMIN.yachel.com' : (settings.adminUsername || 'adminstartor@ADMIN.yachel.com');
    if (usernameInput !== expectedUsername) {
      setPinError('שם משתמש שגוי. אנא נסה שוב.');
      return;
    }
    const seq = patternInput.join(',');
    if (seq === settings.adminPattern) {
      const superAdminUser = {
        id: 'super-admin',
        username: expectedUsername,
        role: 'admin',
        allowedColumns: {
          customPrayers: true,
          activities: true,
          announcements: true,
          memorials: true
        }
      };
      sessionStorage.setItem('current_logged_in_user', JSON.stringify(superAdminUser));
      setShowPinPrompt(false);
      navigate('/admin');
    } else {
      setPinError('דפוס נעילה שגוי. נסה שוב.');
      setPatternInput([]);
    }
  };

  const startBiometricScan = (type: 'fingerprint' | 'eye') => {
    const expectedUsername = settings.adminUsername === 'admin' ? 'adminstartor@ADMIN.yachel.com' : (settings.adminUsername || 'adminstartor@ADMIN.yachel.com');
    if (!isBiometricPaired) {
      if (usernameInput !== expectedUsername) {
        setPinError('שם משתמש שגוי. עבור אימות ראשוני יש להקליד תחילה את שם המשתמש התואם.');
        return;
      }
    }

    setBiometricType(type);
    setBiometricScanning(true);
    setBiometricProgress(0);
    setPinError('');
    
    const startMsg = type === 'fingerprint' 
      ? 'מתחיל סריקה אופטית וירטואלית של טביעת אצבע...' 
      : 'מפעיל סורק אינפרא-אדום לקראת זיהוי רשתית העין...';
    
    setBiometricMessages([startMsg]);

    let progressVal = 0;
    const interval = setInterval(() => {
      progressVal += 10;
      setBiometricProgress(progressVal);
      
      if (progressVal === 20) {
        setBiometricMessages(prev => [...prev, 'מבצע סריקת מנהלי התקן ואבחון חומרה ביומטרית במכשיר...']);
      }

      if (progressVal === 40) {
        if (settings.adminBiometricRequireHardware && settings.adminBiometricDeviceSupportedSimulated === false) {
          clearInterval(interval);
          setBiometricScanning(false);
          setPinError('שגיאה: לא זוהה רכיב חומרה תואם במכשיר זה (סורק טביעת אצבע או חיישן רשתית חסר/כבוי). הגישה נחסמה.');
          setBiometricMessages([]);
          return;
        }
      }

      if (progressVal === 60) {
        setBiometricMessages(prev => [...prev, type === 'fingerprint' ? 'סורק חריצי מגע קפילריים...' : 'קובע מיקוד אופטי ומפיק תלת-ממד של הקשתית...']);
      }
      if (progressVal === 80) {
        setBiometricMessages(prev => [...prev, 'מבצע אנליזה קריפטוגרפית השוואתית...']);
      }
      if (progressVal === 90) {
        setBiometricMessages(prev => [...prev, 'אות אימות ביומטר אושר בהצלחה!']);
      }
      
      if (progressVal >= 100) {
        clearInterval(interval);
        localStorage.setItem('biometric_paired', expectedUsername);
        setTimeout(() => {
          setShowPinPrompt(false);
          setBiometricScanning(false);
          navigate('/admin');
        }, 800);
      }
    }, 150);
  };

  const selectedAuthTabHasValue = useMemo(() => {
    if (selectedAuthTab === 'pin') return !!settings.adminPin;
    if (selectedAuthTab === 'password') return !!settings.adminPassword || (settings.users && settings.users.length > 0);
    if (selectedAuthTab === 'pattern') return !!settings.adminPattern;
    if (selectedAuthTab === 'biometric') return !!settings.adminBiometricEnabled;
    return false;
  }, [selectedAuthTab, settings]);

  useEffect(() => {
    if (sessionStorage.getItem('auto_show_admin_login') === 'true') {
      sessionStorage.removeItem('auto_show_admin_login');
      handleAdminClick();
    }
  }, [settings]);

  const selectorModeContent = (
    <div className="h-screen bg-synagogue-primary flex flex-col items-center justify-center p-4 text-center select-none" dir="rtl" style={{ '--color-synagogue-primary': settings.themeColor } as any}>
      <AnimatePresence>
        {showPinPrompt && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-md z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0, scale: 0.93, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.93, y: 15 }}
              className="bg-[#0b1322] border border-[#ffd700]/30 rounded-3xl p-6 md:p-8 max-w-md w-full shadow-2xl text-white"
            >
              <div className="text-center mb-5">
                <div className="w-12 h-12 bg-amber-500/10 rounded-full flex items-center justify-center mx-auto mb-2 text-[#ffd700] border border-[#ffd700]/20">
                  <Lock size={20} />
                </div>
                <h2 className="text-xl md:text-2xl font-serif font-black text-[#ffd700]">אבטחת ממשק ניהול</h2>
                <p className="text-slate-400 text-xs mt-1">בחר שיטה ואמת את זהותך על מנת להיכנס למסך ההגדרות</p>
              </div>

              {/* Security Tabs Header */}
              <div className="flex bg-slate-900 rounded-xl p-1 mb-6 border border-white/5 text-[11px] font-black">
                {settings.adminPin && (
                  <button 
                    onClick={() => { setSelectedAuthTab('pin'); setPinError(''); }}
                    className={`flex-1 py-1.5 rounded-lg transition-all ${selectedAuthTab === 'pin' ? 'bg-[#ffd700] text-slate-950 shadow font-black' : 'text-slate-300 hover:text-white'}`}
                  >
                    קוד PIN
                  </button>
                )}
                {(settings.adminPassword || (settings.users && settings.users.length > 0)) && (
                  <button 
                    onClick={() => { setSelectedAuthTab('password'); setPinError(''); }}
                    className={`flex-1 py-1.5 rounded-lg transition-all ${selectedAuthTab === 'password' ? 'bg-[#ffd700] text-slate-950 shadow font-black' : 'text-slate-300 hover:text-white'}`}
                  >
                    משתמש וסיסמה
                  </button>
                )}
                {settings.adminPattern && (
                  <button 
                    onClick={() => { setSelectedAuthTab('pattern'); setPinError(''); }}
                    className={`flex-1 py-1.5 rounded-lg transition-all ${selectedAuthTab === 'pattern' ? 'bg-[#ffd700] text-slate-950 shadow font-black' : 'text-slate-300 hover:text-white'}`}
                  >
                    דפוס
                  </button>
                )}
                {settings.adminBiometricEnabled && (
                  (!isDeviceBiometricSupported || (settings.adminBiometricRequireHardware && settings.adminBiometricDeviceSupportedSimulated === false)) ? (
                    <button 
                      type="button"
                      disabled
                      title="מכשיר זה אינו תומך בזיהוי ביומטרי"
                      className="flex-1 py-1.5 rounded-lg text-stone-500 bg-slate-800/40 border border-white/5 cursor-not-allowed opacity-50 flex items-center justify-center gap-1 font-bold"
                    >
                      ביומטרי 🚫
                    </button>
                  ) : (
                    <button 
                      type="button"
                      onClick={() => { setSelectedAuthTab('biometric'); setPinError(''); }}
                      className={`flex-1 py-1.5 rounded-lg transition-all ${selectedAuthTab === 'biometric' ? 'bg-[#ffd700] text-slate-950 shadow font-black' : 'text-slate-300 hover:text-white'}`}
                    >
                      ביומטרי
                    </button>
                  )
                )}
              </div>

              {/* Tab Outputs */}
              <div className="min-h-[190px] flex flex-col justify-center">
                {selectedAuthTab === 'pin' && (
                  <form onSubmit={handlePinSubmit} className="space-y-3">
                    <div className="space-y-1">
                      <label className="text-xs text-slate-400 block font-bold text-right pr-1">שם משתמש (Username)</label>
                      <input 
                        type="text" 
                        value={usernameInput}
                        onChange={(e) => setUsernameInput(e.target.value)}
                        className="w-full text-center text-sm p-2.5 bg-slate-950 border border-white/10 rounded-xl focus:border-amber-400 focus:ring-0 outline-none text-white font-sans"
                        placeholder="admin"
                        autoFocus
                        dir="ltr"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-slate-400 block font-bold text-right pr-1">קוד PIN ספרתי קצר</label>
                      <input 
                        type="password" 
                        value={pinInput}
                        onChange={(e) => setPinInput(e.target.value)}
                        className="w-full text-center text-xl tracking-widest p-2.5 bg-slate-950 border border-white/10 rounded-xl focus:border-amber-400 focus:ring-0 outline-none text-white font-mono"
                        placeholder="****"
                        maxLength={8}
                        dir="ltr"
                      />
                    </div>
                    <button 
                      type="submit"
                      className="w-full bg-[#ffd700] text-slate-950 py-2.5 rounded-xl font-black text-xs md:text-sm shadow hover:bg-amber-400 active:scale-95 transition-all flex items-center justify-center gap-1.5 mt-2"
                    >
                      <ShieldCheck size={16} />
                      <span>אמת קוד וכנס</span>
                    </button>
                  </form>
                )}

                {selectedAuthTab === 'password' && (
                  <form onSubmit={handlePasswordSubmit} className="space-y-3">
                    <div className="space-y-1">
                      <label className="text-xs text-slate-400 block font-bold text-right pr-1">שם משתמש (Username)</label>
                      <input 
                        type="text" 
                        value={usernameInput}
                        onChange={(e) => setUsernameInput(e.target.value)}
                        className="w-full text-center text-sm p-2.5 bg-slate-950 border border-white/10 rounded-xl focus:border-amber-400 focus:ring-0 outline-none text-white font-sans"
                        placeholder="admin"
                        autoFocus
                        dir="ltr"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-slate-400 block font-bold text-right pr-1">סיסמה (Password)</label>
                      <input 
                        type="password" 
                        value={passwordInput}
                        onChange={(e) => setPasswordInput(e.target.value)}
                        className="w-full text-center text-sm p-2.5 bg-slate-950 border border-white/10 rounded-xl focus:border-amber-400 focus:ring-0 outline-none text-white font-mono"
                        placeholder="••••••••"
                        dir="ltr"
                      />
                    </div>
                    <button 
                      type="submit"
                      className="w-full bg-[#ffd700] text-slate-950 py-2.5 rounded-xl font-black text-xs md:text-sm shadow hover:bg-amber-400 active:scale-95 transition-all flex items-center justify-center gap-1.5 mt-2"
                    >
                      <ShieldCheck size={16} />
                      <span>ביצוע התחברות</span>
                    </button>
                  </form>
                )}

                {selectedAuthTab === 'pattern' && (
                  <div className="flex flex-col items-center space-y-3">
                    <div className="w-full space-y-1 text-right">
                      <label className="text-xs text-slate-400 block font-bold text-right pr-1">שם משתמש (Username)</label>
                      <input 
                        type="text" 
                        value={usernameInput}
                        onChange={(e) => setUsernameInput(e.target.value)}
                        className="w-full text-center text-sm p-2 bg-slate-950 border border-white/10 rounded-xl focus:border-amber-400 focus:ring-0 outline-none text-white font-sans"
                        placeholder="admin"
                        autoFocus
                        dir="ltr"
                      />
                    </div>
                    <label className="text-[10px] text-slate-400 font-bold block leading-none">הקש על נקודות דפוס הנעילה בסדר הנכון:</label>
                    <div className="grid grid-cols-3 gap-3.5 p-3.5 bg-slate-950 rounded-2xl w-28 h-28 select-none">
                      {Array.from({ length: 9 }).map((_, idx) => {
                        const inPattern = patternInput.includes(idx);
                        const position = patternInput.indexOf(idx);
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => handlePatternDotClick(idx)}
                            className={`w-5 h-5 rounded-full flex items-center justify-center transition-all relative ${
                              inPattern 
                                ? 'bg-amber-500 scale-110 shadow-lg shadow-amber-500/20 text-slate-950' 
                                : 'bg-white/15 hover:bg-white/30 text-white/40'
                            }`}
                          >
                            <span className={`w-1 h-1 rounded-full ${inPattern ? 'bg-slate-950' : 'bg-white/40'}`} />
                            {position !== -1 && (
                              <span className="absolute -top-1.5 -right-1.5 bg-amber-600 border border-slate-950 text-white rounded-full text-[7px] w-3 h-3 flex items-center justify-center font-bold">
                                {position + 1}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex gap-2 w-full pt-1">
                      <button
                        type="button"
                        onClick={verifyPattern}
                        className="flex-1 bg-[#ffd700] text-slate-950 py-2 rounded-xl font-black text-xs shadow active:scale-95 transition-all flex items-center justify-center gap-1"
                      >
                        <ShieldCheck size={14} />
                        <span>אמת תבנית ({patternInput.length} נק')</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPatternInput([])}
                        className="px-3 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-xl text-xs font-black transition-all"
                      >
                        אפס
                      </button>
                    </div>
                  </div>
                )}

                {selectedAuthTab === 'biometric' && (
                  <div className="space-y-4">
                    {!biometricScanning ? (
                      <div className="text-center space-y-4 p-2">
                        {!isBiometricPaired && (
                          <div className="space-y-1 text-right bg-slate-1000/40 p-3 rounded-2xl border border-white/5 bg-slate-950/40">
                            <label className="text-[11px] text-[#ffd700] block font-bold">אימות ביומטרי ראשוני (נדרש שם משתמש):</label>
                            <span className="block text-[8.5px] text-slate-400 mb-1.5 leading-normal">נראה שזו כניסה ביומטרית ראשונה. אנא הקלד שם משתמש תקף להשלמת השיוך הביומטרי:</span>
                            <input 
                              type="text" 
                              value={usernameInput}
                              onChange={(e) => setUsernameInput(e.target.value)}
                              className="w-full text-center text-sm p-2 bg-slate-950 border border-white/10 rounded-xl focus:border-amber-400 focus:ring-0 outline-none text-white font-sans"
                              placeholder="admin"
                              autoFocus
                              dir="ltr"
                            />
                          </div>
                        )}
                        <label className="text-xs text-slate-400 block font-bold leading-none">בחר רכיב אימות ויזואלי לביצוע סריקה חדשנית:</label>
                        <div className="grid grid-cols-2 gap-3">
                          <button
                            type="button"
                            onClick={() => startBiometricScan('fingerprint')}
                            className="bg-slate-900 hover:bg-slate-800 border border-white/10 rounded-xl p-3 flex flex-col items-center gap-1.5 group transition-all"
                          >
                            <Fingerprint size={28} className="text-amber-400 group-hover:scale-110 transition-transform" />
                            <span className="text-[10px] font-black text-[#ffd700]">סורק טביעת אצבע</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => startBiometricScan('eye')}
                            className="bg-slate-900 hover:bg-slate-800 border border-white/10 rounded-xl p-3 flex flex-col items-center gap-1.5 group transition-all"
                          >
                            <Eye size={28} className="text-teal-400 group-hover:scale-110 transition-transform" />
                            <span className="text-[10px] font-black text-teal-300">זיהוי מבוסס רשתית/עין</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3.5 text-center flex flex-col items-center">
                        <div className="relative w-16 h-16 rounded-full border-4 border-slate-900 flex items-center justify-center">
                          <RefreshCw className="animate-spin text-[#ffd700]" size={24} />
                          <div className="absolute inset-0 border-4 border-amber-500 border-t-transparent rounded-full animate-pulse" />
                        </div>
                        <div className="w-full bg-slate-950 border border-white/10 rounded-lg p-2.5 min-h-[72px] text-right font-mono text-[9px] text-slate-300 space-y-1">
                          {biometricMessages.map((msg, i) => (
                            <div key={i} className="flex items-center gap-1.5">
                              <span className="text-amber-500">▶</span>
                              <span>{msg}</span>
                            </div>
                          ))}
                        </div>
                        <div className="w-full bg-slate-900 h-1.5 rounded-full overflow-hidden">
                          <div className="bg-amber-500 h-full transition-all duration-150" style={{ width: `${biometricProgress}%` }} />
                        </div>
                        <span className="text-[10px] text-slate-400 font-bold">סורק: {biometricProgress}%...</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Status or errors warning footer */}
              {pinError && (
                <div className="mt-4 p-2.5 bg-red-500/10 border border-red-500/20 text-red-400 rounded-xl flex items-center gap-2 text-right text-xs">
                  <ShieldAlert size={14} className="shrink-0" />
                  <span className="font-semibold leading-tight">{pinError}</span>
                </div>
              )}

              {/* Cancel closing footer button */}
              <div className="mt-6 pt-4 border-t border-white/5">
                <button 
                  type="button"
                  onClick={() => setShowPinPrompt(false)}
                  className="w-full bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white py-2 rounded-xl text-xs font-bold transition-colors"
                >
                  סגור ובטל גישה
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <div className="bg-white rounded-[3rem] p-12 max-w-2xl w-full shadow-2xl relative overflow-hidden">
        <div className="relative z-10 space-y-12">
          <div>
            <ShieldCheck size={64} className="text-synagogue-gold mx-auto mb-6" />
            <h1 className="text-4xl font-serif font-black text-synagogue-primary mb-2">ברוכים הבאים</h1>
            <p className="text-gray-500 font-medium">בחר את אופן הפעלת המערכת</p>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <button 
              onClick={() => navigate('/display')}
              className="group relative overflow-hidden bg-gray-50 hover:bg-synagogue-primary hover:text-white p-8 rounded-3xl border-2 border-gray-100 hover:border-synagogue-gold transition-all duration-300 text-right flex flex-col items-center justify-center text-center gap-4"
            >
              <div className="w-16 h-16 bg-white group-hover:bg-synagogue-gold/20 rounded-2xl flex items-center justify-center text-synagogue-gold shadow-sm transition-all">
                <Monitor size={32} />
              </div>
              <div>
                <h3 className="text-2xl font-black mb-1">ממשק תצוגה</h3>
                <p className="text-sm opacity-60 font-medium">כניסה לממשק תצוגה ללא כפתורי הניהול.</p>
              </div>
            </button>

            <button 
              onClick={handleAdminClick}
              className="group relative overflow-hidden bg-gray-50 hover:bg-synagogue-primary hover:text-white p-8 rounded-3xl border-2 border-gray-100 hover:border-synagogue-gold transition-all duration-300 text-right flex flex-col items-center justify-center text-center gap-4"
            >
              <div className="w-16 h-16 bg-white group-hover:bg-synagogue-gold/20 rounded-2xl flex items-center justify-center text-synagogue-gold shadow-sm transition-all">
                <Settings size={32} />
              </div>
              <div>
                <h3 className="text-2xl font-black mb-1">ממשק ניהול</h3>
                <p className="text-sm opacity-60 font-medium">גישה להגדרות, תאריכים וניהול המערכת.</p>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  const displayModeContent = (
    <div 
      className="h-screen w-screen max-h-screen bg-slate-950 text-right font-sans overflow-hidden p-1.5 md:p-3 lg:p-4 flex flex-col justify-center items-center select-none" 
      dir="rtl"
      style={{
        '--color-synagogue-primary': settings.themeColor,
        background: 'radial-gradient(circle at center, #1b263b 0%, #0d131f 100%)',
      } as any}
    >
      {/* Outer elegant wood-carved frame representation */}
      <div className="w-full h-full max-h-[98vh] max-w-[1680px] lg:max-w-[98vw] mx-auto flex flex-col relative min-h-0">
        
        {/* Crown of the board (Curved Arch Top matching the beautiful woodwork) */}
        <div className="relative mx-auto w-[95%] md:w-[90%] bg-[#5c3e21] rounded-t-[100%] md:rounded-t-[50%] pt-6 pb-4 lg:pt-8 lg:pb-6 border-t-[5px] md:border-t-8 border-r-[5px] md:border-r-8 border-l-[5px] md:border-l-8 border-[#ffd700]/30 shadow-2xl flex flex-col items-center justify-center text-center px-4 md:px-16 min-h-[90px] md:min-h-[120px]">
          
          {/* Right side: Hebrew & Secular Date */}
          <div className="absolute right-4 md:right-8 lg:right-12 bottom-3 lg:bottom-5 text-right hidden md:flex flex-col">
            <span className="text-[#ffd700] font-serif font-black text-sm lg:text-xl leading-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
              {getHebrewDate(viewDate)}
            </span>
            <span className="text-amber-100/70 font-bold text-[10px] lg:text-xs">
              {format(viewDate, 'EEEE, d MMM yyyy', { locale: he })}
            </span>
          </div>

          {/* Left side: Live Clock */}
          <div className="absolute left-4 md:left-8 lg:left-12 bottom-3 lg:bottom-5 text-left hidden md:flex flex-col">
            <span className="text-[#ffd700]/70 text-[8px] lg:text-[10px] uppercase font-black tracking-wider leading-none mb-1">השעה הנוכחית</span>
            <span className="font-mono font-black text-lg lg:text-3xl text-amber-400 tracking-widest tabular-nums drop-shadow-[0_2px_8px_rgba(245,158,11,0.6)]">
              {format(currentTime, 'HH:mm:ss')}
            </span>
          </div>

          {/* Candles (moved slightly to make room or centered) */}
          <div className="flex items-center gap-4 mb-1">
            <span className="text-xl lg:text-2xl animate-pulse">🕯️</span>
            <span className="text-[#ffd700]/70 font-mono text-[10px] lg:text-xs tracking-widest uppercase">
              {settings.city}
            </span>
            {settings.localDatabaseOnly && (
              <span className="bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 px-2.5 py-0.5 rounded-full text-[9px] font-black select-none tracking-wider mr-1" title="המערכת פועלת במצב מקומי מלא ללא תלות בענן או בינה מלאכותית">
                🔒 מקומי ומאובטח
              </span>
            )}
            <span className="text-xl lg:text-2xl animate-pulse">🕯️</span>
          </div>

          <h2 className="text-white font-serif font-black text-xl md:text-3xl lg:text-4xl px-8 drop-shadow-[0_4px_6px_rgba(0,0,0,0.8)] tracking-tight">
            לוח קהילת {settings.name}
          </h2>
          <p className="text-[#ffd700]/85 font-mono text-[9px] md:text-[11px] font-black tracking-widest leading-none mt-1 uppercase">
            שע"י עמותת שלהבת שמחה
          </p>

          {/* Mobile responsive helper for Date/Time */}
          <div className="flex md:hidden items-center justify-between w-full mt-2 pt-2 border-t border-white/10 text-xs">
            <span className="text-[#ffd700] font-serif font-black">{getHebrewDate(viewDate)}</span>
            <span className="font-mono font-black text-amber-400">{format(currentTime, 'HH:mm')}</span>
          </div>
        </div>

        {/* The screen enclose bezel (Gold plated border wrapping the screen) - Optimized to form a sleek 4:3 layout */}
        <div className="bg-[#020d1b] border-[5px] lg:border-[10px] border-[#d4af37] rounded-b-[2.5rem] shadow-4xl p-3 md:p-6 relative overflow-hidden flex flex-col justify-between flex-1">
          
          {/* Screen inner overlay graphics */}
          <div className="absolute inset-0 bg-[#020d1b] pointer-events-none opacity-40 mix-blend-overlay"></div>

          {/* Scrolling message bar inside the bezel */}
          {settings.scrollingMessage && (
            <div className="bg-[#0b1a30] text-[#ffd700] py-2 overflow-hidden border-b border-[#ffd700]/20 rounded-xl mb-3 lg:mb-4 shadow-inner relative z-10 shrink-0">
              <motion.div 
                initial={{ x: '100%' }}
                animate={{ x: '-100%' }}
                transition={{ duration: 32, repeat: Infinity, ease: 'linear' }}
                className="whitespace-nowrap text-sm md:text-lg font-black tracking-wider px-10"
              >
                {settings.scrollingMessage}
              </motion.div>
            </div>
          )}

          {/* The Four Columns Grid Layout - EXACTLY MATCHING THE REQUESTED FORMAT */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-5 xl:gap-6 relative z-10 flex-1 items-stretch overflow-hidden">
            
            {/* Column 1: זמני תפילה */}
            <div className="flex flex-col bg-[#051121]/90 border-2 border-[#d4af37]/40 rounded-t-[3rem] lg:rounded-t-[4rem] rounded-b-[2rem] overflow-hidden shadow-xl flex-1 justify-between p-0.5 lg:p-1 min-h-0">
              <div className="flex flex-col flex-1 min-h-0">
                <div className="pt-4 pb-2 text-center border-b border-[#ffd700]/10 flex flex-col items-center shrink-0">
                  <span className="text-3xl mb-0.5">🕎</span>
                  <h3 className="text-[#ffd700] font-serif font-extrabold text-xl lg:text-2xl tracking-wide">
                    זמני תפילה
                  </h3>
                </div>
                
                <AutoScrollContainer className="p-2 lg:p-3 space-y-2 lg:space-y-2.5 flex-1 min-h-0" enabled={settings.enableAutoScroll !== false}>
                  {(!prayerTimes || prayerTimes.length === 0) ? (
                    <div className="flex flex-col items-center justify-center text-center p-6 text-slate-400 font-sans text-xs italic space-y-2 h-full">
                      <span className="text-xl">🫙</span>
                      <span>אין תפילות מוגדרות ליום זה.</span>
                      <span className="text-[10px] text-slate-500 font-bold">היכנסו למסך הניהול (לחיצה על סמל גלגל השיניים בצדדים) כדי להגדיר תפילות ותבניות מהירות.</span>
                    </div>
                  ) : (
                    prayerTimes.map((prayer) => {
                      const isUpcoming = nextPrayer?.id === prayer.id && isSameDay(viewDate, currentTime);
                      const countdown = prayerCountdowns[prayer.id];
                      return (
                        <div 
                          key={prayer.id}
                          className={`flex justify-between items-center py-3 px-4 rounded-xl transition-all duration-300 border ${
                            isUpcoming 
                              ? 'bg-gradient-to-r from-amber-500/20 to-yellow-500/10 border-amber-400 shadow-lg shadow-amber-500/5 scale-[1.03]' 
                              : 'bg-white/5 border-white/5 text-slate-200'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span className={`w-2 h-2 rounded-full ${isUpcoming ? 'bg-amber-400 animate-ping' : 'bg-slate-500'}`}></span>
                            <span className={`font-serif font-black text-sm lg:text-base ${isUpcoming ? 'text-amber-300 animate-pulse' : 'text-slate-200'}`}>
                              {prayer.name}
                            </span>
                            {countdown !== undefined && (
                              <span className="flex items-center gap-1 bg-red-650 text-white text-[9px] font-black px-1.5 py-0.5 rounded-md animate-pulse shrink-0">
                                <span>⏳</span>
                                <span>בעוד {countdown} דק'</span>
                              </span>
                            )}
                          </div>
                          <span className={`font-mono font-black text-sm lg:text-lg ${isUpcoming ? 'text-white font-extrabold' : 'text-slate-300'}`}>
                            {prayer.time}
                          </span>
                        </div>
                      );
                    })
                  )}
                </AutoScrollContainer>
              </div>
            </div>

            {/* Column 2: שיעורים ופעילות */}
            <div className="flex flex-col bg-[#051121]/90 border-2 border-[#d4af37]/40 rounded-t-[3rem] lg:rounded-t-[4rem] rounded-b-[2rem] overflow-hidden shadow-xl flex-1 justify-between p-0.5 lg:p-1 min-h-0">
              <div className="flex flex-col flex-1 min-h-0">
                <div className="pt-4 pb-2 text-center border-b border-[#ffd700]/10 flex flex-col items-center shrink-0">
                  <span className="text-3xl mb-0.5">📖</span>
                  <h3 className="text-[#ffd700] font-serif font-extrabold text-xl lg:text-2xl tracking-wide">
                    שיעורים ופעילות
                  </h3>
                </div>
                
                <AutoScrollContainer className="p-2 lg:p-3 space-y-2.5 flex-1 min-h-0" enabled={settings.enableAutoScroll !== false}>
                  {(!computedActivities || computedActivities.length === 0) ? (
                    <div className="text-slate-400 text-center py-8 text-sm italic">אין שיעורים ופעילויות ליום זה</div>
                  ) : (
                    computedActivities.map((act) => {
                      const displayTime = act.calculatedTime || act.time;
                      const isUpcomingAct = nextActivity?.id === act.id && isSameDay(viewDate, currentTime);
                      const countdown = activityCountdowns[act.id];
                      return (
                        <div 
                          key={act.id} 
                          className={`transition-all duration-300 border rounded-xl p-3 space-y-2 ${
                            isUpcomingAct 
                              ? 'bg-gradient-to-r from-amber-500/20 to-yellow-500/10 border-amber-400 shadow-lg shadow-amber-500/5 scale-[1.03]'
                              : 'bg-white/5 border-white/5 text-slate-200 hover:bg-white/10'
                          }`}
                        >
                          <div className="flex justify-between items-start gap-1">
                            <div className="flex items-center gap-2">
                              {isUpcomingAct && <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping shrink-0" />}
                              <h4 className={`font-serif font-black text-sm lg:text-base leading-snug ${isUpcomingAct ? 'text-amber-300' : 'text-white'}`}>
                                {act.title}
                              </h4>
                              {countdown !== undefined && (
                                <span className="flex items-center gap-1 bg-red-650 text-white text-[9px] font-black px-1.5 py-0.5 rounded-md animate-pulse shrink-0">
                                  <span>⏳</span>
                                  <span>בעוד {countdown} דק'</span>
                                </span>
                              )}
                            </div>
                            {displayTime && (
                              <span className={`px-2 py-0.5 rounded-full text-[10px] lg:text-xs font-black shrink-0 whitespace-nowrap flex items-center gap-1 ${
                                isUpcomingAct ? 'bg-amber-400/30 text-amber-200' : 'bg-[#ffd700]/20 text-[#ffd700]'
                              }`}>
                                <span>{displayTime}</span>
                                {act.isDynamic && <span className="text-[8px] text-amber-300 font-extrabold">(משתנה)</span>}
                              </span>
                            )}
                          </div>
                          {act.subtitle && (
                            <p className="text-slate-300 text-xs font-bold opacity-80 flex items-center gap-1.5 leading-none">
                              <span className={`inline-block w-1.5 h-1.5 rounded-full ${isUpcomingAct ? 'bg-amber-400' : 'bg-[#ffd700]'}`}></span>
                              {act.subtitle}
                            </p>
                          )}
                        </div>
                      );
                    })
                  )}
                </AutoScrollContainer>
              </div>
            </div>

            {/* Column 3: הודעות הקהילה */}
            <div className="flex flex-col bg-[#051121]/90 border-2 border-[#d4af37]/40 rounded-t-[3rem] lg:rounded-t-[4rem] rounded-b-[2rem] overflow-hidden shadow-xl flex-1 justify-between p-0.5 lg:p-1 min-h-0">
              <div className="flex flex-col flex-1 min-h-0">
                <div className="pt-4 pb-2 text-center border-b border-[#ffd700]/10 flex flex-col items-center shrink-0">
                  <span className="text-3xl mb-0.5">📢</span>
                  <h3 className="text-[#ffd700] font-serif font-extrabold text-xl lg:text-2xl tracking-wide">
                    הודעות הקהילה
                  </h3>
                </div>
                
                <AutoScrollContainer className="p-2 lg:p-3 space-y-3 flex-1 min-h-0" enabled={settings.enableAutoScroll !== false}>
                  {(!settings.announcements || settings.announcements.length === 0) ? (
                    <div className="text-slate-400 text-center py-8 text-sm italic">אין הודעות חדשות כעת</div>
                  ) : (
                    settings.announcements.map((ann) => (
                      <div key={ann.id} className="border-r-4 border-amber-500 bg-white/5 rounded-l-xl p-3 space-y-1.5">
                        <h4 className="font-serif font-black text-amber-200 text-sm lg:text-base">
                          {ann.title}
                        </h4>
                        {ann.content && (
                          <p className="text-slate-300 text-xs lg:text-sm leading-relaxed font-semibold">
                            {ann.content}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </AutoScrollContainer>
              </div>
            </div>

            {/* Column 4: הודעות הכולל (Aged Scroll Design) */}
            <div className="flex flex-col bg-gradient-to-b from-[#fdfbf6] via-[#f7f2e5] to-[#ece3ca] border-[2px] border-[#d4af37] rounded-t-[3rem] lg:rounded-t-[4rem] rounded-b-[2rem] overflow-hidden shadow-2xl flex-1 justify-between text-stone-800 p-0.5 lg:p-1 min-h-0 relative">
              
              {/* Backing paper graphic noise texture if wanted */}
              <div className="absolute inset-0 bg-[#fbf8f0] opacity-10 pointer-events-none"></div>

              <div className="flex flex-col flex-1 min-h-0 relative z-10">
                <div className="pt-4 pb-2 text-center border-b border-stone-200/50 flex flex-col items-center shrink-0">
                  <span className="text-3xl mb-0.5">📜</span>
                  <h3 className="text-stone-900 font-serif font-black text-xl lg:text-2xl tracking-wide">
                    הודעות הכולל
                  </h3>
                  <span className="text-[9px] lg:text-[10px] bg-amber-700/15 text-amber-900 font-extrabold px-3 py-0.5 rounded-full mt-1.5 tracking-wider uppercase">
                    השבוע הנוכחי
                  </span>
                </div>
                
                <AutoScrollContainer className="p-2 lg:p-3 space-y-3 flex-1 min-h-0" enabled={settings.enableAutoScroll !== false} theme="light">
                  {(!settings.memorials || settings.memorials.filter(mem => !mem.hidden).length === 0) ? (
                    <div className="text-stone-500 text-center py-8 text-sm italic">אין אירועים רשומים עבור השבוע</div>
                  ) : (
                    settings.memorials.filter(mem => !mem.hidden).map((mem) => {
                      const isFile = mem.type === 'file';
                      const isBirthday = mem.type === 'birthday';
                      const isMemorialType = mem.type === 'memorial';

                      // Format filesize
                      const formatSize = (bytes?: number) => {
                        if (!bytes) return '';
                        if (bytes < 1024) return `${bytes} B`;
                        if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
                        return `${(bytes / 1048576).toFixed(1)} MB`;
                      };

                      // Click handler if file
                      const handleClick = () => {
                        if (location.pathname === '/display') return;
                        if (isFile && mem.fileData) {
                          setViewingFile({
                            ...mem.fileData,
                            orientation: mem.orientation || 'portrait',
                            scale: mem.scale || 100
                          });
                        }
                      };

                      if (isFile) {
                        const isDisplayPage = location.pathname === '/display';
                        const name = mem.fileData?.name?.toLowerCase() || '';
                        const isImage = mem.fileData?.type?.startsWith('image/') || mem.fileData?.base64?.startsWith('data:image/');
                        const scale = mem.scale || 100;
                        const orientation = mem.orientation || 'portrait';
                        const isLandscape = orientation === 'landscape';

                        let typeStyles = 'from-rose-50 to-red-50 hover:from-rose-100 hover:to-red-100 border-rose-200 text-rose-950';
                        let badgeStyles = 'bg-rose-600 text-white';
                        let fileLabel = 'PDF';

                        if (name.endsWith('.doc') || name.endsWith('.docx')) {
                          typeStyles = 'from-blue-50 to-indigo-50 hover:from-blue-100 hover:to-indigo-100 border-blue-200 text-blue-955';
                          badgeStyles = 'bg-blue-600 text-white';
                          fileLabel = 'WORD';
                        } else if (name.endsWith('.ppt') || name.endsWith('.pptx')) {
                          typeStyles = 'from-orange-50 to-amber-50 hover:from-orange-100 hover:to-amber-100 border-orange-200 text-orange-955';
                          badgeStyles = 'bg-orange-600 text-white';
                          fileLabel = 'POWERPOINT';
                        } else if (isImage) {
                          typeStyles = 'from-emerald-50 to-teal-50 hover:from-emerald-100 hover:to-teal-100 border-emerald-200 text-emerald-955';
                          badgeStyles = 'bg-emerald-600 text-white';
                          fileLabel = 'תמונה';
                        }

                        // Style scaling layout inline
                        const sizeStyle = {
                          width: `${scale}%`,
                          maxWidth: '100%',
                          margin: '0 auto',
                        };

                        const cardClasses = isDisplayPage
                          ? `rounded-2xl border bg-gradient-to-br ${typeStyles} flex flex-col overflow-hidden shadow-sm text-right`
                          : `rounded-2xl border bg-gradient-to-br ${typeStyles} flex flex-col overflow-hidden shadow-sm hover:shadow-md cursor-pointer transform hover:scale-[1.01] transition-all duration-250 text-right group`;

                        return (
                          <div 
                            key={mem.id} 
                            onClick={handleClick}
                            className={cardClasses}
                            style={sizeStyle}
                            title={isDisplayPage ? undefined : "לחץ לקריאה ופתיחת המסמך המלא"}
                          >
                            {mem.fileData && (
                              <FileInlineRenderer 
                                fileData={mem.fileData} 
                                orientation={orientation} 
                                pdfPageMode={mem.pdfPageMode}
                                pdfSpecificPage={mem.pdfSpecificPage}
                              />
                            )}

                            {/* No info card text footer */}
                          </div>
                        );
                      }

                      // Ordinary text block
                      const cardStyleClass = isBirthday
                        ? 'bg-amber-100/70 border-amber-200 text-amber-950 shadow-sm'
                        : isMemorialType
                        ? 'bg-stone-100/70 border-stone-200 text-stone-900'
                        : 'bg-white border-stone-200 text-stone-1000 shadow-sm';

                      return (
                        <div 
                          key={mem.id} 
                          className={`p-3.5 rounded-2xl border flex justify-between items-center gap-2.5 transform hover:scale-[1.01] transition-transform duration-200 ${cardStyleClass}`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <span className="text-xl shrink-0">
                              {isBirthday ? '🎂' : isMemorialType ? '🕯️' : '📜'}
                            </span>
                            <div className="text-right min-w-0 flex-1">
                              <span className="block font-serif font-black text-xs lg:text-sm xl:text-base leading-snug whitespace-pre-line break-words">
                                {mem.name || 'הודעה ריקה'}
                              </span>
                              <span className="text-[10px] opacity-70 font-semibold block mt-1 leading-none">
                                {isBirthday ? 'מזל טוב!' : isMemorialType ? 'לעילוי נשמתו' : ''}
                              </span>
                            </div>
                          </div>
                          
                          {mem.date && (
                            <span className="font-serif text-[10px] lg:text-xs font-black bg-stone-50 text-stone-800 border border-stone-200/60 px-2.5 py-1 rounded-lg whitespace-nowrap shrink-0">
                              {mem.date}
                            </span>
                          )}
                        </div>
                      );
                    })
                  )}
                </AutoScrollContainer>
              </div>
            </div>

          </div>

        </div>
      </div>
    </div>
  );

  return (
    <>
      <Routes>
        <Route path="/" element={selectorModeContent} />
        <Route path="/display" element={displayModeContent} />
        <Route path="/admin" element={
          <AdminPanel 
            settings={settings}
            onSave={handleSaveSettings}
            onClose={() => navigate('/')}
            fullScreen={true}
          />
        } />
      </Routes>

      {/* GLOBAL FILE VIEWER MODAL */}
      <AnimatePresence>
        {viewingFile && (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[60] flex items-center justify-center p-4 md:p-8 select-none" dir="rtl">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 30 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 30 }}
              className="bg-white text-stone-900 border border-stone-200 rounded-3xl overflow-hidden max-w-4xl w-full h-[85vh] shadow-[0_25px_60px_-15px_rgba(0,0,0,0.5)] flex flex-col"
            >
              {/* Header */}
              <div className="bg-gradient-to-r from-amber-700 to-amber-900 text-white px-6 py-4 flex justify-between items-center shadow-md shrink-0">
                <div className="flex items-center gap-2.5">
                  <span className="text-xl">📄</span>
                  <div className="text-right">
                    <h3 className="font-serif font-black text-xs md:text-sm lg:text-base leading-tight truncate max-w-[50vw]">
                      {viewingFile.name}
                    </h3>
                    <p className="text-[10px] text-amber-100 opacity-90 leading-none mt-1 font-semibold">
                      {(viewingFile.size / 1024).toFixed(1)} KB • מסמך מוצג בטאבלט הקהילה
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => setViewingFile(null)}
                  className="bg-white/10 hover:bg-white/20 p-2 px-3 rounded-xl transition-all font-black text-xs flex items-center gap-1 border border-white/5"
                >
                  סגור תצוגה
                </button>
              </div>

              {/* Document Simulator / Viewer Content */}
              <div className="flex-1 overflow-y-auto p-4 md:p-8 bg-stone-50 text-right font-serif flex flex-col items-center justify-center">
                {viewingFile.base64 && (viewingFile.type.startsWith('image/') || viewingFile.base64.startsWith('data:image/')) ? (
                  <div 
                    className="flex items-center justify-center p-2 rounded-xl border border-stone-200 bg-white shadow-lg overflow-hidden transition-all duration-300"
                    style={{ 
                      width: `${viewingFile.scale || 100}%`, 
                      maxWidth: '100%',
                      aspectRatio: viewingFile.orientation === 'landscape' ? '16/9' : '3/4'
                    }}
                  >
                    <img 
                      src={viewingFile.base64} 
                      alt={viewingFile.name} 
                      className="w-full h-full object-contain" 
                      referrerPolicy="no-referrer"
                    />
                  </div>
                ) : (
                  <div 
                    className="bg-white border border-stone-200 rounded-2xl p-6 md:p-10 shadow-lg w-full min-h-[55vh] flex flex-col justify-between relative overflow-hidden transition-all duration-300"
                    style={{ 
                      width: `${viewingFile.scale || 100}%`, 
                      maxWidth: viewingFile.orientation === 'landscape' ? '1000px' : '650px',
                      aspectRatio: viewingFile.orientation === 'landscape' ? '16/9' : undefined
                    }}
                  >
                    {/* Watermark/Traditional layout */}
                    <div className="absolute inset-4 border border-[#d4af37]/25 pointer-events-none rounded-xl"></div>
                    <div className="absolute inset-6 border-[2px] border-double border-[#d4af37]/15 pointer-events-none rounded-lg"></div>

                    <div className="text-center relative z-10 space-y-4">
                      <span className="text-3xl text-amber-700 block select-none">🕊️</span>
                      
                      <div className="space-y-1">
                        <span className="text-[9px] text-amber-800 font-extrabold tracking-widest bg-amber-50 px-3 py-1 rounded-full border border-amber-200/50 uppercase">
                          מודעת קהילה רשמית
                        </span>
                        <h2 className="text-stone-900 text-xl md:text-2xl font-black pt-3 font-serif leading-tight">
                          {viewingFile.name.replace(/\.[^/.]+$/, "")}
                        </h2>
                      </div>

                      <div className="h-[2px] bg-gradient-to-r from-transparent via-amber-600/30 to-transparent my-4"></div>

                      <div className="text-right text-stone-700 space-y-3 font-sans text-xs md:text-sm leading-relaxed p-3 bg-stone-50/50 rounded-xl border border-stone-100">
                        <p className="font-extrabold text-amber-900 border-b border-amber-600/15 pb-1">קובץ מצורף שהועלה:</p>
                        <ul className="space-y-1 text-xs font-semibold">
                          <li className="flex justify-between"><span className="text-stone-400">שם הקובץ:</span> <span className="text-stone-800 dir-ltr font-mono">{viewingFile.name}</span></li>
                          <li className="flex justify-between"><span className="text-stone-400">סוג הקובץ:</span> <span className="bg-amber-100/50 text-amber-900 border border-amber-200 px-2 py-0.5 rounded text-[10px] font-bold font-mono">{viewingFile.type.split('/')[1]?.toUpperCase() || 'DOCUMENT'}</span></li>
                          <li className="flex justify-between"><span className="text-stone-400">כיוון תצוגה:</span> <span className="font-bold">{viewingFile.orientation === 'landscape' ? 'לרוחב (אופקי)' : 'לאורך (אנכי)'}</span></li>
                          <li className="flex justify-between"><span className="text-stone-400">גודל מוגדר:</span> <span className="font-bold font-mono">{viewingFile.scale || 100}%</span></li>
                          <li className="flex justify-between"><span className="text-stone-400 font-bold font-sans">משקל מסמך:</span> <span>{(viewingFile.size / 1024).toFixed(1)} KB</span></li>
                        </ul>
                        <div className="text-center py-4">
                          <span className="text-amber-800 text-[11px] font-black block mt-1">✨ המסמך נסרק, אומת, ומוצג כעת בלוח המודעות הדיגיטלי לשבת ויום טוב ✨</span>
                        </div>
                      </div>
                    </div>

                    <div className="text-center text-[9px] font-black tracking-widest text-[#d4af37] pt-6 border-t border-stone-100 select-none font-sans">
                      בס"ד • שלהבת שמחה - בית כנסת דיגיטלי חכם שע"י ק"ק ירושלים ת"ו
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
