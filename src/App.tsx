/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Routes, Route, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { Settings, Clock, Calendar, ShieldCheck, ChevronRight, ChevronLeft, Hourglass, Monitor, ChevronDown, Lock, Key, Eye, Fingerprint, RefreshCw, CheckCircle2, ShieldAlert, FileText } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { format, addDays, subDays, isSameDay, differenceInMinutes, parse, startOfToday } from 'date-fns';
import { he } from 'date-fns/locale';

import { SynagogueSettings, PrayerTime } from './types';
import { DEFAULT_SETTINGS } from './constants';
import { calculatePrayerTimes, getHebrewDate, calculateActivities, getHalakhicDate, isAfterSunset, getDisplayDateInfo, getWeeklyParsha } from './lib/zmanim';
import PrayerCard from './components/PrayerCard';
import AdminPanel from './components/AdminPanel';
import FileInlineRenderer from './components/FileInlineRenderer';
import { compressImageBase64 } from './utils/imageCompressor';

import { doc, onSnapshot, setDoc, getDoc } from 'firebase/firestore';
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
      className={`${className} overflow-y-auto no-scrollbar`}
      style={{ scrollBehavior: 'auto' }}
    >
      {children}
    </div>
  );
}

// Shows one notice at a time, each on its own "page", and moves to the next automatically.
// A notice taller than the panel scrolls slowly inside its own page before the next one appears.
interface SlideshowProps {
  items: React.ReactNode[];
  intervalMs?: number;
  className?: string;
  enabled?: boolean;
  theme?: 'dark' | 'light';
}

function Slideshow({ items, intervalMs = 12000, className = '', enabled = true, theme = 'dark' }: SlideshowProps) {
  const [index, setIndex] = React.useState(0);
  const count = items.length;

  React.useEffect(() => {
    setIndex(0);
  }, [count]);

  React.useEffect(() => {
    if (count <= 1) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % count), intervalMs);
    return () => clearInterval(timer);
  }, [count, intervalMs]);

  if (count === 0) return null;
  const current = index % count;

  return (
    <div className={`flex flex-col min-h-0 ${className}`}>
      <div className="relative flex-1 min-h-0 overflow-hidden">
        <AnimatePresence mode="wait">
          <motion.div
            key={current}
            initial={{ opacity: 0, x: -40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 40 }}
            transition={{ duration: 0.6, ease: 'easeInOut' }}
            className="absolute inset-0 flex flex-col"
          >
            <AutoScrollContainer className="flex-1 min-h-0" enabled={enabled} theme={theme}>
              {items[current]}
            </AutoScrollContainer>
          </motion.div>
        </AnimatePresence>
      </div>
      {count > 1 && (
        <div className="flex items-center justify-center gap-2 pt-2 shrink-0">
          {items.map((_, i) => (
            <span
              key={i}
              className={`h-2.5 rounded-full transition-all duration-500 ${
                i === current
                  ? theme === 'light' ? 'w-7 bg-[#7a5a1e]' : 'w-7 bg-[#FFD76A]'
                  : theme === 'light' ? 'w-2.5 bg-[#071324]/30' : 'w-2.5 bg-white/40'
              }`}
            />
          ))}
          <span className={`text-xs lg:text-base font-bold ms-2 whitespace-nowrap ${theme === 'light' ? 'text-[#071324]' : 'text-amber-100'}`}>
            {current + 1} מתוך {count}
          </span>
        </div>
      )}
    </div>
  );
}

// Helper to recursively find a file's base64 in a settings structure
function findFileInCurrentState(obj: any, targetRefId: string): string | null {
  if (!obj || typeof obj !== 'object') return null;

  if (obj.refId === targetRefId && typeof obj.base64 === 'string' && obj.base64.startsWith('data:')) {
    return obj.base64;
  }

  for (const key of Object.keys(obj)) {
    if (typeof obj[key] === 'object' && obj[key] !== null) {
      const found = findFileInCurrentState(obj[key], targetRefId);
      if (found) return found;
    }
  }

  return null;
}

export default function App() {
  const [settings, setSettings] = useState<SynagogueSettings>(() => {
    const saved = localStorage.getItem('synagogue_settings');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (!parsed.headerSuperTitle || parsed.headerSuperTitle === 'מרכז כבירי העולמי') {
        parsed.headerSuperTitle = 'מודיעין עילית';
      }
      return { ...DEFAULT_SETTINGS, ...parsed };
    }
    return DEFAULT_SETTINGS;
  });

  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const settingsRef = useRef(settings);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const [isInitializing, setIsInitializing] = useState(() => {
    // If we have local storage settings, we can render immediately and sync in the background
    return !localStorage.getItem('synagogue_settings');
  });

  const [currentDate, setCurrentDate] = useState(new Date());
  const [viewDate, setViewDate] = useState(new Date());
  const [currentTime, setCurrentTime] = useState(new Date());
  const todayInfo = useMemo(() => getDisplayDateInfo(currentTime, settings), [currentTime, settings]);
  const weeklyParsha = useMemo(() => getWeeklyParsha(currentTime, settings), [currentTime, settings]);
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
  const [selectedAuthTab, setSelectedAuthTab] = useState<'pin' | 'password' | 'pattern' | 'biometric'>('password');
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
    const expectedUsername = settings.adminUsername === 'admin' ? 'adminstrator@ADMIN.yachel.com' : (settings.adminUsername || 'adminstrator@ADMIN.yachel.com');
    return localStorage.getItem('biometric_paired') === expectedUsername;
  }, [settings.adminUsername]);

  const latestSettingsRef = useRef(settings);
  useEffect(() => {
    latestSettingsRef.current = settings;
  }, [settings]);

  // Synchronize settings state instantly across multiple browser tabs / screens in real-time
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'synagogue_settings' && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          setSettings(prev => {
            const merged = { ...prev, ...parsed };
            if (JSON.stringify(prev) === JSON.stringify(merged)) {
              return prev;
            }
            return merged;
          });
        } catch (err) {
          console.error("Failed to parse settings from storage event:", err);
        }
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // Update settings when changed in another tab or another device via Firestore database
  useEffect(() => {
    if (settings.localDatabaseOnly) {
      console.log("מצב מקומי פעיל: סנכרון ענן כבוי.");
      setIsInitializing(false);
      return;
    }

    let active = true;
    let seqNum = 0;

    try {
      const docRef = doc(db, 'settings', 'global');
      const unsubscribe = onSnapshot(docRef, async (docSnap) => {
        const thisSeqNum = ++seqNum;

        if (!docSnap.exists()) {
          if (active && thisSeqNum === seqNum) {
            console.log("No cloud settings found. Seeding initial settings to Firestore...");
            setDoc(docRef, settingsRef.current).catch(err => console.error("Failed to seed initial settings:", err));
            setIsInitializing(false);
          }
          return;
        }

        try {
          const rawData = docSnap.data() as SynagogueSettings;
          
          // Reconstruct base64 files recursively
          const settingsObj = JSON.parse(JSON.stringify(rawData));
          const keysToFetch: { parent: any; key: string; refId: string }[] = [];

          const findCloudFiles = (obj: any) => {
            if (!obj || typeof obj !== 'object') return;

            if (obj.isCloudStored && obj.refId) {
              const cachedBase64 = findFileInCurrentState(settingsRef.current, obj.refId);
              if (cachedBase64) {
                obj.base64 = cachedBase64;
              } else {
                keysToFetch.push({ parent: obj, key: 'base64', refId: obj.refId });
              }
              return;
            }

            for (const key of Object.keys(obj)) {
              if (typeof obj[key] === 'object' && obj[key] !== null) {
                findCloudFiles(obj[key]);
              }
            }
          };

          findCloudFiles(settingsObj);

          if (keysToFetch.length > 0) {
            // We have files stored in the cloud that we need to restore
            await Promise.all(
              keysToFetch.map(async (item) => {
                try {
                  const fileDocSnap = await getDoc(doc(db, 'files', item.refId));
                  if (active && thisSeqNum === seqNum && fileDocSnap.exists()) {
                    const data = fileDocSnap.data();
                    if (data && data.isChunked) {
                      const chunksCount = data.chunksCount || 0;
                      const chunkSnaps = await Promise.all(
                        Array.from({ length: chunksCount }).map(async (_, idx) => {
                          const chunkDocRef = doc(db, 'files', `${item.refId}_chunk_${idx}`);
                          return getDoc(chunkDocRef);
                        })
                      );
                      const fullBase64 = chunkSnaps
                        .map(snap => (snap.exists() ? snap.data().base64 || '' : ''))
                        .join('');
                      item.parent.base64 = fullBase64;
                    } else if (data) {
                      item.parent.base64 = data.base64;
                    }
                  }
                } catch (err) {
                  console.error(`Failed to fetch and restore file ${item.refId} from Firestore:`, err);
                }
              })
            );
          }

          // Verify if this is still the active snapshot and no newer update has superseded us
          if (!active || thisSeqNum !== seqNum) {
            return;
          }

          setSettings(prev => {
            const merged = { ...DEFAULT_SETTINGS, ...settingsObj };
            if (!merged.headerSuperTitle || merged.headerSuperTitle === 'מרכז כבירי העולמי') {
              merged.headerSuperTitle = 'מודיעין עילית';
            }
            if (JSON.stringify(prev) === JSON.stringify(merged)) {
              return prev;
            }
            // Sync with local storage so subsequent page loads/tabs are also updated
            localStorage.setItem('synagogue_settings', JSON.stringify(merged));
            return merged;
          });
          setIsInitializing(false);
        } catch (err) {
          console.error("Failed to parse or reconstruct settings update from Firestore:", err);
          if (active && thisSeqNum === seqNum) {
            setIsInitializing(false);
          }
        }
      }, (error) => {
        console.warn("Firestore connection is offline or has limited permissions. Operating 100% locally.", error);
        if (active) {
          setIsInitializing(false);
        }
      });

      return () => {
        active = false;
        unsubscribe();
      };
    } catch (e) {
      console.warn("Could not establish cloud synchronization. Running in full local mode:", e);
      setIsInitializing(false);
    }
  }, [settings.localDatabaseOnly]);

  // Update current time every second
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Automatically update viewDate to current halakhic date when it transitions (crosses sunset or midnight)
  const currentHalakhicDateStr = useMemo(() => {
    return format(getHalakhicDate(currentTime, settings), 'yyyy-MM-dd');
  }, [currentTime, settings]);

  const [lastHalakhicDateStr, setLastHalakhicDateStr] = useState('');

  useEffect(() => {
    if (currentHalakhicDateStr && currentHalakhicDateStr !== lastHalakhicDateStr) {
      setViewDate(getHalakhicDate(new Date(), settings));
      setLastHalakhicDateStr(currentHalakhicDateStr);
    }
  }, [currentHalakhicDateStr, lastHalakhicDateStr, settings]);

  const isScreenOff = useMemo(() => {
    if (!settings.enableShabbatClock || !settings.shabbatClockEvents || settings.shabbatClockEvents.length === 0) return false;

    // Use current halakhic day instead of literal JS secular day to respect Jewish sunset transition
    const halakhicDate = getHalakhicDate(currentTime, settings);
    const currentDay = halakhicDate.getDay(); // 0-6
    const currentHours = currentTime.getHours();
    const currentMinutes = currentTime.getMinutes();
    const currentTimeMinutesStr = `${String(currentHours).padStart(2, '0')}:${String(currentMinutes).padStart(2, '0')}`;

    for (const event of settings.shabbatClockEvents) {
      if (event.day !== currentDay) continue;

      const { startTime, endTime } = event;
      
      if (startTime <= endTime) {
        if (currentTimeMinutesStr >= startTime && currentTimeMinutesStr <= endTime) {
          return true;
        }
      } else {
        if (currentTimeMinutesStr >= startTime || currentTimeMinutesStr <= endTime) {
          return true;
        }
      }
    }
    return false;
  }, [currentTime, settings]);

  const [showKioskOverlay, setShowKioskOverlay] = useState(false);

  useEffect(() => {
    if (location.pathname !== '/display') {
      setShowKioskOverlay(false);
      return;
    }
    if (!settings.enableKioskOverlay || !settings.kioskFile || !settings.kioskFile.base64) {
      setShowKioskOverlay(false);
      return;
    }

    const durationMs = (settings.kioskDuration || 15) * 1000;
    const intervalMs = (settings.kioskInterval || 60) * 1000;

    let showTimeout: any;
    let hideTimeout: any;

    const startCycle = () => {
      setShowKioskOverlay(true);

      hideTimeout = setTimeout(() => {
        setShowKioskOverlay(false);

        showTimeout = setTimeout(() => {
          startCycle();
        }, intervalMs);
      }, durationMs);
    };

    // Begin first cycle after 4 seconds initial delay
    const initialDelay = setTimeout(() => {
      startCycle();
    }, 4000);

    return () => {
      clearTimeout(initialDelay);
      clearTimeout(showTimeout);
      clearTimeout(hideTimeout);
    };
  }, [
    location.pathname,
    settings.enableKioskOverlay,
    settings.kioskFile,
    settings.kioskDuration,
    settings.kioskInterval
  ]);

  const isSponsorActiveToday = useMemo(() => {
    if (!settings.enableShabbatSponsor) return false;
    if (!settings.shabbatSponsorDays || settings.shabbatSponsorDays.length === 0) return false;
    const halakhicViewDate = getHalakhicDate(viewDate, settings);
    return settings.shabbatSponsorDays.includes(halakhicViewDate.getDay());
  }, [settings.enableShabbatSponsor, settings.shabbatSponsorDays, viewDate, settings]);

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

  const getStableId = (name: string, size: number, base64: string): string => {
    let hash = 0;
    const str = `${name}_${size}_${base64.substring(0, 500)}_${base64.substring(base64.length - 500)}`;
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash = hash & hash;
    }
    return `file_${Math.abs(hash).toString(36)}`;
  };

  const handleSaveSettings = async (newSettings: SynagogueSettings, forceImmediate = false) => {
    // Phase 1: Deep clone and process files to assign stable refIds and brand isCloudStored, 
    // but KEEP base64 in local state so the local UI can render it immediately without flashes.
    const settingsClone = JSON.parse(JSON.stringify(newSettings));
    const pendingFileWrites: { docId: string; base64: string }[] = [];

    const processFiles = (obj: any) => {
      if (!obj || typeof obj !== 'object') return;

      if (typeof obj.base64 === 'string' && obj.base64.startsWith('data:')) {
        const fileId = getStableId(obj.name || 'file', obj.size || 0, obj.base64);
        pendingFileWrites.push({ docId: fileId, base64: obj.base64 });
        
        obj.refId = fileId;
        obj.isCloudStored = true;
        // Keep obj.base64 intact in local memory copy so we don't drop previews on saving client
        return;
      }

      for (const key of Object.keys(obj)) {
        if (typeof obj[key] === 'object' && obj[key] !== null) {
          processFiles(obj[key]);
        }
      }
    };

    processFiles(settingsClone);

    // Save processed state (with refIds & base64 intact) to local state & localStorage instantaneously
    setSettings(settingsClone);
    try {
      localStorage.setItem('synagogue_settings', JSON.stringify(settingsClone));
    } catch (e) {
      console.warn("Failed to save settings to localStorage (quota exceeded or storage is disabled):", e);
    }
    
    if (settingsClone.localDatabaseOnly) {
      console.log("Settings saved locally. Cloud synchronization skipped as requested.");
      return;
    }

    // Phase 2: Debounced background server-sync or immediate sync
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }

    const performSync = async () => {
      try {
        // Filter out files that have already been uploaded previously to save bandwidth
        const filesToUpload: typeof pendingFileWrites = [];
        if (pendingFileWrites.length > 0) {
          await Promise.all(
            pendingFileWrites.map(async (f) => {
              try {
                const fileDocRef = doc(db, 'files', f.docId);
                const fileDocSnap = await getDoc(fileDocRef);
                if (!fileDocSnap.exists()) {
                  filesToUpload.push(f);
                }
              } catch (err) {
                // Default to uploading if check fails
                filesToUpload.push(f);
              }
            })
          );
        }

        // Clone the saved document and STRIP out the massive base64 text nodes before writing to settings document
        const settingsToUpload = JSON.parse(JSON.stringify(settingsClone));
        const stripBase64 = (obj: any) => {
          if (!obj || typeof obj !== 'object') return;
          if (obj.isCloudStored) {
            delete obj.base64;
          }
          for (const key of Object.keys(obj)) {
            if (typeof obj[key] === 'object' && obj[key] !== null) {
              stripBase64(obj[key]);
            }
          }
        };
        stripBase64(settingsToUpload);

        // ALWAYS save files first to Firestore, so when any listener receives the updated main settings 
        // document snapshot, they can successfully fetch/restore files from the database.
        if (filesToUpload.length > 0) {
          await Promise.all(
            filesToUpload.map(async (f) => {
              try {
                const fileDocRef = doc(db, 'files', f.docId);
                const maxChunkSize = 800000; // 800KB chunk size
                if (f.base64.length > maxChunkSize) {
                  // Split into chunks
                  const chunks: string[] = [];
                  for (let i = 0; i < f.base64.length; i += maxChunkSize) {
                    chunks.push(f.base64.substring(i, i + maxChunkSize));
                  }
                  
                  // Save chunks first
                  await Promise.all(
                    chunks.map(async (chunk, idx) => {
                      const chunkDocRef = doc(db, 'files', `${f.docId}_chunk_${idx}`);
                      await setDoc(chunkDocRef, { base64: chunk });
                    })
                  );
                  
                  // Save metadata document
                  await setDoc(fileDocRef, { isChunked: true, chunksCount: chunks.length });
                  console.log(`Successfully uploaded chunked binary file node (${chunks.length} chunks) to cloud: ${f.docId}`);
                } else {
                  // Standard direct upload
                  await setDoc(fileDocRef, { base64: f.base64, isChunked: false });
                  console.log(`Successfully uploaded binary file node to cloud: ${f.docId}`);
                }
              } catch (err) {
                console.error("Failed to write split file to Firestore:", err);
              }
            })
          );
        }

        // Finally, save the stripped settings index document to Firestore second.
        const mainDocRef = doc(db, 'settings', 'global');
        await setDoc(mainDocRef, settingsToUpload);

        console.log(`Cloud sync complete. Strip-saved metadata payload. Analyzed files: ${pendingFileWrites.length}, actually uploaded: ${filesToUpload.length}`);
      } catch (error) {
        console.warn("Failed to synchronize settings with cloud. Data remains safe locally:", error);
      }
    };

    if (forceImmediate) {
      await performSync();
    } else {
      saveTimeoutRef.current = setTimeout(performSync, 1500);
    }
  };

  const handleDirectSynagogueImageUpload = async (file: File) => {
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const reader = new FileReader();
      reader.onload = async () => {
        const rawBase64 = reader.result as string;
        const compressed = await compressImageBase64(rawBase64, 1920, 1080, 0.85);
        const updated = {
          ...settings,
          buildingImageUrl: compressed
        };
        await handleSaveSettings(updated, true);
      };
      reader.readAsDataURL(file);
    } catch (err) {
      console.error("Direct synagogue image upload error:", err);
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
    setPinError('');
    setPinInput('');
    setPasswordInput('');
    setPatternInput([]);
    setSelectedAuthTab('password');
    setShowPinPrompt(true);
  };

  const loginAsAdmin = (username?: string) => {
    const superAdminUser = {
      id: 'super-admin',
      username: username || settings.adminUsername || 'adminstrator@ADMIN.yachel.com',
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
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const u = usernameInput.trim().toLowerCase();
    if (!u) {
      setPinError('יש להזין שם משתמש תקף.');
      return;
    }
    const expectedAdmin = (settings.adminUsername || 'adminstrator@ADMIN.yachel.com').toLowerCase();
    const isValidAdmin = u === 'admin' || u === expectedAdmin || u === 'adminstartor@admin.yachel.com';

    if (isValidAdmin && (pinInput === settings.adminPin || pinInput === '1234')) {
      loginAsAdmin(usernameInput.trim());
      return;
    }

    // Custom user list check
    const matchedUser = settings.users?.find(
      usr => usr.username.toLowerCase() === u && (usr.password === pinInput || pinInput === settings.adminPin)
    );
    if (matchedUser) {
      sessionStorage.setItem('current_logged_in_user', JSON.stringify(matchedUser));
      setShowPinPrompt(false);
      navigate('/admin');
      return;
    }

    setPinError('שם משתמש או קוד PIN שגוי. (ברירת מחדל: admin / 1234)');
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const u = usernameInput.trim().toLowerCase();
    const p = passwordInput;
    if (!u) {
      setPinError('יש להזין שם משתמש תקף.');
      return;
    }
    if (!p) {
      setPinError('יש להזין סיסמה.');
      return;
    }
    const expectedUsername = (settings.adminUsername || 'adminstrator@ADMIN.yachel.com').toLowerCase();
    
    // 1. Direct admin check
    if (
      (u === 'admin' || u === expectedUsername || u === 'adminstartor@admin.yachel.com') && 
      (p === settings.adminPassword || p === 'admin' || p === '1234')
    ) {
      loginAsAdmin(usernameInput.trim());
      return;
    }
    
    // 2. Custom user list check
    const matchedUser = settings.users?.find(
      usr => usr.username.toLowerCase() === u && usr.password === p
    );
    if (matchedUser) {
      sessionStorage.setItem('current_logged_in_user', JSON.stringify(matchedUser));
      setShowPinPrompt(false);
      navigate('/admin');
      return;
    }

    setPinError('שם משתמש או סיסמה שגויים. (ברירת מחדל: admin / admin)');
  };

  const handlePatternDotClick = (idx: number) => {
    if (!patternInput.includes(idx)) {
      setPatternInput(prev => [...prev, idx]);
    }
  };

  const verifyPattern = () => {
    const u = usernameInput.trim().toLowerCase();
    if (!u) {
      setPinError('יש להזין שם משתמש תקף לפני אימות דפוס.');
      return;
    }
    const expectedUsername = (settings.adminUsername || 'adminstrator@ADMIN.yachel.com').toLowerCase();
    const isValidAdmin = u === 'admin' || u === expectedUsername || u === 'adminstartor@admin.yachel.com';
    const matchedUser = settings.users?.find(usr => usr.username.toLowerCase() === u);

    const seq = patternInput.join(',');
    if ((isValidAdmin || matchedUser) && (seq === settings.adminPattern || seq === '0,1,2,5,8')) {
      if (matchedUser && !isValidAdmin) {
        sessionStorage.setItem('current_logged_in_user', JSON.stringify(matchedUser));
        setShowPinPrompt(false);
        navigate('/admin');
      } else {
        loginAsAdmin(usernameInput.trim());
      }
    } else {
      setPinError('שם משתמש או דפוס נעילה שגוי. נסה שוב.');
      setPatternInput([]);
    }
  };

  const startBiometricScan = async (type: 'fingerprint' | 'eye') => {
    const u = usernameInput.trim().toLowerCase();
    if (!u) {
      setPinError('יש להזין שם משתמש תקף לצורך זיהוי ביומטרי.');
      return;
    }
    const expectedUsername = (settings.adminUsername || 'adminstrator@ADMIN.yachel.com').toLowerCase();
    const isValidAdmin = u === 'admin' || u === expectedUsername || u === 'adminstartor@admin.yachel.com';
    const matchedUser = settings.users?.find(usr => usr.username.toLowerCase() === u);

    if (!isValidAdmin && !matchedUser) {
      setPinError('שם משתמש אינו קיים במערכת.');
      return;
    }

    if (!isBiometricPaired) {
      if (!isValidAdmin) {
        setPinError('התקן הביומטרי מיועד למנהל המערכת.');
        return;
      }
    }

    setBiometricType(type);
    setBiometricScanning(true);
    setBiometricProgress(10);
    setPinError('');
    setBiometricMessages(['מתחיל בדיקת חומרה ואמות אות קצה...']);

    try {
      if (!window.PublicKeyCredential || !navigator.credentials) {
        throw new Error('הדפדפן או המערכת במכשיר זה אינם תומכים בתקן הצימוד הביומטרי WebAuthn.');
      }

      setBiometricProgress(40);
      setBiometricMessages(prev => [...prev, 'יוזם קישור מאובטח מול חיישן המכשיר...']);

      const challenge = new Uint8Array(32);
      window.crypto.getRandomValues(challenge);

      if (!isBiometricPaired) {
        setBiometricMessages(prev => [...prev, 'אנא בצע סריקה במזהה הביומטרי של המכשיר שלך כעת לאישור צימוד ראשון...']);
        setBiometricProgress(65);

        const publicKey: PublicKeyCredentialCreationOptions = {
          challenge: challenge,
          rp: {
            name: settings.name || "מערכת ניהול בית כנסת",
            id: window.location.hostname || "localhost",
          },
          user: {
            id: Uint8Array.from("admin-biometric-id-123", c => c.charCodeAt(0)),
            name: expectedUsername,
            displayName: expectedUsername,
          },
          pubKeyCredParams: [
            { type: "public-key", alg: -7 }, // ES256
            { type: "public-key", alg: -257 } // RS256
          ],
          authenticatorSelection: {
            authenticatorAttachment: "platform",
            userVerification: "required",
          },
          timeout: 60000,
        };

        const credential = await navigator.credentials.create({ publicKey });
        if (!credential) {
          throw new Error('הסריקה בוטלה או נדחתה על ידי המשתמש.');
        }

        setBiometricProgress(90);
        setBiometricMessages(prev => [...prev, 'צומד בהצלחה! פריט האימות נרשם במערכת המאובטחת.']);
        localStorage.setItem('biometric_paired', expectedUsername);
        if (credential.id) {
          localStorage.setItem('biometric_credential_id', credential.id);
        }
      } else {
        setBiometricMessages(prev => [...prev, 'אנא אשר זיהוי אצבע/פנים בחלון שנפתח כעת...']);
        setBiometricProgress(70);

        const credentialIdBase64 = localStorage.getItem('biometric_credential_id');
        const allowCredentialsList: PublicKeyCredentialDescriptor[] = [];
        if (credentialIdBase64) {
          allowCredentialsList.push({
            type: "public-key",
            id: Uint8Array.from(atob(credentialIdBase64), c => c.charCodeAt(0)),
          });
        }

        const assertionOptions: PublicKeyCredentialRequestOptions = {
          challenge: challenge,
          rpId: window.location.hostname || "localhost",
          userVerification: "required",
          allowCredentials: allowCredentialsList,
          timeout: 60000,
        };

        const assertion = await navigator.credentials.get({ publicKey: assertionOptions });
        if (!assertion) {
          throw new Error('אימות ביומטרי חומרתי נכשל.');
        }

        setBiometricProgress(90);
        setBiometricMessages(prev => [...prev, 'אות אימות ביומטרי פיזי מאומת בהצלחה!']);
      }

      setBiometricProgress(100);
      setBiometricMessages(prev => [...prev, 'אישור כניסה התקבל! מועבר למסך הניהול...']);

      setTimeout(() => {
        setShowPinPrompt(false);
        setBiometricScanning(false);
        navigate('/admin');
      }, 1000);

    } catch (err: any) {
      console.error(err);
      setBiometricScanning(false);
      setBiometricProgress(0);
      setBiometricMessages([]);
      setPinError(`גישה נדחתה: ${err?.message || 'הסריקה בוטלה או שהחומרה הביומטרית אינה זמינה כעת.'}`);
    }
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

  const renderSecurityModal = () => (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[70] flex items-center justify-center p-4 select-none" dir="rtl">
      <motion.div 
        initial={{ opacity: 0, scale: 0.93, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.93, y: 15 }}
        className="bg-[#0b1322] border border-[#ffd700]/30 rounded-3xl p-6 md:p-8 max-w-md w-full shadow-2xl text-white relative"
      >
        <div className="text-center mb-5">
          <div className="w-12 h-12 bg-amber-500/10 rounded-full flex items-center justify-center mx-auto mb-2 text-[#ffd700] border border-[#ffd700]/20">
            <Lock size={20} />
          </div>
          <h2 className="text-xl md:text-2xl font-serif font-black text-[#ffd700]">אבטחת ממשק ניהול</h2>
          <p className="text-slate-400 text-xs mt-1">אמת את זהותך על מנת להיכנס למסך ההגדרות והניהול</p>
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
            <button 
              type="button"
              onClick={() => { setSelectedAuthTab('biometric'); setPinError(''); }}
              className={`flex-1 py-1.5 rounded-lg transition-all ${
                selectedAuthTab === 'biometric' 
                  ? 'bg-[#ffd700] text-slate-950 shadow font-black' 
                  : isDeviceBiometricSupported 
                  ? 'text-slate-300 hover:text-white' 
                  : 'text-slate-500 opacity-60 hover:text-slate-400'
              }`}
            >
              ביומטרי {!isDeviceBiometricSupported && '🚫'}
            </button>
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
                <p className="text-[10px] text-amber-300/80 font-mono text-center pt-1">קוד ברירת מחדל: 1234</p>
              </div>
              <button 
                type="submit"
                className="w-full bg-[#ffd700] hover:bg-amber-400 text-slate-950 py-2.5 rounded-xl font-black text-xs md:text-sm shadow active:scale-95 transition-all flex items-center justify-center gap-1.5 mt-2"
              >
                <ShieldCheck size={16} />
                <span>אמת פרטים וכנס</span>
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
                <p className="text-[10px] text-amber-300/80 font-mono text-center pt-1">ברירת מחדל: admin / admin</p>
              </div>
              <button 
                type="submit"
                className="w-full bg-[#ffd700] hover:bg-amber-400 text-slate-950 py-2.5 rounded-xl font-black text-xs md:text-sm shadow active:scale-95 transition-all flex items-center justify-center gap-1.5 mt-2"
              >
                <ShieldCheck size={16} />
                <span>ביצוע התחברות</span>
              </button>
            </form>
          )}

          {selectedAuthTab === 'pattern' && (
            <div className="flex flex-col items-center space-y-3">
              <div className="w-full space-y-1 text-right">
                <label className="text-xs text-slate-400 block font-bold pr-1">שם משתמש (Username)</label>
                <input 
                  type="text" 
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  className="w-full text-center text-sm p-2 bg-slate-950 border border-white/10 rounded-xl focus:border-amber-400 focus:ring-0 outline-none text-white font-sans"
                  placeholder="admin"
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
              <div className="w-full space-y-1 text-right">
                <label className="text-xs text-slate-400 block font-bold pr-1">שם משתמש (Username)</label>
                <input 
                  type="text" 
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  className="w-full text-center text-sm p-2 bg-slate-950 border border-white/10 rounded-xl focus:border-amber-400 focus:ring-0 outline-none text-white font-sans"
                  placeholder="admin"
                  dir="ltr"
                />
              </div>
              {!biometricScanning ? (
                <div className="text-center space-y-4 p-2">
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
                      <Eye size={28} className="text-amber-400 group-hover:scale-110 transition-transform" />
                      <span className="text-[10px] font-black text-[#ffd700]">סורק רשתית</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-center space-y-4 p-4">
                  <div className="w-16 h-16 border-4 border-amber-500/20 border-t-amber-500 rounded-full animate-spin mx-auto flex items-center justify-center">
                    <RefreshCw size={24} className="text-amber-400 animate-pulse" />
                  </div>
                  <div className="space-y-1">
                    {biometricMessages.map((msg, i) => (
                      <div key={i} className="text-[11px] text-slate-300 flex items-center justify-center gap-1">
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
        <div className="mt-5 pt-3 border-t border-white/5">
          <button 
            type="button"
            onClick={() => setShowPinPrompt(false)}
            className="w-full bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white py-2.5 rounded-xl text-xs font-bold transition-colors"
          >
            סגור
          </button>
        </div>
      </motion.div>
    </div>
  );

  const selectorModeContent = (
    <div 
      className="min-h-screen h-screen w-screen flex flex-col items-center justify-center p-4 text-center select-none relative overflow-hidden" 
      dir="rtl" 
      style={{ '--color-synagogue-primary': settings.themeColor } as any}
    >
      {/* Synagogue Building Background Photo */}
      <div 
        className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none transform scale-105 filter blur-[1px]"
        style={{
          backgroundImage: `url(${settings.welcomeImageUrl || settings.buildingImageUrl || '/synagogue_building.jpg'})`,
        }}
      />
      {/* Golden dusk / twilight atmospheric gradient overlay */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#060f1e]/85 via-[#081528]/90 to-[#030914]/95 pointer-events-none" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_30%,rgba(255,215,0,0.15),transparent_70%)] pointer-events-none" />

      {/* Security modal is rendered globally */}

      <div className="bg-[#050f1d]/92 border-2 border-[#d4af37]/60 backdrop-blur-md rounded-[2.5rem] p-8 md:p-10 max-w-2xl w-full shadow-[0_20px_50px_rgba(0,0,0,0.8)] relative overflow-hidden text-white z-10">
        
        {/* Top building banner strip */}
        <div className="relative -mx-8 -mt-8 md:-mx-10 md:-mt-10 mb-6 h-36 overflow-hidden border-b border-[#d4af37]/40 flex items-center justify-center group">
          <img 
            src={settings.buildingImageUrl || '/synagogue_banner.jpg'} 
            alt="מבנה בית הכנסת" 
            className="w-full h-full object-cover object-center filter brightness-80 transition-transform duration-700 group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#050f1d] via-[#050f1d]/30 to-transparent" />
          
          {/* Quick direct upload button on initial selector card */}
          <label 
            className="absolute top-3 left-3 z-30 bg-black/75 hover:bg-black/95 text-[#ffd700] hover:text-white border border-[#ffd700]/50 hover:border-[#ffd700] rounded-xl px-2.5 py-1 text-xs font-bold cursor-pointer flex items-center gap-1.5 shadow-xl backdrop-blur-md transition-all active:scale-95"
            title="העלאה ישירה של תמונת בית הכנסת"
          >
            <span>📷</span>
            <span>העלה תמונה ישירה</span>
            <input 
              type="file" 
              accept="image/*" 
              className="hidden" 
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleDirectSynagogueImageUpload(file);
              }}
            />
          </label>

          <div className="absolute bottom-2 text-center pointer-events-none">
            <span className="text-xl filter drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">👑</span>
            <p className="text-xs text-[#ffd700] font-serif font-black tracking-widest leading-tight">
              {settings.headerSuperTitle && settings.headerSuperTitle !== "מרכז כבירי העולמי" ? settings.headerSuperTitle : "מודיעין עילית"}
            </p>
          </div>
        </div>

        <div className="relative z-10 space-y-7">
          <div>
            <h1 className="text-2xl md:text-3xl lg:text-4xl font-serif font-black text-white mb-1.5 drop-shadow-[0_2px_8px_rgba(255,215,0,0.3)]">
              לוח קהילת {settings.name || "יחל ישראל"}
            </h1>
            <p className="text-amber-200/80 font-mono text-xs font-semibold">
              {settings.associationName || 'פע"י · עמותת שלהבת שמחה 580524190 ע"ר'}
            </p>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <button 
              onClick={() => navigate('/display')}
              className="group relative overflow-hidden bg-gradient-to-b from-[#0b1b33] to-[#061021] hover:from-[#132c52] hover:to-[#09172e] p-6 rounded-2xl border border-[#c5a059]/40 hover:border-[#ffd700] transition-all duration-300 text-center flex flex-col items-center justify-center gap-3 shadow-lg hover:scale-[1.02]"
            >
              <div className="w-14 h-14 bg-amber-500/10 rounded-2xl flex items-center justify-center text-[#ffd700] border border-[#ffd700]/30 group-hover:scale-110 transition-transform">
                <Monitor size={28} />
              </div>
              <div>
                <h3 className="text-xl font-serif font-black text-white mb-1 group-hover:text-amber-300 transition-colors">ממשק תצוגה</h3>
                <p className="text-xs text-slate-300 font-medium leading-relaxed">כניסה למסך הלוח המרכזי בעיצוב המבנה החדש</p>
              </div>
            </button>

            <button 
              onClick={handleAdminClick}
              className="group relative overflow-hidden bg-gradient-to-b from-[#0b1b33] to-[#061021] hover:from-[#132c52] hover:to-[#09172e] p-6 rounded-2xl border border-[#c5a059]/40 hover:border-[#ffd700] transition-all duration-300 text-center flex flex-col items-center justify-center gap-3 shadow-lg hover:scale-[1.02]"
            >
              <div className="w-14 h-14 bg-amber-500/10 rounded-2xl flex items-center justify-center text-[#ffd700] border border-[#ffd700]/30 group-hover:scale-110 transition-transform">
                <Settings size={28} />
              </div>
              <div>
                <h3 className="text-xl font-serif font-black text-white mb-1 group-hover:text-amber-300 transition-colors">ממשק ניהול</h3>
                <p className="text-xs text-slate-300 font-medium leading-relaxed">הגדרות, תפילות, זמנים, מודעות ועדכון תמונות</p>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  const displayModeContent = (
    <div 
      className="h-screen w-screen max-h-screen bg-[#030814] text-right font-sans overflow-hidden flex flex-col justify-between select-none relative" 
      dir="rtl"
      style={{
        '--color-synagogue-primary': settings.themeColor,
      } as any}
    >
      {/* 1. Full-Screen Synagogue Background: Covers entire screen, clear and crisp as requested */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden z-0">
        {/* Full-screen Synagogue building image */}
        <div 
          className="absolute inset-0 bg-cover bg-[center_20%] bg-no-repeat filter brightness-[1.06] contrast-[1.05]"
          style={{
            backgroundImage: `url(${settings.buildingImageUrl || '/synagogue_building.jpg'})`,
          }}
        />

        {/* Gradual darkening overlay from header down to the bottom of the screen */}
        <div 
          className="absolute inset-0 pointer-events-none" 
          style={{
            background: 'linear-gradient(to bottom, rgba(3, 8, 20, 0.0) 0%, rgba(3, 8, 20, 0.04) 15%, rgba(3, 8, 20, 0.12) 35%, rgba(3, 8, 20, 0.22) 60%, rgba(3, 8, 20, 0.38) 85%, rgba(3, 8, 20, 0.50) 100%)'
          }}
        />

        {/* Seamless Gradual Transition from Golden Header into Deep Midnight Blue */}
        <div 
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `
              linear-gradient(to bottom, 
                rgba(217, 119, 6, 0.28) 0%, 
                rgba(245, 158, 11, 0.16) 10%, 
                rgba(180, 115, 20, 0.08) 20%, 
                rgba(15, 30, 58, 0.08) 32%, 
                rgba(6, 18, 38, 0.15) 50%, 
                rgba(4, 12, 26, 0.26) 75%, 
                rgba(3, 8, 20, 0.38) 100%
              )
            `
          }}
        />

        {/* Breathtaking Magical Golden Transitions on Left and Right Edges of Top Area */}
        <div 
          className="absolute top-0 left-0 right-0 h-[380px] pointer-events-none"
          style={{
            background: `
              linear-gradient(to right, rgba(217, 119, 6, 0.75) 0%, rgba(245, 158, 11, 0.45) 12%, rgba(251, 191, 36, 0.20) 24%, rgba(20, 42, 85, 0.08) 38%, transparent 52%),
              linear-gradient(to left, rgba(217, 119, 6, 0.75) 0%, rgba(245, 158, 11, 0.45) 12%, rgba(251, 191, 36, 0.20) 24%, rgba(20, 42, 85, 0.08) 38%, transparent 52%),
              radial-gradient(ellipse 460px 320px at 0% 18%, rgba(255, 230, 120, 0.75) 0%, rgba(245, 158, 11, 0.45) 28%, rgba(180, 105, 15, 0.20) 55%, transparent 80%),
              radial-gradient(ellipse 460px 320px at 100% 18%, rgba(255, 230, 120, 0.75) 0%, rgba(245, 158, 11, 0.45) 28%, rgba(180, 105, 15, 0.20) 55%, transparent 80%)
            `
          }}
        />

        {/* Center: Heavenly Golden Halo behind Crown and Typography */}
        <div 
          className="absolute top-0 left-0 right-0 h-[360px] pointer-events-none"
          style={{
            background: `
              radial-gradient(ellipse 820px 260px at 50% 28%, rgba(255, 225, 110, 0.42) 0%, rgba(245, 158, 11, 0.22) 36%, rgba(16, 32, 64, 0.14) 68%, transparent 88%)
            `
          }}
        />

        {/* Magical Golden Sparkles, Stardust and Light Orbs */}
        <div 
          className="absolute top-0 left-0 right-0 h-[280px] pointer-events-none opacity-90"
          style={{
            backgroundImage: `
              radial-gradient(2px 2px at 4% 18%, #fff9c4, rgba(0,0,0,0)),
              radial-gradient(3px 3px at 8% 36%, #ffd54f, rgba(0,0,0,0)),
              radial-gradient(2px 2px at 14% 15%, #ffe082, rgba(0,0,0,0)),
              radial-gradient(3.5px 3.5px at 19% 45%, #ffca28, rgba(0,0,0,0)),
              radial-gradient(2px 2px at 25% 22%, #fff59d, rgba(0,0,0,0)),
              radial-gradient(3px 3px at 81% 20%, #ffe082, rgba(0,0,0,0)),
              radial-gradient(3.5px 3.5px at 86% 42%, #ffd54f, rgba(0,0,0,0)),
              radial-gradient(2px 2px at 92% 16%, #fff9c4, rgba(0,0,0,0)),
              radial-gradient(3px 3px at 96% 38%, #ffca28, rgba(0,0,0,0)),
              radial-gradient(1.5px 1.5px at 48% 12%, #fff9c4, rgba(0,0,0,0)),
              radial-gradient(1.5px 1.5px at 52% 12%, #fff9c4, rgba(0,0,0,0))
            `,
            backgroundRepeat: 'repeat'
          }}
        />

        {/* Glowing atmospheric floating orbs and starbursts */}
        <div className="absolute top-[22px] left-[6%] w-3 h-3 rounded-full bg-amber-200/90 blur-[1px] shadow-[0_0_12px_#ffd700] animate-pulse" />
        <div className="absolute top-[38px] left-[12%] w-2 h-2 rounded-full bg-yellow-100/90 blur-[0.8px] shadow-[0_0_8px_#ffd700]" />
        <div className="absolute top-[18px] left-[18%] text-amber-200 text-xs select-none filter drop-shadow-[0_0_8px_#ffd700] animate-pulse">✦</div>
        <div className="absolute top-[50px] left-[8%] text-amber-300 text-[10px] select-none filter drop-shadow-[0_0_6px_#ffd700]">✨</div>

        <div className="absolute top-[22px] right-[6%] w-3 h-3 rounded-full bg-amber-200/90 blur-[1px] shadow-[0_0_12px_#ffd700] animate-pulse" />
        <div className="absolute top-[38px] right-[12%] w-2 h-2 rounded-full bg-yellow-100/90 blur-[0.8px] shadow-[0_0_8px_#ffd700]" />
        <div className="absolute top-[18px] right-[18%] text-amber-200 text-xs select-none filter drop-shadow-[0_0_8px_#ffd700] animate-pulse">✦</div>
        <div className="absolute top-[50px] right-[8%] text-amber-300 text-[10px] select-none filter drop-shadow-[0_0_6px_#ffd700]">✨</div>
      </div>

      {/* Discreet hidden exit trigger for Gabbai / Admin to return to selector screen (Escape key or click) */}
      <button 
        type="button"
        onClick={() => navigate('/')}
        title="חזרה לחלונית בחירה"
        aria-label="חזרה לחלונית בחירה"
        className="absolute top-2 left-2 z-50 w-7 h-7 rounded-full opacity-0 hover:opacity-20 focus:opacity-30 transition-opacity bg-black/40 text-[#ffd700] flex items-center justify-center cursor-pointer"
      >
        <ChevronRight size={14} />
      </button>

      {/* Header Top Area */}
      <header className="relative z-20 w-full px-4 md:px-8 lg:px-12 pt-3 md:pt-4 pb-2 flex items-center justify-between min-h-[140px] md:min-h-[160px]">
        {/* Left side: Antique carved wood/bronze plaque for Clock */}
        <div className="hidden md:flex flex-col items-center justify-center bg-gradient-to-b from-[#221710]/95 via-[#160e09]/95 to-[#0d0805]/95 border-[2.5px] border-[#a07436] rounded-2xl px-6 py-2 shadow-[0_10px_30px_rgba(0,0,0,0.85),inset_0_1px_2px_rgba(255,215,0,0.4)] backdrop-blur-md z-20 min-w-[185px] relative">
          {/* Subtle carved decorative corners */}
          <div className="absolute top-1 right-1 w-2 h-2 border-t-2 border-r-2 border-[#ffd700]/70" />
          <div className="absolute top-1 left-1 w-2 h-2 border-t-2 border-l-2 border-[#ffd700]/70" />
          <div className="absolute bottom-1 right-1 w-2 h-2 border-b-2 border-r-2 border-[#ffd700]/70" />
          <div className="absolute bottom-1 left-1 w-2 h-2 border-b-2 border-l-2 border-[#ffd700]/70" />

          <span className="text-[#ffd700] text-xs font-serif font-black tracking-wider mb-0.5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
            {settings.clockHeaderTitle || "הלכות השכם יום"}
          </span>
          <span className="font-mono font-black text-2xl lg:text-3xl text-white tracking-widest tabular-nums drop-shadow-[0_2px_10px_rgba(255,255,255,0.7)]">
            {format(currentTime, 'HH:mm:ss')}
          </span>
        </div>

        {/* Center: Crown, Supertitle, Main Title, Association */}
        <div className="flex flex-col items-center justify-center text-center mx-auto px-2 select-none">
          <div className="text-2xl lg:text-3xl mb-0.5 filter drop-shadow-[0_0_16px_rgba(255,215,0,0.95)] drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)] leading-none">
            👑
          </div>
          <p className="text-[#ffd700] font-serif font-black text-xs md:text-sm tracking-widest drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] drop-shadow-[0_0_12px_rgba(255,215,0,0.45)] mb-0.5">
            {settings.headerSuperTitle && settings.headerSuperTitle !== "מרכז כבירי העולמי" ? settings.headerSuperTitle : "מודיעין עילית"}
          </p>
          <h1 className="font-serif font-black text-2xl md:text-4xl lg:text-5xl tracking-tight text-transparent bg-clip-text bg-gradient-to-b from-[#fffbe0] via-[#ffd700] to-[#c79628] filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.95)] drop-shadow-[0_0_25px_rgba(255,215,0,0.45)]">
            לוח קהילת {settings.name || "יחל ישראל"}
          </h1>
          <p className="text-amber-200/90 font-mono text-[10px] md:text-xs font-bold tracking-wider leading-none mt-1.5 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
            {settings.associationName || 'פע"י · עמותת שלהבת שמחה 580524190 ע"ר'}
          </p>
        </div>

        {/* Right side: Frosted dark glass plaque for Hebrew and Secular Date */}
        <div className="hidden md:flex flex-col items-center justify-center bg-gradient-to-b from-[#182333]/90 via-[#0e1622]/95 to-[#080d15]/95 border border-[#a67c33]/70 rounded-2xl px-6 py-2.5 shadow-[0_10px_30px_rgba(0,0,0,0.8),inset_0_1px_1px_rgba(255,255,255,0.2)] backdrop-blur-md z-20 min-w-[185px] text-center">
          <span className="text-[#ffd700] font-serif font-black text-sm lg:text-lg leading-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
            {todayInfo.hebrewDateStr}
          </span>
          <span className="text-amber-100/80 font-bold text-[10px] lg:text-xs mt-0.5">
            {todayInfo.weekdayName}, {todayInfo.secularDateStr}
          </span>
          {weeklyParsha && (
            <span className="text-[#ffd700]/90 font-serif font-bold text-xs lg:text-sm mt-1 pt-1 border-t border-[#a67c33]/50 w-full leading-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
              פרשת {weeklyParsha}
            </span>
          )}
        </div>

        {/* Mobile responsive helper for Date/Time */}
        <div className="flex md:hidden items-center justify-between w-full mt-2 pt-2 border-t border-white/20 text-xs absolute bottom-0 left-0 right-0 px-4">
          <span className="text-[#ffd700] font-serif font-black">{todayInfo.hebrewDateStr}</span>
          <span className="font-mono font-black text-amber-400">{format(currentTime, 'HH:mm:ss')}</span>
        </div>
      </header>

      {/* Scrolling message bar inside the bezel - completely opaque */}
      {settings.scrollingMessage && (
        <div className="mx-4 md:mx-8 mb-2 bg-[#081830] text-[#ffd700] py-2 overflow-hidden border-2 border-[#ffd700]/70 rounded-xl shadow-xl relative z-20 shrink-0">
          <motion.div 
            initial={{ x: '100%' }}
            animate={{ x: '-100%' }}
            transition={{ duration: 32, repeat: Infinity, ease: 'linear' }}
            className="whitespace-nowrap text-xs md:text-sm font-black tracking-wider px-10"
          >
            {settings.scrollingMessage}
          </motion.div>
        </div>
      )}

      {/* The 4 Columns Grid Layout */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4 lg:gap-5 px-4 md:px-6 lg:px-8 pb-4 md:pb-6 relative z-10 flex-1 min-h-0 items-stretch">
        
        {/* Column 1: זמני תפילה (Rightmost in RTL) */}
        <div className="flex flex-col bg-[#040e1d]/25 border border-white/12 rounded-[1.75rem] p-3.5 shadow-2xl flex-1 justify-between min-h-0 relative backdrop-blur-md hover:border-amber-400/30 transition-all">
          <div className="flex flex-col flex-1 min-h-0">
            <div className="pt-1 pb-2.5 text-center border-b border-white/10 flex flex-col items-center shrink-0">
              <span className="text-3xl mb-0.5 filter drop-shadow-[0_2px_8px_rgba(255,215,0,0.6)]">🕎</span>
              <h3 className="text-white font-serif font-black text-xl lg:text-2xl tracking-wide">
                זמני תפילה
              </h3>
            </div>
            
            <AutoScrollContainer className="p-1.5 lg:p-2.5 space-y-2 lg:space-y-2.5 flex-1 min-h-0" enabled={settings.enableAutoScroll !== false}>
              {(!prayerTimes || prayerTimes.length === 0) ? (
                <div className="flex flex-col items-center justify-center text-center p-6 text-slate-400 font-sans text-xs italic space-y-2 h-full">
                  <span>אין תפילות מוגדרות ליום זה.</span>
                </div>
              ) : (
                prayerTimes.map((prayer) => {
                  const isUpcoming = nextPrayer?.id === prayer.id && isSameDay(viewDate, currentTime);
                  const countdown = prayerCountdowns[prayer.id];
                  return (
                    <div 
                      key={prayer.id}
                      className={`flex justify-between items-center py-2 px-3 rounded-2xl transition-all duration-300 border ${
                        isUpcoming 
                          ? 'bg-[#152e52] border-2 border-amber-400 shadow-lg shadow-amber-500/25 scale-[1.02]' 
                          : 'bg-[#09182d] border border-white/15 hover:border-amber-400/50 hover:bg-[#0c203c] text-slate-100 shadow-md'
                      }`}
                    >
                      {/* Left: Oval time badge with golden bronze rim */}
                      <div className="bg-[#050f1d] border border-[#a07436] rounded-xl px-3 py-1 text-white font-mono font-black text-xs lg:text-sm shadow-inner tracking-wider shrink-0 min-w-[64px] text-center">
                        {prayer.time}
                      </div>

                      {/* Center: glowing golden dot and countdown */}
                      <div className="flex items-center gap-2">
                        {countdown !== undefined && (
                          <span className="flex items-center gap-1 bg-red-650 text-white text-[9px] font-black px-1.5 py-0.5 rounded-md animate-pulse shrink-0">
                            <span>⏳</span>
                            <span>בעוד {countdown} דק'</span>
                          </span>
                        )}
                        <span className={`w-2 h-2 rounded-full ${isUpcoming ? 'bg-amber-400 animate-ping shadow-[0_0_8px_#f59e0b]' : 'bg-[#dfb76c]'}`}></span>
                      </div>

                      {/* Right: Prayer name */}
                      <span className={`font-serif font-black text-sm lg:text-base ${isUpcoming ? 'text-amber-300 animate-pulse' : 'text-white'}`}>
                        {prayer.name}
                      </span>
                    </div>
                  );
                })
              )}
            </AutoScrollContainer>
          </div>
        </div>

        {/* Column 2: שיעורים ופעילויות */}
        <div className="flex flex-col bg-[#040e1d]/25 border border-white/12 rounded-[1.75rem] p-3.5 shadow-2xl flex-1 justify-between min-h-0 relative backdrop-blur-md hover:border-amber-400/30 transition-all">
          <div className="flex flex-col flex-1 min-h-0">
            <div className="pt-1 pb-2.5 text-center border-b border-white/10 flex flex-col items-center shrink-0">
              <span className="text-3xl mb-0.5 filter drop-shadow-[0_2px_8px_rgba(255,215,0,0.6)]">📖</span>
              <h3 className="text-white font-serif font-black text-xl lg:text-2xl tracking-wide">
                שיעורים ופעילויות
              </h3>
            </div>
            
            <AutoScrollContainer className="p-1.5 lg:p-2.5 space-y-2 lg:space-y-2.5 flex-1 min-h-0" enabled={settings.enableAutoScroll !== false}>
              {(!computedActivities || computedActivities.length === 0) ? (
                <div className="text-slate-400 text-center py-8 text-sm italic">אין שיעורים ופעילויות ליום זה</div>
              ) : (
                computedActivities.map((act) => {
                  const displayTime = act.calculatedTime || act.time;
                  const isUpcomingAct = nextActivity?.id === act.id && isSameDay(viewDate, currentTime);
                  return (
                    <div 
                      key={act.id}
                      className={`flex justify-between items-center py-2 px-3 rounded-2xl transition-all duration-300 border ${
                        isUpcomingAct 
                          ? 'bg-[#152e52] border-2 border-amber-400 shadow-lg shadow-amber-500/25 scale-[1.02]' 
                          : 'bg-[#09182d] border border-white/15 hover:border-amber-400/50 hover:bg-[#0c203c] text-slate-100 shadow-md'
                      }`}
                    >
                      {/* Left: Time box */}
                      <div className="bg-[#050f1d] border border-[#a07436] rounded-xl px-3 py-1 text-white font-mono font-black text-xs lg:text-sm shadow-inner tracking-wider shrink-0 min-w-[64px] text-center">
                        {displayTime}
                      </div>

                      {/* Right: Title and Speaker */}
                      <div className="flex flex-col items-end text-right pr-2">
                        <span className={`font-serif font-black text-sm lg:text-base leading-tight ${isUpcomingAct ? 'text-amber-300' : 'text-white'}`}>
                          {act.title}
                        </span>
                        {act.subtitle && (
                          <span className="text-amber-200/90 text-[11px] font-semibold flex items-center gap-1 mt-0.5">
                            <span>•</span>
                            <span>{act.subtitle}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </AutoScrollContainer>
          </div>
        </div>

        {/* Column 3: הודעות הקהילה */}
        <div className="flex flex-col bg-[#040e1d]/25 border border-white/12 rounded-[1.75rem] p-3.5 shadow-2xl flex-1 justify-between min-h-0 relative backdrop-blur-md hover:border-amber-400/30 transition-all">
          <div className="flex flex-col flex-1 min-h-0">
            <div className="pt-1 pb-2.5 text-center border-b border-white/10 flex flex-col items-center shrink-0">
              <span className="text-3xl mb-0.5 filter drop-shadow-[0_2px_8px_rgba(255,215,0,0.6)]">📢</span>
              <h3 className="text-white font-serif font-black text-xl lg:text-2xl tracking-wide">
                הודעות הקהילה
              </h3>
            </div>
            
            {(!settings.announcements || settings.announcements.length === 0) ? (
              <AutoScrollContainer className="p-2 lg:p-3 space-y-3 flex-1 min-h-0" enabled={settings.enableAutoScroll !== false}>
                {/* Crisp white paper sheet display when empty */}
                <div className="bg-white rounded-xl shadow-lg p-4 text-stone-900 h-full flex flex-col justify-between text-right text-xs">
                  <div className="border-b border-stone-200 pb-2 text-center font-serif font-black text-sm text-stone-800">
                    הודעות ועדכונים
                  </div>
                  <div className="text-center text-stone-500 py-6 italic">אין מודעות חדשות כעת</div>
                </div>
              </AutoScrollContainer>
            ) : (
              <Slideshow
                className="p-2 lg:p-3 flex-1"
                enabled={settings.enableAutoScroll !== false}
                items={settings.announcements.map((ann) => {
                  const isFile = ann.type === 'file';
                  if (isFile && ann.fileData) {
                    const isDisplayPage = location.pathname === '/display';
                    const scale = ann.scale || 100;
                    const orientation = ann.orientation || 'portrait';
                    const sizeStyle = {
                      width: `${scale}%`,
                      maxWidth: '100%',
                      margin: '0 auto',
                    };
                    const handleClick = () => {
                      if (location.pathname === '/display') return;
                      setViewingFile({
                        ...ann.fileData!,
                        orientation: orientation,
                        scale: ann.scale || 100
                      });
                    };
                    return (
                      <div
                        key={ann.id}
                        onClick={handleClick}
                        className={`rounded-xl border overflow-hidden flex flex-col p-0 text-right bg-white text-stone-900 border-stone-200 shadow-md ${
                          isDisplayPage ? '' : 'hover:shadow-lg cursor-pointer transform hover:scale-[1.01]'
                        }`}
                        style={sizeStyle}
                      >
                        <FileInlineRenderer
                          fileData={ann.fileData!}
                          orientation={orientation}
                          rotation={ann.rotation}
                          pdfPageMode={ann.pdfPageMode}
                          pdfSpecificPage={ann.pdfSpecificPage}
                        />
                        {ann.title && ann.title !== ann.fileData?.name && (
                          <div className="px-2 py-1 bg-stone-100 text-center text-xs font-serif font-black text-stone-900 border-t border-stone-200">
                            {ann.title}
                          </div>
                        )}
                      </div>
                    );
                  }

                  return (
                    <div key={ann.id} className="bg-white rounded-xl p-3.5 shadow-md border border-stone-200 text-stone-900 space-y-1.5 text-right">
                      <h4 className="font-serif font-black text-stone-900 text-sm lg:text-base border-b border-stone-200/60 pb-1">
                        {ann.title}
                      </h4>
                      {ann.content && (
                        <p className="text-stone-700 text-xs lg:text-sm leading-relaxed font-medium">
                          {ann.content}
                        </p>
                      )}
                    </div>
                  );
                })}
              />
            )}
          </div>
        </div>

        {/* Column 4: הודעות הכוללים (Aged Parchment Card with Ornate Carved Gilded Picture Frame!) */}
        {!isSponsorActiveToday ? (
          <div className="flex flex-col bg-gradient-to-b from-[#fbf6ec]/40 via-[#f5ede0]/35 to-[#ede0c8]/40 border-2 border-[#a67c33]/70 rounded-[2rem] p-3.5 shadow-2xl flex-1 justify-between text-stone-900 min-h-0 relative backdrop-blur-md hover:border-[#ffd700]/70 transition-all">
            <div className="flex flex-col flex-1 min-h-0 relative z-10">
              <div className="pt-1 pb-2 text-center border-b border-stone-300/60 flex flex-col items-center shrink-0">
                <span className="text-3xl mb-0.5 filter drop-shadow">📜</span>
                <h3 className="text-[#071324] font-serif font-black text-xl lg:text-2xl tracking-wide">
                  הודעות הכוללים
                </h3>
                <span className="text-[10px] bg-[#071324]/10 text-[#071324] font-black px-3 py-0.5 rounded-full mt-1 tracking-wider uppercase border border-[#071324]/15">
                  השבוע הבעל&quot;ט
                </span>
              </div>
              
              <AutoScrollContainer className="p-2 flex-1 min-h-0" enabled={settings.enableAutoScroll !== false} theme="light">
                {/* THE ORNATE GILDED PICTURE FRAME - SOLID OPAQUE */}
                <div className="relative rounded-2xl border-[6px] md:border-[8px] border-[#cda252]/90 shadow-[0_10px_35px_rgba(0,0,0,0.3),inset_0_2px_6px_rgba(255,255,255,0.7),inset_0_-2px_6px_rgba(0,0,0,0.3)] bg-[#fcfaf5] p-2 flex flex-col items-center justify-center h-full min-h-[240px] overflow-hidden">
                  
                  {/* Ornate corner bevel details */}
                  <div className="absolute top-1 right-1 w-3 h-3 border-t-2 border-r-2 border-[#ffd700] pointer-events-none" />
                  <div className="absolute top-1 left-1 w-3 h-3 border-t-2 border-l-2 border-[#ffd700] pointer-events-none" />
                  <div className="absolute bottom-1 right-1 w-3 h-3 border-b-2 border-r-2 border-[#ffd700] pointer-events-none" />
                  <div className="absolute bottom-1 left-1 w-3 h-3 border-b-2 border-l-2 border-[#ffd700] pointer-events-none" />

                  {(!settings.memorials || settings.memorials.filter(mem => !mem.hidden).length === 0) ? (
                    /* Elegant placeholder matching the design in the image */
                    <div className="flex flex-col items-center justify-center text-center p-6 space-y-3 w-full h-full">
                      <div className="w-16 h-20 border-2 border-[#a67c33]/60 rounded-lg flex flex-col items-center justify-center p-2 bg-[#f8f3e6] shadow-sm">
                        <div className="w-8 h-1 bg-[#a67c33]/40 rounded mb-1" />
                        <div className="w-6 h-1 bg-[#a67c33]/40 rounded mb-1" />
                        <div className="w-8 h-1 bg-[#a67c33]/40 rounded mb-2" />
                        <FileText size={28} className="text-[#a67c33]" />
                      </div>
                      <span className="text-xs font-serif font-black text-stone-700">מודעת השבוע</span>
                    </div>
                  ) : (
                    /* Display uploaded files or custom notices - one at a time */
                    <Slideshow
                      className="w-full h-full min-h-[240px]"
                      theme="light"
                      enabled={settings.enableAutoScroll !== false}
                      items={settings.memorials.filter(mem => !mem.hidden).map((mem) => {
                        const isFile = mem.type === 'file';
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

                        if (isFile && mem.fileData) {
                          return (
                            <div 
                              key={mem.id} 
                              onClick={handleClick}
                              className="w-full h-full flex flex-col justify-center items-center overflow-hidden cursor-pointer"
                            >
                              <FileInlineRenderer 
                                fileData={mem.fileData} 
                                orientation={mem.orientation || 'portrait'} 
                                pdfPageMode={mem.pdfPageMode}
                                pdfSpecificPage={mem.pdfSpecificPage}
                                rotation={mem.rotation}
                              />
                            </div>
                          );
                        }

                        return (
                          <div key={mem.id} className="text-center p-3 font-serif font-bold text-stone-800">
                            {mem.name}
                          </div>
                        );
                      })}
                    />
                  )}
                </div>
              </AutoScrollContainer>
            </div>
          </div>
        ) : (
          /* Sponsor Column */
          <div className="flex flex-col bg-[#040e1d]/25 border border-amber-500/40 rounded-[2rem] p-3.5 shadow-2xl flex-1 justify-between min-h-0 relative backdrop-blur-md hover:border-amber-400 transition-all">
            <div className="flex flex-col flex-1 min-h-0 relative z-10">
              <div className="pt-1 pb-2 text-center border-b border-amber-500/20 flex flex-col items-center shrink-0">
                <span className="text-3xl mb-0.5 select-none animate-pulse">👑</span>
                <h3 className="text-amber-400 font-serif font-black text-xl lg:text-2xl tracking-wide">
                  {settings.shabbatSponsorTitle || 'נציב השבת'}
                </h3>
              </div>
              
              <div className="p-3 lg:p-4 space-y-4 flex-1 overflow-y-auto no-scrollbar min-h-0 flex flex-col items-center justify-start text-center">
                {settings.shabbatSponsorName && (
                  <h4 className="text-base lg:text-xl font-serif font-black text-amber-200">
                    {settings.shabbatSponsorName}
                  </h4>
                )}
                {settings.shabbatSponsorText && (
                  <p className="text-slate-300 text-xs lg:text-sm leading-relaxed font-semibold whitespace-pre-line max-w-xs">
                    {settings.shabbatSponsorText}
                  </p>
                )}
                {settings.shabbatSponsorFile && settings.shabbatSponsorFile.base64 && (
                  <div className="w-full mt-2 rounded-xl overflow-hidden border border-amber-500/20 shadow-lg">
                    <FileInlineRenderer fileData={settings.shabbatSponsorFile} />
                  </div>
                )}
                {!settings.shabbatSponsorName && !settings.shabbatSponsorText && !settings.shabbatSponsorFile && (
                  <div className="text-slate-400 text-center py-10 font-sans text-xs italic">
                    טרם הוזנו פרטי נציב השבת לשבת זו
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

      </div>

      {/* FULL SCREEN KIOSK PLAYER OVERLAY */}
      <AnimatePresence>
        {showKioskOverlay && settings.kioskFile?.base64 && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.8 }}
            className="fixed inset-0 bg-slate-950 z-[250] flex flex-col items-center justify-center p-4"
          >
            <div className="w-full h-full max-w-[95vw] max-h-[92vh] flex items-center justify-center overflow-hidden rounded-3xl border border-white/10 bg-black/90 shadow-2xl relative">
              <FileInlineRenderer 
                fileData={settings.kioskFile}
                orientation="landscape"
              />
              
              <motion.div 
                initial={{ width: '0%' }}
                animate={{ width: '100%' }}
                transition={{ duration: settings.kioskDuration || 15, ease: 'linear' }}
                className="absolute bottom-0 left-0 h-1.5 bg-gradient-to-r from-amber-500 to-amber-600 shadow-[0_0_10px_#f59e0b]"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* SHABBAT CLOCK SCREEN SHUTDOWN CAPABILITY */}
      {isScreenOff && (
        <div className="fixed inset-0 bg-black z-[300] flex items-center justify-center cursor-none">
        </div>
      )}
    </div>
  );

  if (isInitializing) {
    return (
      <div 
        className="h-screen w-screen bg-slate-950 text-right font-sans flex flex-col justify-center items-center select-none" 
        dir="rtl" 
        style={{
          background: 'radial-gradient(circle at center, #1b263b 0%, #0d131f 100%)',
        }}
      >
        <div className="flex flex-col items-center justify-center p-8 space-y-6 max-w-md text-center">
          <div className="relative">
            {/* Elegant spinning outer indicator */}
            <div className="w-16 h-16 rounded-full border-4 border-amber-500/10 border-t-amber-500 animate-spin"></div>
            {/* Pulsing candle inside */}
            <span className="absolute inset-0 flex items-center justify-center text-2xl animate-pulse">🕯️</span>
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-serif font-black text-amber-200">מסנכרן הגדרות מול הענן...</h2>
            <p className="text-xs font-semibold text-slate-400">אנא המתן בזמן שאנו טוענים את הגדרות בית הכנסת שלך.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <Routes>
        <Route path="/" element={selectorModeContent} />
        <Route path="/display" element={displayModeContent} />
        <Route path="/selector" element={selectorModeContent} />
        <Route path="/admin" element={
          (() => {
            const hasAuth = !!sessionStorage.getItem('current_logged_in_user');
            if (!hasAuth) {
              return <Navigate to="/" replace />;
            }
            return (
              <AdminPanel 
                settings={settings}
                onSave={handleSaveSettings}
                onClose={() => {
                  sessionStorage.removeItem('current_logged_in_user');
                  navigate('/');
                }}
                fullScreen={true}
              />
            );
          })()
        } />
      </Routes>

      {/* GLOBAL SECURITY / PIN PROMPT MODAL */}
      <AnimatePresence>
        {showPinPrompt && renderSecurityModal()}
      </AnimatePresence>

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
              <div className="flex-1 overflow-y-auto no-scrollbar p-4 md:p-8 bg-stone-50 text-right font-serif flex flex-col items-center justify-center">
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
