import React, { useState, useMemo, useEffect } from 'react';
import { SynagogueSettings, PrayerTime, AppUser } from '../types';
import { 
  Save, Plus, Trash2, X, Palette, 
  Settings, Clock, Sparkles, Calendar, Bell,
  Fingerprint, Eye, RefreshCw, Lock, ShieldCheck, ShieldAlert, CheckCircle2, Users, LogOut
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { format, isSameDay, addDays, subDays } from 'date-fns';
import { he } from 'date-fns/locale';
import { calculatePrayerTimes, getHebrewDate } from '../lib/zmanim';
import { compressImageBase64 } from '../utils/imageCompressor';

function PatternBuilder({ value, onChange }: { value: string; onChange: (pattern: string) => void }) {
  const [activeDots, setActiveDots] = useState<number[]>(() => {
    return value ? value.split(',').map(Number) : [];
  });
  const [isDrawing, setIsDrawing] = useState(false);

  const handleDotMouseDown = (index: number) => {
    setIsDrawing(true);
    if (!activeDots.includes(index)) {
      const next = [index];
      setActiveDots(next);
      onChange(next.join(','));
    }
  };

  const handleDotMouseEnter = (index: number) => {
    if (isDrawing && !activeDots.includes(index)) {
      const next = [...activeDots, index];
      setActiveDots(next);
      onChange(next.join(','));
    }
  };

  const handleMouseUp = () => {
    setIsDrawing(false);
  };

  useEffect(() => {
    window.addEventListener('mouseup', handleMouseUp);
    return () => window.removeEventListener('mouseup', handleMouseUp);
  }, [isDrawing]);

  const reset = () => {
    setActiveDots([]);
    onChange('');
  };

  return (
    <div className="flex flex-col items-center gap-2 p-3 bg-slate-900/60 rounded-xl border border-white/10" dir="rtl">
      <div className="text-[10px] text-slate-400 font-bold mb-1">
        הגדר תבנית דפוס (גרור או לחץ על הנקודות):
      </div>
      <div 
        className="grid grid-cols-3 gap-5 p-4 bg-slate-950 rounded-lg w-36 h-36"
        style={{ userSelect: 'none', touchAction: 'none' }}
      >
        {Array.from({ length: 9 }).map((_, i) => {
          const isActive = activeDots.includes(i);
          const activeIndex = activeDots.indexOf(i);
          return (
            <div
              key={i}
              onMouseDown={() => handleDotMouseDown(i)}
              onMouseEnter={() => handleDotMouseEnter(i)}
              onTouchStart={(e) => {
                e.preventDefault();
                handleDotMouseDown(i);
              }}
              className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition-all duration-300 relative ${
                isActive 
                  ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20 scale-110' 
                  : 'bg-white/10 hover:bg-white/25 text-white/50'
              }`}
            >
              <div className={`w-2 h-2 rounded-full ${isActive ? 'bg-slate-950' : 'bg-white/30'}`} />
              {activeIndex !== -1 && (
                <span className="absolute -top-1 -right-1 bg-amber-600 text-white rounded-full text-[8px] w-4 h-4 flex items-center justify-center font-black">
                  {activeIndex + 1}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between w-full mt-2 text-[10px]">
        <span className="font-mono text-amber-400">רצף נקודות: {value || 'טרם הוגדר'}</span>
        <button 
          type="button" 
          onClick={reset}
          className="bg-red-500/20 hover:bg-red-500/40 text-red-300 px-2 py-0.5 rounded transition-all"
        >
          אפס דפוס
        </button>
      </div>
    </div>
  );
}

export function getUserSuffix(role: 'admin' | 'local', allowedColumns: { customPrayers: boolean; activities: boolean; announcements: boolean; memorials: boolean }): string {
  if (role === 'admin') {
    return '@ADMIN.yachel.com';
  }
  const parts: string[] = [];
  if (allowedColumns?.memorials) parts.push('KOLEL');
  if (allowedColumns?.activities) parts.push('ACTIVITIES');
  if (allowedColumns?.announcements) parts.push('ANNOUNCEMENTS');
  if (allowedColumns?.customPrayers) parts.push('DAVENINGTIMES');
  
  if (parts.length === 0) {
    return '@yachel.com';
  }
  return `@${parts.join('.')}.yachel.com`;
}

export function getUserPrefix(username: string): string {
  if (!username) return '';
  const atIndex = username.indexOf('@');
  if (atIndex !== -1) {
    return username.substring(0, atIndex);
  }
  return username;
}

interface AdminPanelProps {
  settings: SynagogueSettings;
  onSave: (settings: SynagogueSettings, forceImmediate?: boolean) => void;
  onClose: () => void;
  fullScreen?: boolean;
}

export default function AdminPanel({ settings, onSave, onClose, fullScreen }: AdminPanelProps) {
  const [formData, setFormData] = useState<SynagogueSettings>(settings);
  const [fileUploadStatus, setFileUploadStatus] = useState<Record<string, {
    stage: 'idle' | 'reading' | 'uploading' | 'verifying' | 'success';
    progress: number;
    fileName?: string;
    fileSize?: number;
    errorText?: string;
  }>>({});
  const [showStylesModal, setShowStylesModal] = useState(false);
  const [viewDate, setViewDate] = useState(new Date());
  const [currentTime, setCurrentTime] = useState(new Date());
  const [showSavedToast, setShowSavedToast] = useState(false);

  // Kiosk Overlay upload status
  const [kioskUploadStatus, setKioskUploadStatus] = useState<{
    stage: 'idle' | 'reading' | 'success';
    fileName?: string;
    errorText?: string;
  }>({ stage: 'idle' });

  // Shabbat Sponsor upload status
  const [shabbatSponsorUploadStatus, setShabbatSponsorUploadStatus] = useState<{
    stage: 'idle' | 'reading' | 'success';
    fileName?: string;
    errorText?: string;
  }>({ stage: 'idle' });

  // Synagogue Banner direct upload status
  const [bannerUploadStatus, setBannerUploadStatus] = useState<{
    stage: 'idle' | 'reading' | 'success';
    fileName?: string;
    fileSize?: number;
    errorText?: string;
  }>({ stage: 'idle' });

  // Shabbat Clock Event Inputs
  const [newClockDay, setNewClockDay] = useState<number>(6); // Default Saturday
  const [newClockStart, setNewClockStart] = useState<string>('00:00');
  const [newClockEnd, setNewClockEnd] = useState<string>('08:00');

  // Load current user's initial session context
  const [sessionUser, setSessionUser] = useState<any>(() => {
    try {
      const saved = sessionStorage.getItem('current_logged_in_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Dynamically resolve up-to-date user permissions from settings in real-time!
  const currentUser = useMemo(() => {
    if (!sessionUser) return null;
    if (sessionUser.id === 'super-admin') return sessionUser;
    
    // Find the current live user data in settings.users
    const found = (settings.users || []).find((u: any) => u.id === sessionUser.id || u.username === sessionUser.username);
    return found || sessionUser;
  }, [sessionUser, settings.users]);

  // A setter function to update the session user when changing password
  const setCurrentUser = (updatedUser: any) => {
    setSessionUser(updatedUser);
  };

  // Sync settings (props) changes from other clients/devices via Firestore to formData in real-time
  useEffect(() => {
    const hasUnsavedChanges = JSON.stringify(formData) !== JSON.stringify(settings);

    const activeEl = document.activeElement;
    const isEditing = activeEl && (
      activeEl.tagName === 'INPUT' || 
      activeEl.tagName === 'TEXTAREA' || 
      activeEl.tagName === 'SELECT' ||
      activeEl.getAttribute('contenteditable') === 'true'
    );
    if (!isEditing && !hasUnsavedChanges) {
      setFormData(settings);
    }
  }, [settings, formData]);

  const [isDeviceBiometricSupported, setIsDeviceBiometricSupported] = useState(true);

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

  // Self change password states for local users
  const [localNewPassword, setLocalNewPassword] = useState('');
  const [localConfirmPassword, setLocalConfirmPassword] = useState('');
  const [localPassError, setLocalPassError] = useState('');
  const [localPassSuccess, setLocalPassSuccess] = useState('');

  // Admin states for adding a new user
  const [modalTab, setModalTab] = useState<'system' | 'users'>('system');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<'admin' | 'local'>('local');
  const [newUserAllowed, setNewUserAllowed] = useState({
    customPrayers: true,
    activities: true,
    announcements: true,
    memorials: true
  });
  const [userManageError, setUserManageError] = useState('');

  // Compute allowed columns based on logged in user's permissions
  const allowedColumns = useMemo(() => {
    if (!currentUser) return { customPrayers: true, activities: true, announcements: true, memorials: true };
    if (currentUser.role === 'admin') return { customPrayers: true, activities: true, announcements: true, memorials: true };
    return {
      customPrayers: !!currentUser.allowedColumns?.customPrayers,
      activities: !!currentUser.allowedColumns?.activities,
      announcements: !!currentUser.allowedColumns?.announcements,
      memorials: !!currentUser.allowedColumns?.memorials,
    };
  }, [currentUser]);

  const allowedColumnsCount = useMemo(() => {
    return Object.values(allowedColumns).filter(Boolean).length;
  }, [allowedColumns]);

  const handleAddUser = (e: React.FormEvent) => {
    e.preventDefault();
    const prefix = getUserPrefix(newUsername.trim());
    if (!prefix) {
      setUserManageError('שם המשתמש אינו יכול להיות ריק');
      return;
    }
    if (!newPassword) {
      setUserManageError('הסיסמה אינה יכולה להיות ריקה');
      return;
    }

    const currentUsers = formData.users || [];
    const finalUsername = prefix + getUserSuffix(newUserRole, newUserAllowed);
    
    // Check if user already exists
    if (currentUsers.some(u => u.username.toLowerCase() === finalUsername.toLowerCase())) {
      setUserManageError('שגיאה: שם המשתמש המשולב כבר קיים במערכת');
      return;
    }

    // Check admin limitation (max 2 admin users)
    if (newUserRole === 'admin') {
      const adminCount = currentUsers.filter(u => u.role === 'admin').length;
      if (adminCount >= 2) {
        setUserManageError('שגיאה: הגבלת האבטחה מונעת הוספת יותר מ-2 יוזרי אדמיניסטרטור!');
        return;
      }
    }

    const newUser: AppUser = {
      id: Math.random().toString(36).substring(2, 9),
      username: finalUsername,
      password: newPassword,
      role: newUserRole,
      allowedColumns: { ...newUserAllowed }
    };

    const updatedUsers = [...currentUsers, newUser];
    const updatedFormData = { ...formData, users: updatedUsers };
    
    setFormData(updatedFormData);
    onSave(updatedFormData);

    // Reset fields
    setNewUsername('');
    setNewPassword('');
    setNewUserRole('local');
    setNewUserAllowed({
      customPrayers: true,
      activities: true,
      announcements: true,
      memorials: true
    });
    setUserManageError('');
  };

  const handleDeleteUser = (userId: string) => {
    const currentUsers = formData.users || [];
    const updatedUsers = currentUsers.filter(u => u.id !== userId);
    
    const updatedFormData = { ...formData, users: updatedUsers };
    setFormData(updatedFormData);
    onSave(updatedFormData);
  };

  const handleLocalPasswordChange = (e: React.FormEvent) => {
    e.preventDefault();
    if (!localNewPassword) {
      setLocalPassError('הסיסמה אינה יכולה להיות ריקה');
      return;
    }
    if (localNewPassword !== localConfirmPassword) {
      setLocalPassError('הסיסמאות אינן תואמות');
      return;
    }

    // Update the password in settings
    const updatedUsers = (formData.users || []).map(u => {
      if (u.username === currentUser.username) {
        return { ...u, password: localNewPassword };
      }
      return u;
    });

    const updatedFormData = { ...formData, users: updatedUsers };
    setFormData(updatedFormData);
    onSave(updatedFormData);

    // Update session storage
    const updatedUser = { ...currentUser, password: localNewPassword };
    sessionStorage.setItem('current_logged_in_user', JSON.stringify(updatedUser));
    setCurrentUser(updatedUser);

    setLocalPassError('');
    setLocalPassSuccess('הסיסמה עודכנה בהצלחה במערכת!');
    setLocalNewPassword('');
    setLocalConfirmPassword('');
    setTimeout(() => setLocalPassSuccess(''), 4000);
  };

  // Simulated Biometric Authentication Overlay States
  const [showBiometricOverlay, setShowBiometricOverlay] = useState(false);
  const [biometricOverlayType, setBiometricOverlayType] = useState<'fingerprint' | 'retina'>('fingerprint');
  const [biometricOverlayScanning, setBiometricOverlayScanning] = useState(false);
  const [biometricOverlayProgress, setBiometricOverlayProgress] = useState(0);
  const [biometricOverlayMessages, setBiometricOverlayMessages] = useState<string[]>([]);
  const [biometricOverlaySuccess, setBiometricOverlaySuccess] = useState(false);
  const [biometricOverlayError, setBiometricOverlayError] = useState(false);
  const [biometricOverlayErrorText, setBiometricOverlayErrorText] = useState('');
  const [biometricOverlayPurpose, setBiometricOverlayPurpose] = useState<'test' | 'save'>('test');

  const triggerBiometricScan = (type: 'fingerprint' | 'retina', purpose: 'test' | 'save') => {
    setBiometricOverlayType(type);
    setBiometricOverlayPurpose(purpose);
    setShowBiometricOverlay(true);
    setBiometricOverlayScanning(true);
    setBiometricOverlayProgress(0);
    setBiometricOverlaySuccess(false);
    setBiometricOverlayError(false);
    setBiometricOverlayErrorText('');

    const startMsg = type === 'fingerprint'
      ? 'מתחיל הדמיית סריקת טביעת אצבע אופטית...'
      : 'מפעיל סריקת רשתית עין אינפרא-אדום...';

    setBiometricOverlayMessages([startMsg]);

    let val = 0;
    const interval = setInterval(() => {
      val += 10;
      setBiometricOverlayProgress(val);

      if (val === 20) {
        setBiometricOverlayMessages(prev => [...prev, 'יוזם בדיקת חומרת קצה (Endpoint Biometric Probe)...']);
      }

      if (val === 40) {
        if (formData.adminBiometricRequireHardware && formData.adminBiometricDeviceSupportedSimulated === false) {
          clearInterval(interval);
          setBiometricOverlayScanning(false);
          setBiometricOverlayError(true);
          setBiometricOverlayErrorText('לא נמצאה חומרה תואמת של סורק ביומטרי או רשתית במכשיר זה! הגישה נחסמה בהתאם למדיניות אבטחת מידע חומדת.');
          setBiometricOverlayMessages(prev => [
            ...prev,
            '🚨 שגיאה קריטית: הגישה נדחתה!',
            'חומרה פיזית (WebAuthn Platform Authenticator) אינה זמינה.',
            'המערכת נעלה באופן הרמטי את גישת הניהול במטרה למנוע סכנת פריצה.'
          ]);
          return;
        }
      }

      if (val === 60) {
        setBiometricOverlayMessages(prev => [
          ...prev, 
          type === 'fingerprint' 
            ? 'סורק חריצי מגע קפילריים ותלת-ממד של פני העור...' 
            : 'קובע מיקוד תאורה חכמה על פני הקשתית...'
        ]);
      }
      if (val === 80) {
        setBiometricOverlayMessages(prev => [
          ...prev, 
          type === 'fingerprint'
            ? 'מבצע אנליזה נגד העתקת סיליקון (Anti-Spoofing)...'
            : 'ממפה 256 נקודות יציבות סביב האישון...'
        ]);
      }
      if (val === 90) {
        setBiometricOverlayMessages(prev => [
          ...prev, 
          'אות ביומטרי מאומת קריפטוגרפית במעבד השבב!'
        ]);
      }

      if (val >= 100) {
        clearInterval(interval);
        setBiometricOverlaySuccess(true);
        setBiometricOverlayScanning(false);
        setBiometricOverlayMessages(prev => [
          ...prev,
          type === 'fingerprint'
            ? 'אימות טביעת אצבע הסתיים בהצלחה. הרשאת מנהל אושרה!'
            : 'אימות רשתית העין אושר. החתימה הקריפטוגרפית תקפה!'
        ]);
        
        // After success, delay slightly before taking action or closing
        setTimeout(() => {
          setShowBiometricOverlay(false);
          if (purpose === 'save') {
            onSave(formData, true);
            setShowSavedToast(true);
            setTimeout(() => setShowSavedToast(false), 4500);
          }
        }, 1200);
      }
    }, 150);
  };

  // Keep live clock running
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Guard against direct unauthenticated URL bypass
  useEffect(() => {
    if (!currentUser) {
      sessionStorage.setItem('auto_show_admin_login', 'true');
      onClose(); // navigate to home screen
    }
  }, [currentUser, onClose]);

  // Compute calculated times dynamically as the user modifies offsets or custom prayers in real-time
  const calculatedPrayers = useMemo(() => {
    try {
      return calculatePrayerTimes(viewDate, formData);
    } catch (e) {
      console.error('Failed to calculate live prayer times:', e);
      return [];
    }
  }, [viewDate, formData]);

  const changeDate = (days: number) => {
    setViewDate(prev => addDays(prev, days));
  };

  // Standard form parameter change
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    if (currentUser?.role === 'local' && ['name', 'welcomeText', 'scrollingMessage'].includes(name)) {
      return; // Lock down title/marquee from local changes
    }
    setFormData(prev => ({
      ...prev,
      [name]: type === 'number' ? parseInt(value) || 0 : value
    }));
  };

  // Custom Prayers logic
  const addCustomPrayer = () => {
    const newPrayer: PrayerTime = {
      id: Math.random().toString(36).substring(7),
      name: 'תפילה חדשה',
      time: '18:00',
      isDynamic: false,
      type: 'custom',
      dynamicBase: 'sunset',
      offsetMinutes: 0
    };
    setFormData(prev => {
      const updated = {
        ...prev,
        customPrayers: [...(prev.customPrayers || []), newPrayer]
      };
      onSave(updated);
      return updated;
    });
  };

  const updateCustomPrayer = (index: number, fieldOrFields: keyof PrayerTime | Partial<PrayerTime>, value?: any) => {
    const updatedPrayers = [...(formData.customPrayers || [])];
    if (updatedPrayers[index]) {
      if (typeof fieldOrFields === 'object' && fieldOrFields !== null) {
        updatedPrayers[index] = { ...updatedPrayers[index], ...fieldOrFields };
      } else {
        updatedPrayers[index] = { ...updatedPrayers[index], [fieldOrFields as keyof PrayerTime]: value };
      }
      setFormData(prev => {
        const updated = {
          ...prev,
          customPrayers: updatedPrayers
        };
        onSave(updated);
        return updated;
      });
    }
  };

  const removeCustomPrayer = (index: number) => {
    setFormData(prev => {
      const updated = {
        ...prev,
        customPrayers: (prev.customPrayers || []).filter((_, i) => i !== index)
      };
      onSave(updated);
      return updated;
    });
  };

  // Activities helpers
  const addActivity = () => {
    const newActivity = { 
      id: Math.random().toString(36).substring(7), 
      title: 'שיעור חדש', 
      subtitle: 'מיקום ושם המגיד', 
      time: '19:30' 
    };
    setFormData(prev => {
      const updated = { 
        ...prev, 
        activities: [...(prev.activities || []), newActivity] 
      };
      onSave(updated);
      return updated;
    });
  };

  const updateActivity = (index: number, field: string, value: any) => {
    const arr = [...(formData.activities || [])];
    if (arr[index]) {
      arr[index] = { ...arr[index], [field]: value } as any;
      setFormData(prev => {
        const updated = { ...prev, activities: arr };
        onSave(updated);
        return updated;
      });
    }
  };

  const removeActivity = (index: number) => {
    setFormData(prev => {
      const updated = { 
        ...prev, 
        activities: (prev.activities || []).filter((_, i) => i !== index) 
      };
      onSave(updated);
      return updated;
    });
  };

  // Announcements helpers
  const addAnnouncement = () => {
    const newAnn = { 
      id: Math.random().toString(36).substring(7), 
      title: 'הודעה חדשה', 
      content: 'הזן את פרטי ההודעה כאן...' 
    };
    setFormData(prev => {
      const updated = { 
        ...prev, 
        announcements: [...(prev.announcements || []), newAnn] 
      };
      onSave(updated);
      return updated;
    });
  };

  const updateAnnouncement = (index: number, field: string, value: string) => {
    const arr = [...(formData.announcements || [])];
    if (arr[index]) {
      arr[index] = { ...arr[index], [field]: value };
      setFormData(prev => {
        const updated = { ...prev, announcements: arr };
        onSave(updated);
        return updated;
      });
    }
  };

  const removeAnnouncement = (index: number) => {
    setFormData(prev => {
      const updated = { 
        ...prev, 
        announcements: (prev.announcements || []).filter((_, i) => i !== index) 
      };
      onSave(updated);
      return updated;
    });
  };

  const updateAnnouncementMultiple = (index: number, fields: Record<string, any>) => {
    setFormData(prev => {
      const arr = [...(prev.announcements || [])];
      if (arr[index]) {
        arr[index] = { ...arr[index], ...fields };
      }
      const updated = { ...prev, announcements: arr };
      onSave(updated);
      return updated;
    });
  };

  const removeAnnouncementFile = (index: number) => {
    setFormData(prev => {
      const arr = [...(prev.announcements || [])];
      if (arr[index]) {
        const { fileData, orientation, scale, ...rest } = arr[index];
        arr[index] = { ...rest, type: 'text', title: 'הודעה חדשה', content: '' } as any;
      }
      const updated = { ...prev, announcements: arr };
      onSave(updated);
      return updated;
    });
  };

  const handleAnnouncementFileUpload = (index: number, annId: string, file: File) => {
    setFileUploadStatus(prev => ({
      ...prev,
      [annId]: { stage: 'reading', progress: 5, fileName: file.name, fileSize: file.size }
    }));

    const reader = new FileReader();
    reader.onerror = () => {
      setFileUploadStatus(prev => ({
        ...prev,
        [annId]: { stage: 'idle', progress: 0, errorText: 'שגיאה בקריאת הקובץ' }
      }));
    };

    reader.onload = async () => {
      const fileDataResult = reader.result as string;
      setFileUploadStatus(prev => ({
        ...prev,
        [annId]: { stage: 'uploading', progress: 15, fileName: file.name, fileSize: file.size }
      }));

      // Compress client-side if it's an image to bypass Firestore 1MB and localStorage 5MB limit
      let finalBase64 = fileDataResult;
      if (file.type.startsWith('image/')) {
        try {
          finalBase64 = await compressImageBase64(fileDataResult);
        } catch (e) {
          console.error("Compression failed, using original base64:", e);
        }
      }
      const actualSize = finalBase64.startsWith('data:') 
        ? Math.round((finalBase64.split(',')[1] || '').length * 0.75) 
        : file.size;

      let currentProgress = 15;
      const interval = setInterval(() => {
        currentProgress += Math.floor(Math.random() * 15) + 12;
        if (currentProgress >= 90) {
          clearInterval(interval);
          currentProgress = 90;
          setFileUploadStatus(prev => ({
            ...prev,
            [annId]: { stage: 'verifying', progress: 92, fileName: file.name, fileSize: actualSize }
          }));

          setTimeout(() => {
            setFileUploadStatus(prev => ({
              ...prev,
              [annId]: { stage: 'success', progress: 100, fileName: file.name, fileSize: actualSize }
            }));

            // Save layout to announcements
            updateAnnouncementMultiple(index, {
              type: 'file',
              title: file.name,
              fileData: {
                name: file.name,
                type: file.type || 'application/octet-stream',
                size: actualSize,
                base64: finalBase64
              }
            });
          }, 700);
        } else {
          setFileUploadStatus(prev => ({
            ...prev,
            [annId]: { ...prev[annId], progress: currentProgress }
          }));
        }
      }, 120);
    };

    reader.readAsDataURL(file);
  };

  // Kiosk file reader
  const handleKioskFileUpload = (file: File) => {
    setKioskUploadStatus({ stage: 'reading', fileName: file.name });
    const reader = new FileReader();
    reader.onerror = () => {
      setKioskUploadStatus({ stage: 'idle', errorText: 'שגיאה בקריאת הקובץ קיוסק' });
    };
    reader.onload = async () => {
      const resultBase64 = reader.result as string;
      
      let finalBase64 = resultBase64;
      if (file.type.startsWith('image/')) {
        try {
          finalBase64 = await compressImageBase64(resultBase64);
        } catch (e) {
          console.error("Compression failed, using original base64:", e);
        }
      }
      const actualSize = finalBase64.startsWith('data:') 
        ? Math.round((finalBase64.split(',')[1] || '').length * 0.75) 
        : file.size;

      setKioskUploadStatus({ stage: 'success', fileName: file.name });
      setFormData(prev => ({
        ...prev,
        kioskFile: {
          name: file.name,
          type: file.type || 'application/octet-stream',
          size: actualSize,
          base64: finalBase64
        }
      }));
    };
    reader.readAsDataURL(file);
  };

  // Sponsor file reader
  const handleSponsorFileUpload = (file: File) => {
    setShabbatSponsorUploadStatus({ stage: 'reading', fileName: file.name });
    const reader = new FileReader();
    reader.onerror = () => {
      setShabbatSponsorUploadStatus({ stage: 'idle', errorText: 'שגיאה בקריאת הקובץ נציב שבת' });
    };
    reader.onload = async () => {
      const resultBase64 = reader.result as string;
      
      let finalBase64 = resultBase64;
      if (file.type.startsWith('image/')) {
        try {
          finalBase64 = await compressImageBase64(resultBase64);
        } catch (e) {
          console.error("Compression failed, using original base64:", e);
        }
      }
      const actualSize = finalBase64.startsWith('data:') 
        ? Math.round((finalBase64.split(',')[1] || '').length * 0.75) 
        : file.size;

      setShabbatSponsorUploadStatus({ stage: 'success', fileName: file.name });
      setFormData(prev => ({
        ...prev,
        shabbatSponsorFile: {
          name: file.name,
          type: file.type || 'application/octet-stream',
          size: actualSize,
          base64: finalBase64
        }
      }));
    };
    reader.readAsDataURL(file);
  };

  // Synagogue Banner direct file reader & compressor
  const handleSynagogueBannerUpload = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setBannerUploadStatus({ stage: 'idle', errorText: 'נא לבחור קובץ תמונה תקין (JPG, PNG, WebP)' });
      return;
    }
    setBannerUploadStatus({ stage: 'reading', fileName: file.name });
    const reader = new FileReader();
    reader.onerror = () => {
      setBannerUploadStatus({ stage: 'idle', errorText: 'שגיאה בקריאת תמונת בית הכנסת' });
    };
    reader.onload = async () => {
      try {
        const resultBase64 = reader.result as string;
        // Optimize & compress image to keep crisp resolution while maintaining lightweight storage
        const finalBase64 = await compressImageBase64(resultBase64, 1920, 1080, 0.85);
        const actualSize = finalBase64.startsWith('data:') 
          ? Math.round((finalBase64.split(',')[1] || '').length * 0.75) 
          : file.size;

        setBannerUploadStatus({ stage: 'success', fileName: file.name, fileSize: actualSize });
        setFormData(prev => ({
          ...prev,
          buildingImageUrl: finalBase64
        }));
      } catch (e) {
        console.error("Banner image compression failed:", e);
        setBannerUploadStatus({ stage: 'idle', errorText: 'שגיאה בעיבוד התמונה' });
      }
    };
    reader.readAsDataURL(file);
  };

  // Memorials helpers
  const addMemorial = () => {
    const newMem = { 
      id: Math.random().toString(36).substring(7), 
      name: '', 
      date: '', 
      type: 'custom' as const 
    };
    setFormData(prev => {
      const updated = { 
        ...prev, 
        memorials: [...(prev.memorials || []), newMem] 
      };
      onSave(updated);
      return updated;
    });
  };

  const updateMemorial = (index: number, field: string, value: any) => {
    setFormData(prev => {
      const arr = [...(prev.memorials || [])];
      if (arr[index]) {
        arr[index] = { ...arr[index], [field]: value };
      }
      const updated = { ...prev, memorials: arr };
      onSave(updated);
      return updated;
    });
  };

  const updateMemorialMultiple = (index: number, fields: Record<string, any>) => {
    setFormData(prev => {
      const arr = [...(prev.memorials || [])];
      if (arr[index]) {
        arr[index] = { ...arr[index], ...fields };
      }
      const updated = { ...prev, memorials: arr };
      onSave(updated);
      return updated;
    });
  };

  const removeMemorial = (index: number) => {
    setFormData(prev => {
      const updated = { 
        ...prev, 
        memorials: (prev.memorials || []).filter((_, i) => i !== index) 
      };
      onSave(updated);
      return updated;
    });
  };

  const handleFileUploadWithSimulation = (index: number, memorialId: string, file: File) => {
    // 1. Mark as reading
    setFileUploadStatus(prev => ({
      ...prev,
      [memorialId]: { stage: 'reading', progress: 5, fileName: file.name, fileSize: file.size }
    }));

    const reader = new FileReader();
    reader.onerror = () => {
      setFileUploadStatus(prev => ({
        ...prev,
        [memorialId]: { stage: 'idle', progress: 0, errorText: 'שגיאה בקריאת הקובץ' }
      }));
    };

    reader.onload = async () => {
      const fileDataResult = reader.result as string;
      
      // 2. Transition to uploading simulation
      setFileUploadStatus(prev => ({
        ...prev,
        [memorialId]: { stage: 'uploading', progress: 15, fileName: file.name, fileSize: file.size }
      }));

      // Compress client-side if it's an image to bypass Firestore 1MB and localStorage 5MB limit
      let finalBase64 = fileDataResult;
      if (file.type.startsWith('image/')) {
        try {
          finalBase64 = await compressImageBase64(fileDataResult);
        } catch (e) {
          console.error("Compression failed, using original base64:", e);
        }
      }
      const actualSize = finalBase64.startsWith('data:') 
        ? Math.round((finalBase64.split(',')[1] || '').length * 0.75) 
        : file.size;

      let currentProgress = 15;
      const interval = setInterval(() => {
        currentProgress += Math.floor(Math.random() * 15) + 12;
        if (currentProgress >= 90) {
          clearInterval(interval);
          currentProgress = 90;
          
          // 3. Mark as verifying (extracting & optimizing)
          setFileUploadStatus(prev => ({
            ...prev,
            [memorialId]: { stage: 'verifying', progress: 92, fileName: file.name, fileSize: actualSize }
          }));

          // Complete within another 700ms
          setTimeout(() => {
            setFileUploadStatus(prev => ({
              ...prev,
              [memorialId]: { stage: 'success', progress: 100, fileName: file.name, fileSize: actualSize }
            }));

            // Actually save layout to memorials atomically
            updateMemorialMultiple(index, {
              type: 'file',
              name: file.name,
              fileData: {
                name: file.name,
                type: file.type || 'application/octet-stream',
                size: actualSize,
                base64: finalBase64
              }
            });
          }, 700);
        } else {
          setFileUploadStatus(prev => ({
            ...prev,
            [memorialId]: { ...prev[memorialId], progress: currentProgress }
          }));
        }
      }, 120);
    };

    reader.readAsDataURL(file);
  };

  return (
    <div 
      className="h-screen w-screen overflow-y-auto bg-slate-950 text-right font-sans flex flex-col justify-start relative select-text"
      dir="rtl"
      style={{
        '--color-synagogue-primary': formData.themeColor,
        background: 'radial-gradient(circle at center, #111b2d 0%, #070b13 100%)',
      } as any}
    >
      
      {/* FLOATING ACTION TOAST BANNER */}
      <AnimatePresence>
        {showSavedToast && (
          <motion.div
            initial={{ opacity: 0, y: -50, scale: 0.9, x: '-50%' }}
            animate={{ opacity: 1, y: 0, scale: 1, x: '-50%' }}
            exit={{ opacity: 0, y: -20, scale: 0.95, x: '-50%' }}
            transition={{ type: 'spring', stiffness: 350, damping: 25 }}
            className="fixed top-6 left-1/2 -translate-x-1/2 bg-emerald-950/95 border-2 border-emerald-500/50 shadow-[0_15px_40px_rgba(16,185,129,0.35)] text-emerald-200 px-6 py-3.5 rounded-2xl flex items-center gap-3 z-[150] backdrop-blur-md min-w-[320px] max-w-lg"
          >
            <span className="text-xl shrink-0">✨</span>
            <div className="flex flex-col text-right">
              <span className="font-serif font-black text-sm text-emerald-300">הלוח נשמר בהצלחה!</span>
              <span className="text-[10px] text-emerald-400 font-extrabold mt-0.5">הנתונים עודכנו במערכת. הנך נשאר מחובר בלוח הבקרה.</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      
      {/* 1. TOP HEADER ACTION TOOLBAR */}
      <div className="bg-[#09111e] border-b border-amber-500/20 px-4 md:px-8 py-3.5 flex flex-col sm:flex-row items-center justify-between text-white shrink-0 z-40 gap-4 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="relative flex h-3.5 w-3.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-amber-500"></span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base md:text-lg font-black font-serif text-[#ffd700]">
                מצב עריכה חי ותצוגת ניהול
              </h1>
              <span className="bg-[#ffd700]/10 border border-[#ffd700]/30 text-[#ffd700] text-[9.5px] font-black uppercase px-2 py-0.5 rounded-full">
                WYSIWYG
              </span>
            </div>
            <p className="text-slate-400 text-[11px] leading-tight mt-0.5 flex flex-wrap items-center gap-2">
              <span>שנה נתונים וטקסטים ישירות על הלוח. השינויים מחושבים ומעודכנים בזמן אמת!</span>
              {currentUser && (
                <span className="bg-amber-500/10 text-[#ffd700] border border-amber-500/30 px-2 py-0.5 rounded text-[10px] font-black mr-2">
                  משתמש מחובר: {currentUser.username} ({currentUser.role === 'admin' ? 'מנהל ראשי' : 'עורך מקומי'})
                </span>
              )}
            </p>
          </div>
        </div>
        
        <div className="flex flex-wrap items-center gap-2 md:gap-3">
          {/* Quick Date Adjuster */}
          <div className="flex items-center bg-white/5 border border-white/10 rounded-xl p-1 text-xs">
            <button 
              onClick={() => changeDate(-1)} 
              className="p-1 px-2.5 hover:bg-white/10 text-slate-300 rounded-lg transition-colors font-bold"
              title="יום קודם"
            >
              יום קודם
            </button>
            <span className="px-2 font-black text-amber-300 pointer-events-none">
              {format(viewDate, 'dd/MM')} (היום)
            </span>
            <button 
              onClick={() => changeDate(1)} 
              className="p-1 px-2.5 hover:bg-white/10 text-slate-300 rounded-lg transition-colors font-bold"
              title="יום הבא"
            >
              יום הבא
            </button>
          </div>

          {/* Additional styles modal trigger */}
          <button 
            onClick={() => setShowStylesModal(prev => !prev)}
            className="bg-amber-400/10 hover:bg-amber-400/20 text-[#ffd700] px-3.5 py-1.5 md:py-2 rounded-xl text-xs font-bold border border-[#ffd700]/25 flex items-center gap-1.5 transition-all"
          >
            {currentUser?.role === 'local' ? (
              <>
                <Lock size={14} className="text-amber-400" />
                <span>מפתח אבטחה ושינוי סיסמה עצמית</span>
              </>
            ) : (
              <>
                <Palette size={14} className="text-amber-400" />
                <span>הגדרות עיצוב, לוגו ועיר, ומשתמשים...</span>
              </>
            )}
          </button>

          {/* Main Screen Scrolling Toggle */}
          <button 
            type="button"
            onClick={() => setFormData(prev => ({ ...prev, enableAutoScroll: !(prev.enableAutoScroll !== false) }))}
            className={`px-3.5 py-1.5 md:py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all border ${
              formData.enableAutoScroll !== false 
                ? 'bg-teal-500/10 hover:bg-teal-500/20 text-teal-300 border-teal-500/25' 
                : 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/40 font-black shadow-lg shadow-amber-500/5'
            }`}
            title={formData.enableAutoScroll !== false ? "מעבר לגלילה ידנית" : "מעבר לגלילה אוטומטית"}
          >
            <span>📜</span>
            <span>גלילה: {formData.enableAutoScroll !== false ? "אוטומטית" : "ידנית (מצב נייח)"}</span>
          </button>
          
          {/* Main Save Action */}
          <button
            onClick={() => {
              if (formData.adminBiometricEnabled) {
                triggerBiometricScan('fingerprint', 'save');
              } else {
                onSave(formData, true);
                setShowSavedToast(true);
                setTimeout(() => setShowSavedToast(false), 4500);
              }
            }}
            className="bg-gradient-to-r from-[#10b981] to-[#059669] hover:from-[#059669] hover:to-[#047857] text-white px-5 py-1.5 md:py-2 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-md shadow-emerald-500/10 transition-all transform active:scale-95"
            id="admin-save-button"
          >
            <CheckCircle2 size={14} />
            <span>שמור לוח</span>
          </button>

          {/* Cancel & Exit */}
          <button
            onClick={onClose}
            className="bg-white/5 hover:bg-white/10 text-slate-300 px-3.5 py-1.5 md:py-2 rounded-xl text-xs font-bold border border-white/5 transition-all"
          >
            ביטול
          </button>

          {/* Logout Action */}
          {currentUser && (
            <button
              onClick={() => {
                sessionStorage.removeItem('current_logged_in_user');
                onClose();
              }}
              className="bg-red-500/10 hover:bg-red-500/20 text-red-400 px-3.5 py-1.5 md:py-2 rounded-xl text-xs font-bold border border-red-500/25 transition-all flex items-center gap-1.5"
              title="התנתקות מהמערכת ומעבר למסך המשתמשים"
            >
              <LogOut size={14} />
              <span>התנתקות</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. LIVE INTEGRATED WYSIWYG BOARD CANVAS */}
      <div className="flex-1 overflow-y-auto px-4 py-3 sm:py-6 flex justify-center items-start min-h-0 relative z-10">
        
        {/* Outer arch wood-carved dashboard container */}
        <div className="w-full max-w-[1720px] lg:max-w-[97vw] lg:aspect-[4/3] flex flex-col relative">
          
          {/* Wood Carved Arch Header Crown */}
          <div className="relative mx-auto w-[95%] md:w-[90%] bg-[#5c3e21] rounded-t-[100%] md:rounded-t-[50%] pt-6 pb-4 lg:pt-8 lg:pb-6 border-t-[5px] md:border-t-8 border-r-[5px] md:border-r-8 border-l-[5px] md:border-l-8 border-[#ffd700]/30 shadow-2xl flex flex-col items-center justify-center text-center px-4 md:px-16 min-h-[90px] md:min-h-[120px] z-25">
            
            {/* Crown Left & Right Interactive Indicator */}
            <div className="absolute right-4 md:right-8 lg:right-12 bottom-3 lg:bottom-5 text-right hidden md:flex flex-col select-none">
              <span className="text-[#ffd700] font-serif font-black text-sm lg:text-xl leading-tight block">
                {getHebrewDate(viewDate)}
              </span>
              <span className="text-amber-100/70 font-semibold text-[10px] lg:text-xs">
                {format(viewDate, 'EEEE, d MMM yyyy', { locale: he })}
              </span>
            </div>

            <div className="absolute left-4 md:left-8 lg:left-12 bottom-3 lg:bottom-5 text-left hidden md:flex flex-col select-none">
              <span className="text-[#ffd700]/70 text-[8px] lg:text-[10px] uppercase font-black tracking-wider leading-none mb-1 block">השעה הנוכחית</span>
              <span className="font-mono font-black text-lg lg:text-3xl text-amber-500 tracking-widest tabular-nums leading-none">
                {format(currentTime, 'HH:mm:ss')}
              </span>
            </div>

            {/* Title click-to-edit inputs */}
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xl lg:text-2xl animate-pulse">🕯️</span>
              <div className="flex items-center bg-white/5 px-2 py-0.5 rounded border border-dashed border-white/10 hover:bg-white/10 transition-all text-xs">
                <span className="text-[#ffd700]/50 ml-1 font-mono text-[9px]">עיר:</span>
                <input 
                  type="text"
                  name="city"
                  value="מודיעין עילית"
                  disabled={true}
                  className="bg-transparent text-[#ffd700] font-mono text-[10px] lg:text-xs tracking-widest uppercase font-black focus:outline-none w-24 text-center cursor-not-allowed border-0 p-0 opacity-80"
                />
              </div>
              <span className="text-xl lg:text-2xl animate-pulse">🕯️</span>
            </div>

            <div className="flex flex-col items-center gap-1.5 w-full max-w-lg">
              <div className="relative group w-full flex justify-center">
                <input 
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  disabled={currentUser?.role === 'local'}
                  placeholder="שם קהילה"
                  className={`bg-white/5 text-white font-serif font-black text-xl md:text-3xl text-center focus:outline-none w-full shadow-inner max-w-sm px-3 py-1 rounded-xl transition-all ${
                    currentUser?.role === 'local' 
                      ? 'border border-transparent cursor-not-allowed opacity-80' 
                      : 'border border-dashed border-[#ffd700]/40 group-hover:bg-white/10 hover:border-amber-400 focus:border-amber-400 focus:bg-[#432d18]'
                  }`}
                  title={currentUser?.role === 'local' ? "אין הרשאה לערוך את שם בית הכנסת" : "שם בית הכנסת - לחץ לעריכה"}
                />
              </div>

              <div className="w-full flex justify-center mt-1">
                <input 
                  type="text"
                  name="associationName"
                  value={formData.associationName || ''}
                  onChange={handleChange}
                  disabled={currentUser?.role === 'local'}
                  placeholder="שם העמותה (כתובית לוח, למשל: שע״י עמותת שלהבת שמחה)"
                  className={`bg-white/5 text-amber-100 font-mono text-[9px] md:text-[11px] font-black tracking-widest leading-none py-1.5 px-3 rounded-md text-center focus:outline-none w-full max-w-sm transition-all ${
                    currentUser?.role === 'local'
                      ? 'border border-transparent cursor-not-allowed opacity-80'
                      : 'border border-dashed border-[#ffd700]/30 hover:bg-white/10 focus:border-amber-400 focus:bg-[#432d18]'
                  }`}
                  title={currentUser?.role === 'local' ? "אין הרשאה לערוך את שם העמותה" : "שם העמותה - לחץ לעריכה"}
                />
              </div>

              <div className="w-full flex justify-center mt-1">
                <input 
                  type="text"
                  name="welcomeText"
                  value={formData.welcomeText}
                  onChange={handleChange}
                  disabled={currentUser?.role === 'local'}
                  placeholder="תיוג רעיוני (עמותה/פסוק)"
                  className={`bg-white/5 text-[#ffd700]/85 font-mono text-[9px] md:text-[11px] font-black tracking-widest leading-none py-1 rounded-md text-center focus:outline-none w-full max-w-xs transition-all ${
                    currentUser?.role === 'local'
                      ? 'border border-transparent cursor-not-allowed opacity-80'
                      : 'border border-dashed border-[#ffd700]/30 hover:bg-white/10 focus:border-amber-400 focus:bg-[#432d18]'
                  }`}
                  title={currentUser?.role === 'local' ? "אין הרשאה לערוך את הכותרת המשנית" : "תיוג רעיוני - לחץ לעריכה"}
                />
              </div>
            </div>
          </div>

          {/* Screen Inner Bezel */}
          <div className="bg-[#020d1b] border-[5px] lg:border-[10px] border-[#d4af37] rounded-b-[2.5rem] shadow-4xl p-3 md:p-6 relative overflow-hidden flex flex-col justify-between flex-1">
            
            {/* Bezel Ambient Overlay */}
            <div className="absolute inset-0 bg-[#020d1b] pointer-events-none opacity-30 mix-blend-overlay"></div>

            {/* Interactive Scrolling Message Input BAR */}
            <div className="bg-[#0b1a30] text-[#ffd700] py-2 px-3 border border-dashed border-[#ffd700]/30 rounded-xl mb-4 shadow-inner relative z-10 shrink-0 flex items-center gap-2.5">
              <span className="text-[#ffd700]/70 text-[10px] lg:text-xs font-black shrink-0 whitespace-nowrap bg-[#ffd700]/10 border border-[#ffd700]/20 px-2 py-0.5 rounded-md">
                📢 הודעה רצה בכותרת:
              </span>
              <input 
                type="text" 
                name="scrollingMessage"
                value={formData.scrollingMessage || ''}
                onChange={handleChange}
                disabled={currentUser?.role === 'local'}
                placeholder={currentUser?.role === 'local' ? "אין הרשאה לערוך את ההודעה הרצה" : "הקלד כאן הודעה רצה שתופיע לנפתחים במסך הראשי..."}
                className="bg-transparent border-0 outline-none text-[#ffd700] font-semibold text-xs lg:text-sm flex-1 focus:ring-0 p-0 pr-1 hover:bg-white/5 rounded transition-all disabled:opacity-75 disabled:cursor-not-allowed"
                title={currentUser?.role === 'local' ? "אין הרשאה לערוך את ההודעה הרצה" : "הודעה רצה - לחץ לעריכה"}
              />
            </div>

            {/* Screen Columns Grid */}
            <div className={`grid grid-cols-1 md:grid-cols-2 ${
              allowedColumnsCount === 3 ? 'lg:grid-cols-3' :
              allowedColumnsCount === 2 ? 'lg:grid-cols-2' :
              allowedColumnsCount === 1 ? 'lg:grid-cols-1' : 'lg:grid-cols-4'
            } gap-4 lg:gap-5 xl:gap-6 relative z-10 flex-1 items-stretch overflow-hidden`}>
              
              {/* COLUMN 1: זמני תפילה */}
              {allowedColumns.customPrayers && (
                <div className="flex flex-col bg-[#051121]/90 border-2 border-dashed border-amber-500/50 hover:border-amber-400/90 rounded-t-[3rem] lg:rounded-t-[4rem] rounded-b-[2rem] overflow-hidden shadow-xl flex-1 justify-between p-1.5 min-h-0 transition-all">
                  <div className="flex flex-col flex-1 min-h-0">
                    <div className="pt-3 pb-2 text-center border-b border-[#ffd700]/10 flex flex-col items-center shrink-0">
                      <span className="text-2xl mb-0.5 select-none">🕎</span>
                      <h3 className="text-[#ffd700] font-serif font-extrabold text-base lg:text-lg tracking-wide leading-none">
                        זמני תפילה (עריכה)
                      </h3>
                      <p className="text-[9px] text-slate-400 font-bold mt-1">קבע זמנים קבועים או שעונים משתנים</p>
                    </div>
                    
                    <div className="p-2 space-y-2.5 flex-1 overflow-y-auto custom-scrollbar min-h-0 text-slate-200">
                      
                      {/* CUSTOM ADDED PRAYERS SECTION */}
                      <div className="space-y-2">
                        <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-2 text-[10px] text-amber-200/90 leading-normal text-right font-bold mb-3">
                          ℹ️ ברירת המחדל מגיעה ללא תפילות כלל. לחצו על כפתור <strong>הוספת תפילה</strong> למטה כדי לבנות את לוח התפילות ולהגדיר מההתחלה.
                        </div>

                        {(!formData.customPrayers || formData.customPrayers.length === 0) && (
                          <div className="bg-white/5 rounded-xl p-6 border border-dashed border-white/5 text-center text-xs text-slate-400 italic">
                            אין תפילות מוצגות כעת.<br />לחצו על כפתור ההוספה מטה כדי להתחיל.
                          </div>
                        )}

                        {formData.customPrayers?.map((prayer, index) => (
                          <div 
                            key={prayer.id}
                            className="relative group/item bg-white/5 border border-white/10 rounded-xl p-2.5 space-y-2.5 hover:bg-white/10 transition-colors"
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              {/* Delete Button */}
                              <button 
                                type="button" 
                                onClick={() => removeCustomPrayer(index)}
                                className="text-red-400 hover:text-red-500 hover:bg-white/10 p-1.5 rounded transition-colors shrink-0"
                                title="מחק תפילה"
                              >
                                <Trash2 size={13} />
                              </button>

                              {/* Name Input */}
                              <input 
                                type="text"
                                value={prayer.name}
                                onChange={(e) => updateCustomPrayer(index, 'name', e.target.value)}
                                className="bg-transparent text-white font-serif font-black text-xs font-semibold focus:outline-none focus:bg-white/15 rounded px-1.5 py-0.5 flex-1 min-w-0 text-right"
                                placeholder="שם התפילה"
                              />

                              {/* Type Trigger button */}
                              <button 
                                type="button"
                                onClick={() => updateCustomPrayer(index, 'isDynamic', !prayer.isDynamic)}
                                className={`px-1.5 py-0.5 rounded text-[8px] font-extrabold transition-colors shrink-0 uppercase tracking-widest ${
                                  prayer.isDynamic 
                                    ? 'bg-amber-500/25 text-amber-300' 
                                    : 'bg-teal-500/25 text-teal-300'
                                }`}
                                title={prayer.isDynamic ? 'זמן משתנה (לחץ למעבר לזמן קבוע)' : 'זמן קבוע (לחץ למעבר לזמן משתנה)'}
                              >
                                {prayer.isDynamic ? 'זמנים' : 'קבוע'}
                              </button>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/5">
                              <span className="text-[8px] text-slate-400 font-bold">הגדרה:</span>
                              
                              {!prayer.isDynamic ? (
                                <div className="flex items-center justify-end gap-1.5">
                                  <span className="text-[9px] text-slate-400">שעה קבועה:</span>
                                  <input 
                                    type="time" 
                                    value={prayer.time}
                                    onChange={(e) => updateCustomPrayer(index, 'time', e.target.value)}
                                    className="bg-white/10 font-mono font-black text-[10px] text-white rounded px-1.5 py-0.5 outline-none focus:bg-white/20 border border-white/5 text-center"
                                  />
                                </div>
                              ) : (
                                <div className="flex items-center gap-1 justify-end text-[10px]">
                                  <select 
                                    value={prayer.dynamicBase || 'sunset'}
                                    onChange={(e) => updateCustomPrayer(index, 'dynamicBase', e.target.value)}
                                    className="bg-slate-900 border border-white/5 text-slate-200 text-[9.5px] rounded p-0 px-1 focus:ring-0 outline-none leading-none h-5"
                                  >
                                    <option value="sunset">שקיעה</option>
                                    <option value="sunrise">הנץ החמה</option>
                                    <option value="chatzot">חצות</option>
                                  </select>
                                  <span className="text-[8px] text-slate-400">היסט:</span>
                                  <input 
                                    type="number"
                                    value={prayer.offsetMinutes || 0}
                                    onChange={(e) => updateCustomPrayer(index, 'offsetMinutes', parseInt(e.target.value) || 0)}
                                    className="bg-white/10 border border-white/5 text-slate-100 font-mono font-bold text-center rounded w-14 h-5 px-1"
                                    title="דקות לפני (-) או אחרי (+) הבסיס"
                                  />
                                  <span className="text-[8.5px] text-slate-400">דק'</span>
                                </div>
                              )}
                            </div>

                            {/* Days Selector */}
                            <div className="flex flex-col gap-1 pt-1.5 border-t border-white/5">
                              <span className="text-[9px] text-slate-400 font-bold">קבע ימי פעילות:</span>
                              <div className="flex items-center justify-between gap-1">
                                <div className="flex gap-1 flex-wrap">
                                  {[
                                    { label: 'א', value: 0 },
                                    { label: 'ב', value: 1 },
                                    { label: 'ג', value: 2 },
                                    { label: 'ד', value: 3 },
                                    { label: 'ה', value: 4 },
                                    { label: 'ו', value: 5 },
                                    { label: 'ש', value: 6 }
                                  ].map(day => {
                                    const active = !prayer.days || prayer.days.length === 0 || prayer.days.includes(day.value);
                                    return (
                                      <button
                                        key={day.value}
                                        type="button"
                                        onClick={() => {
                                          const currentDays = prayer.days || [0, 1, 2, 3, 4, 5, 6];
                                          let newDays: number[];
                                          if (currentDays.includes(day.value)) {
                                            newDays = currentDays.filter(d => d !== day.value);
                                          } else {
                                            newDays = [...currentDays, day.value];
                                          }
                                          updateCustomPrayer(index, 'days', newDays);
                                        }}
                                        className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center transition-colors ${
                                          active 
                                            ? 'bg-amber-500 text-slate-950 font-black' 
                                            : 'bg-white/5 text-slate-400 hover:bg-white/10'
                                        }`}
                                        title={`יום ${day.label}`}
                                      >
                                        {day.label}
                                      </button>
                                    );
                                  })}
                                </div>
                                <div className="flex flex-col gap-1 items-end shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const isWeekdaysOnly = prayer.days && prayer.days.length === 5 && !prayer.days.includes(5) && !prayer.days.includes(6);
                                      updateCustomPrayer(index, 'days', isWeekdaysOnly ? [] : [0, 1, 2, 3, 4]);
                                    }}
                                    className="text-[9px] text-[#ffd700] hover:underline px-1.5 py-0.5 bg-amber-500/10 rounded font-bold shrink-0"
                                  >
                                    {prayer.days && prayer.days.length === 5 && !prayer.days.includes(5) && !prayer.days.includes(6) ? 'בטל סינון' : 'חול א\'-ה\''}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const isShabbatOnly = prayer.days && prayer.days.length === 1 && prayer.days.includes(6);
                                      updateCustomPrayer(index, 'days', isShabbatOnly ? [] : [6]);
                                    }}
                                    className="text-[9px] text-[#ffd700] hover:underline px-1.5 py-0.5 bg-amber-500/10 rounded font-bold shrink-0"
                                  >
                                    {prayer.days && prayer.days.length === 1 && prayer.days.includes(6) ? 'בטל סינון' : 'שבת בלבד'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                    </div>
                  </div>

                  {/* BOTTOM COLUMN INTERACTIVE ADD ON BUTTON */}
                  <div className="p-2 bg-[#020b15] border-t border-[#ffd700]/10 text-center shrink-0">
                    <button 
                      onClick={addCustomPrayer}
                      className="w-full py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-[#ffd700] rounded-xl border border-dashed border-[#ffd700]/30 text-xs font-black transition-all flex items-center justify-center gap-1"
                    >
                      <Plus size={14} />
                      <span>הוסף תפילה חדשה</span>
                    </button>
                  </div>
                </div>
              )}

              {/* COLUMN 2: שיעורים ופעילות */}
              {allowedColumns.activities && (
                <div className="flex flex-col bg-[#051121]/90 border-2 border-dashed border-amber-500/50 hover:border-amber-400/90 rounded-t-[3rem] lg:rounded-t-[4rem] rounded-b-[2rem] overflow-hidden shadow-xl flex-1 justify-between p-1.5 min-h-0 transition-all">
                <div className="flex flex-col flex-1 min-h-0">
                  <div className="pt-3 pb-2 text-center border-b border-[#ffd700]/10 flex flex-col items-center shrink-0">
                    <span className="text-2xl mb-0.5 select-none">📖</span>
                    <h3 className="text-[#ffd700] font-serif font-extrabold text-base lg:text-lg tracking-wide leading-none">
                      שיעורים ופעילות
                    </h3>
                    <p className="text-[9px] text-slate-400 font-bold mt-1">נהל את שיעורי התורה וההיכל</p>
                  </div>
                  
                  <div className="p-2 space-y-2.5 flex-1 overflow-y-auto custom-scrollbar min-h-0">
                    {(!formData.activities || formData.activities.length === 0) ? (
                      <div className="text-slate-400 text-center py-8 text-sm italic">לא הוגדרו שיעורים ופעילויות. לחץ + למטה.</div>
                    ) : (
                      formData.activities.map((act, index) => (
                        <div 
                          key={act.id} 
                          className="bg-white/5 border border-white/10 rounded-xl p-2.5 space-y-2 hover:bg-white/10 transition-colors text-right relative group/act"
                        >
                          <div className="flex justify-between items-center gap-1.5">
                            {/* Delete */}
                            <button 
                              type="button" 
                              onClick={() => removeActivity(index)}
                              className="text-red-400 hover:text-red-500 hover:bg-white/10 p-1 rounded transition-colors shrink-0"
                              title="מחק שיעור"
                            >
                              <Trash2 size={12} />
                            </button>

                            {/* Title */}
                            <input 
                              type="text"
                              value={act.title}
                              onChange={(e) => updateActivity(index, 'title', e.target.value)}
                              className="bg-transparent border-b border-dashed border-white/10 text-white font-serif font-black text-xs leading-none focus:outline-none focus:border-[#ffd700] flex-1 min-w-0 p-0.5 hover:bg-white/5 rounded"
                              placeholder="שם השיעור"
                            />
                            
                            {/* Type Toggle button */}
                            <button 
                              type="button"
                              onClick={() => updateActivity(index, 'isDynamic', !act.isDynamic)}
                              className={`px-1.5 py-0.5 rounded text-[8px] font-extrabold transition-colors shrink-0 uppercase tracking-widest ${
                                act.isDynamic 
                                  ? 'bg-amber-500/25 text-amber-300' 
                                  : 'bg-teal-500/25 text-teal-300'
                              }`}
                              title={act.isDynamic ? 'זמן משתנה (לחץ למעבר לזמן קבוע)' : 'זמן קבוע (לחץ למעבר לזמן משתנה)'}
                            >
                              {act.isDynamic ? 'זמנים' : 'קבוע'}
                            </button>
                          </div>

                          {/* Subtitle */}
                          <div className="flex items-center gap-1 pt-0.5">
                            <span className="inline-block w-1.5 h-1.5 bg-[#ffd700] rounded-full shrink-0"></span>
                            <input 
                              type="text"
                              value={act.subtitle}
                              onChange={(e) => updateActivity(index, 'subtitle', e.target.value)}
                              className="bg-transparent border-0 text-slate-300 text-[10px] md:text-xs font-bold w-full p-0.5 focus:outline-none focus:border-b focus:border-white/20 hover:bg-white/5 rounded leading-none"
                              placeholder="מגיד השיעור או מיקום"
                            />
                          </div>

                          {/* Timing controls */}
                          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/5">
                            <span className="text-[8px] text-slate-400 font-bold">הגדרה:</span>
                            
                            {!act.isDynamic ? (
                              <div className="flex items-center justify-end gap-1.5">
                                <span className="text-[9px] text-slate-400">שעה קבועה:</span>
                                <input 
                                  type="text" 
                                  value={act.time || ''}
                                  onChange={(e) => updateActivity(index, 'time', e.target.value)}
                                  className="bg-white/10 font-mono font-black text-[10px] text-white rounded px-1.5 py-0.5 outline-none focus:bg-white/20 border border-white/5 text-center w-[74px]"
                                  placeholder="לדוג' 19:30"
                                />
                              </div>
                            ) : (
                              <div className="flex items-center gap-1 justify-end text-[10px]">
                                <select 
                                  value={act.dynamicBase || 'sunset'}
                                  onChange={(e) => updateActivity(index, 'dynamicBase', e.target.value)}
                                  className="bg-slate-900 border border-white/5 text-slate-200 text-[9.5px] rounded p-0 px-1 focus:ring-0 outline-none leading-none h-5"
                                >
                                  <option value="sunset">שקיעה</option>
                                  <option value="sunrise">הנץ החמה</option>
                                  <option value="chatzot">חצות</option>
                                </select>
                                <span className="text-[8px] text-slate-400 font-bold">היסט:</span>
                                <input 
                                  type="number"
                                  value={act.offsetMinutes || 0}
                                  onChange={(e) => updateActivity(index, 'offsetMinutes', parseInt(e.target.value) || 0)}
                                  className="bg-white/10 border border-white/5 text-slate-100 font-mono font-bold text-center rounded w-14 h-5 px-1"
                                />
                                <span className="text-[8.5px] text-slate-400 font-bold">דק'</span>
                              </div>
                            )}
                          </div>

                          {/* Days Selector */}
                          <div className="flex flex-col gap-1 pt-1.5 border-t border-white/5">
                            <span className="text-[9px] text-slate-400 font-bold">קבע ימי פעילות:</span>
                            <div className="flex items-center justify-between gap-1">
                              <div className="flex gap-1 flex-wrap">
                                {[
                                  { label: 'א', value: 0 },
                                  { label: 'ב', value: 1 },
                                  { label: 'ג', value: 2 },
                                  { label: 'ד', value: 3 },
                                  { label: 'ה', value: 4 },
                                  { label: 'ו', value: 5 },
                                  { label: 'ש', value: 6 }
                                ].map(day => {
                                  const active = !act.days || act.days.length === 0 || act.days.includes(day.value);
                                  return (
                                    <button
                                      key={day.value}
                                      type="button"
                                      onClick={() => {
                                        const currentDays = act.days || [0, 1, 2, 3, 4, 5, 6];
                                        let newDays: number[];
                                        if (currentDays.includes(day.value)) {
                                          newDays = currentDays.filter(d => d !== day.value);
                                        } else {
                                          newDays = [...currentDays, day.value];
                                        }
                                        updateActivity(index, 'days', newDays);
                                      }}
                                      className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center transition-colors ${
                                        active 
                                          ? 'bg-amber-500 text-slate-950 font-black' 
                                          : 'bg-white/5 text-slate-400 hover:bg-white/10'
                                      }`}
                                      title={`יום ${day.label}`}
                                    >
                                      {day.label}
                                    </button>
                                  );
                                })}
                              </div>
                              <div className="flex gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const isWeekdaysOnly = act.days && act.days.length === 5 && !act.days.includes(5) && !act.days.includes(6);
                                    updateActivity(index, 'days', isWeekdaysOnly ? [] : [0, 1, 2, 3, 4]);
                                  }}
                                  className="text-[9px] text-[#ffd700] hover:underline px-1.5 py-0.5 bg-amber-500/10 rounded font-bold shrink-0"
                                >
                                  {act.days && act.days.length === 5 && !act.days.includes(5) && !act.days.includes(6) ? 'בטל סינון' : 'חול א\'-ה\''}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const isShabbatOnly = act.days && act.days.length === 1 && act.days.includes(6);
                                    updateActivity(index, 'days', isShabbatOnly ? [] : [6]);
                                  }}
                                  className="text-[9px] text-[#ffd700] hover:underline px-1.5 py-0.5 bg-amber-500/10 rounded font-bold shrink-0"
                                >
                                  {act.days && act.days.length === 1 && act.days.includes(6) ? 'בטל סינון' : 'שבת בלבד'}
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* BOTTOM ADD ACT */}
                <div className="p-2 bg-[#020b15] border-t border-[#ffd700]/10 text-center shrink-0">
                  <button 
                    onClick={addActivity}
                    className="w-full py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-[#ffd700] rounded-xl border border-dashed border-[#ffd700]/30 text-xs font-black transition-all flex items-center justify-center gap-1"
                  >
                    <Plus size={14} />
                    <span>הוסף שיעור/פעילות</span>
                  </button>
                </div>
              </div>
              )}

              {/* COLUMN 3: הודעות הקהילה */}
              {allowedColumns.announcements && (
                <div className="flex flex-col bg-[#051121]/90 border-2 border-dashed border-amber-500/50 hover:border-amber-400/90 rounded-t-[3rem] lg:rounded-t-[4rem] rounded-b-[2rem] overflow-hidden shadow-xl flex-1 justify-between p-1.5 min-h-0 transition-all">
                <div className="flex flex-col flex-1 min-h-0">
                  <div className="pt-3 pb-2 text-center border-b border-[#ffd700]/10 flex flex-col items-center shrink-0">
                    <span className="text-2xl mb-0.5 select-none">📢</span>
                    <h3 className="text-[#ffd700] font-serif font-extrabold text-base lg:text-lg tracking-wide leading-none">
                      הודעות הקהילה
                    </h3>
                    <p className="text-[9px] text-slate-400 font-bold mt-1">מערך ההודעות הראשי לקהילה</p>
                  </div>
                  
                  <div className="p-2 space-y-2.5 flex-1 overflow-y-auto custom-scrollbar min-h-0">
                    {(!formData.announcements || formData.announcements.length === 0) ? (
                      <div className="text-slate-400 text-center py-8 text-sm italic">אין הודעות רשומות כעת. לחץ + למטה.</div>
                    ) : (
                      formData.announcements.map((ann, index) => {
                        const isFile = ann.type === 'file';
                        const uploadActive = fileUploadStatus[ann.id];

                        // Format file size
                        const formatSize = (bytes?: number) => {
                          if (!bytes) return '';
                          if (bytes < 1024) return `${bytes} B`;
                          if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
                          return `${(bytes / 1048576).toFixed(1)} MB`;
                        };

                        return (
                          <div 
                            key={ann.id} 
                            className="border-r-4 border-amber-500 bg-white/5 rounded-l-xl p-2.5 space-y-1.5 relative group/ann text-right"
                          >
                            <div className="flex justify-between items-center gap-1.5">
                              <button 
                                type="button" 
                                onClick={() => removeAnnouncement(index)}
                                className="text-red-400 hover:text-red-500 hover:bg-white/10 p-1 rounded transition-colors shrink-0"
                                title="מחק הודעה"
                              >
                                <Trash2 size={12} />
                              </button>

                              {!isFile && (
                                <input 
                                  type="text"
                                  value={ann.title}
                                  onChange={(e) => updateAnnouncement(index, 'title', e.target.value)}
                                  className="bg-transparent border-b border-dashed border-white/10 text-amber-200 font-serif font-black text-xs md:text-sm focus:outline-none focus:border-amber-400 w-full p-0.5 hover:bg-white/5 rounded"
                                  placeholder="כותרת ההודעה"
                                />
                              )}

                              {isFile && (
                                <div className="text-emerald-300 font-bold text-xs select-none truncate flex-1 flex items-center justify-between gap-1">
                                  <span>📎 מסמך: {ann.fileData?.name}</span>
                                  <span className="font-mono text-[9px] text-[#ffd700] shrink-0 bg-amber-500/15 px-1.5 py-0.5 rounded border border-amber-500/20">
                                    {formatSize(ann.fileData?.size)}
                                  </span>
                                </div>
                              )}
                            </div>

                            {/* If Upload Active */}
                            {uploadActive && uploadActive.stage !== 'idle' && (
                              <div className="bg-slate-900/90 border border-white/10 rounded-xl p-2 space-y-1">
                                <div className="flex justify-between items-center text-[9px] font-bold text-slate-300">
                                  <span>
                                    {uploadActive.stage === 'reading' && '🔄 קורא קובץ...'}
                                    {uploadActive.stage === 'uploading' && '⚡ מעלה קובץ...'}
                                    {uploadActive.stage === 'verifying' && '🔍 מאמת ומבצע מעבד...'}
                                    {uploadActive.stage === 'success' && '✨ הושלם בהצלחה!'}
                                  </span>
                                  <span className="font-mono">{uploadActive.progress}%</span>
                                </div>
                                <div className="w-full bg-slate-800 rounded-full h-1 overflow-hidden">
                                  <div 
                                    className="bg-amber-400 h-full transition-all duration-150" 
                                    style={{ width: `${uploadActive.progress}%` }}
                                  ></div>
                                </div>
                              </div>
                            )}

                            {isFile && ann.fileData && (
                              <div className="bg-[#020b15]/60 border border-white/5 p-2 rounded-xl space-y-2">
                                <div className="flex items-center justify-between">
                                  <button
                                    type="button"
                                    onClick={() => removeAnnouncementFile(index)}
                                    className="px-2 py-0.5 rounded text-[9px] bg-red-500/15 hover:bg-red-500/25 text-red-300 font-bold border border-red-500/25 flex items-center gap-1 transition-all"
                                  >
                                    <span>🗑️ הסר קובץ</span>
                                  </button>
                                  
                                  <div className="flex items-center gap-1 text-[9px] font-black text-slate-400">
                                    <span>גילוי:</span>
                                    <span className="text-emerald-300">פעיל</span>
                                  </div>
                                </div>

                                {/* Controls: Rotation & PDF page display */}
                                <div className="pt-2 border-t border-white/5 space-y-2">
                                  {/* Rotation */}
                                  <div className="flex items-center justify-between text-[10px]">
                                    <span className="font-extrabold text-slate-300">סיבוב קובץ:</span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const currentRotation = ann.rotation || 0;
                                        const nextRotation = (currentRotation + 90) % 360;
                                        updateAnnouncementMultiple(index, { rotation: nextRotation });
                                      }}
                                      className="px-3 py-1 text-[10px] font-black bg-amber-500 hover:bg-amber-400 text-slate-950 rounded flex items-center gap-1 transition-all"
                                    >
                                      <span>🔄 סובב 90°</span>
                                      <span className="font-mono">({ann.rotation || 0}°)</span>
                                    </button>
                                  </div>

                                  {/* Orientation Selection */}
                                  <div className="flex items-center justify-between text-[10px] border-t border-white/5 pt-2">
                                    <span className="font-extrabold text-slate-300">כיוון פריסת מסמך:</span>
                                    <div className="flex border border-white/10 rounded overflow-hidden shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => updateAnnouncementMultiple(index, { orientation: 'portrait' })}
                                        className={`px-2.5 py-0.5 text-[9px] font-black transition-all ${
                                          (ann.orientation || 'portrait') === 'portrait'
                                            ? 'bg-amber-500 text-slate-950 font-extrabold'
                                            : 'bg-white/5 text-slate-300 hover:bg-white/10'
                                        }`}
                                      >
                                        לאורך 📄
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => updateAnnouncementMultiple(index, { orientation: 'landscape' })}
                                        className={`px-2.5 py-0.5 text-[9px] font-black transition-all border-r border-white/10 ${
                                          ann.orientation === 'landscape'
                                            ? 'bg-amber-500 text-slate-950 font-extrabold'
                                            : 'bg-white/5 text-slate-300 hover:bg-white/10'
                                        }`}
                                      >
                                        לרוחב 📺
                                      </button>
                                    </div>
                                  </div>

                                  {/* Scale Adjuster Slider */}
                                  <div className="flex flex-col gap-1 text-[10px] border-t border-white/5 pt-2">
                                    <div className="flex items-center justify-between">
                                      <span className="font-extrabold text-slate-300">רוחב כרטיס המודעה:</span>
                                      <span className="text-amber-400 font-bold font-mono">{ann.scale || 100}%</span>
                                    </div>
                                    <input 
                                      type="range"
                                      min="40"
                                      max="100"
                                      step="5"
                                      value={ann.scale || 100}
                                      onChange={(e) => updateAnnouncementMultiple(index, { scale: parseInt(e.target.value) })}
                                      className="w-full accent-amber-500 cursor-pointer h-1.5 bg-white/10 rounded-lg appearance-none"
                                    />
                                  </div>

                                  {/* PDF Page Mode & Specific Page Controls for Announcements */}
                                  {(ann.fileData.name.toLowerCase().endsWith('.pdf') || ann.fileData.type === 'application/pdf') && (
                                    <div className="border-t border-white/5 pt-2 space-y-2">
                                      <div className="flex items-center justify-between text-[10px]">
                                        <span className="font-extrabold text-slate-300">הצגת מסמך PDF:</span>
                                        <div className="flex border border-white/10 rounded overflow-hidden shrink-0">
                                          <button
                                            type="button"
                                            onClick={() => updateAnnouncementMultiple(index, { pdfPageMode: 'all' })}
                                            className={`px-2 py-0.5 text-[9px] font-black transition-all ${
                                              ann.pdfPageMode !== 'single' 
                                                ? 'bg-amber-500 text-slate-950 font-extrabold' 
                                                : 'bg-white/5 text-slate-300 hover:bg-white/10'
                                              }`}
                                          >
                                            כל המסמך בגלילה
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => updateAnnouncementMultiple(index, { pdfPageMode: 'single' })}
                                            className={`px-2 py-0.5 text-[9px] font-black transition-all border-r border-white/10 ${
                                              ann.pdfPageMode === 'single' 
                                                ? 'bg-amber-500 text-slate-950 font-extrabold' 
                                                : 'bg-white/5 text-slate-300 hover:bg-white/10'
                                              }`}
                                          >
                                            עמוד ספציפי 📄
                                          </button>
                                        </div>
                                      </div>

                                      {ann.pdfPageMode === 'single' && (
                                        <div className="flex items-center justify-between gap-1.5 bg-white/5 p-1.5 rounded-lg border border-white/5">
                                          <span className="text-[9px] font-extrabold text-slate-300">הצג עמוד מספר:</span>
                                          <input 
                                            type="number"
                                            min="1"
                                            value={ann.pdfSpecificPage || 1}
                                            onChange={(e) => updateAnnouncementMultiple(index, { pdfSpecificPage: Math.max(1, parseInt(e.target.value) || 1) })}
                                            className="w-16 bg-slate-900 border border-white/10 text-white px-2 py-0.5 rounded text-[10px] font-black text-center focus:outline-none focus:border-amber-400"
                                          />
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}

                            {!isFile && (
                              <div className="space-y-1.5 text-right">
                                <textarea 
                                  value={ann.content || ''}
                                  onChange={(e) => updateAnnouncement(index, 'content', e.target.value)}
                                  className="bg-white/5 border border-dashed border-white/5 p-1 text-slate-300 text-[10px] md:text-xs leading-relaxed font-semibold w-full focus:outline-none focus:border-amber-400 resize-none h-12 hover:bg-white/10 rounded"
                                  placeholder="תוכן ההודעה המלא..."
                                />

                                {/* Drag and drop upload for announcements */}
                                <div 
                                  onDragOver={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    e.currentTarget.classList.add('border-amber-400', 'bg-amber-500/10');
                                  }}
                                  onDragLeave={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    e.currentTarget.classList.remove('border-amber-400', 'bg-amber-500/10');
                                  }}
                                  onDrop={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    e.currentTarget.classList.remove('border-amber-400', 'bg-amber-500/10');
                                    const files = e.dataTransfer.files;
                                    if (files && files.length > 0) {
                                      handleAnnouncementFileUpload(index, ann.id, files[0]);
                                    }
                                  }}
                                  onClick={() => {
                                    document.getElementById(`file-input-ann-${ann.id}`)?.click();
                                  }}
                                  className="relative py-2 px-3 border border-dashed border-slate-600 hover:border-amber-400 hover:bg-white/5 rounded-xl text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-0.5 select-none"
                                >
                                  <input 
                                    id={`file-input-ann-${ann.id}`}
                                    type="file" 
                                    accept=".pdf,.doc,.docx,.ppt,.pptx,image/*"
                                    onChange={(e) => {
                                      const files = e.target.files;
                                      if (files && files.length > 0) {
                                        handleAnnouncementFileUpload(index, ann.id, files[0]);
                                      }
                                    }}
                                    className="hidden"
                                  />
                                  <span className="text-base">📁</span>
                                  <span className="text-[10px] font-black text-amber-200 leading-tight">
                                    העלה קובץ / גרור לכאן
                                  </span>
                                  <span className="text-[8px] text-slate-400 leading-none">
                                    PDF, תמונות, WORD, מצגות
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* BOTTOM ADD ANN */}
                <div className="p-2 bg-[#020b15] border-t border-[#ffd700]/10 text-center shrink-0">
                  <button 
                    onClick={addAnnouncement}
                    className="w-full py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-[#ffd700] rounded-xl border border-dashed border-[#ffd700]/30 text-xs font-black transition-all flex items-center justify-center gap-1"
                  >
                    <Plus size={14} />
                    <span>הוסף הודעה חדשה</span>
                  </button>
                </div>
              </div>
              )}

              {/* COLUMN 4: הודעות הכולל */}
              {allowedColumns.memorials && (
                <div className="flex flex-col bg-gradient-to-b from-[#fdfbf6] via-[#f7f2e5] to-[#ece3ca] border-[2px] border-dashed border-[#d4af37]/70 hover:border-[#d4af37] rounded-t-[3rem] lg:rounded-t-[4rem] rounded-b-[2rem] overflow-hidden shadow-2xl flex-1 justify-between text-stone-800 p-1.5 min-h-0 relative transition-all">
                <div className="flex flex-col flex-1 min-h-0 relative z-10">
                  <div className="pt-3 pb-2 text-center border-b border-stone-200/50 flex flex-col items-center shrink-0">
                    <span className="text-2xl mb-0.5 select-none">📜</span>
                    <h3 className="text-stone-900 font-serif font-black text-base lg:text-lg tracking-wide leading-none">
                      הודעות הכוללים
                    </h3>
                    <span className="text-[8.5px] bg-amber-700/15 text-amber-900 font-extrabold px-3.5 py-0.5 rounded-full mt-1.5 tracking-wider uppercase select-none">
                      לוח אירועים ועדכונים
                    </span>
                  </div>
                  
                  <div className="p-2 space-y-2.5 flex-1 overflow-y-auto custom-scrollbar min-h-0">
                    {(!formData.memorials || formData.memorials.length === 0) ? (
                      <div className="text-stone-500 text-center py-8 text-xs italic">אין אירועים רשומים. לחץ + למטה.</div>
                    ) : (
                      formData.memorials.map((mem, index) => {
                        const isFile = mem.type === 'file';
                        const isBirthday = mem.type === 'birthday';
                        const isMemorialType = mem.type === 'memorial';

                        // Format file size
                        const formatSize = (bytes?: number) => {
                          if (!bytes) return '';
                          if (bytes < 1024) return `${bytes} B`;
                          if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
                          return `${(bytes / 1048576).toFixed(1)} MB`;
                        };

                        // Detect file category for styling
                        const getFileStyle = () => {
                          const name = mem.fileData?.name?.toLowerCase() || '';
                          const type = mem.fileData?.type || '';
                          if (name.endsWith('.pdf')) return { color: 'text-rose-700 bg-rose-50 border-rose-200', label: 'PDF' };
                          if (name.endsWith('.doc') || name.endsWith('.docx')) return { color: 'text-blue-700 bg-blue-50 border-blue-200', label: 'WORD' };
                          if (name.endsWith('.ppt') || name.endsWith('.pptx')) return { color: 'text-orange-700 bg-orange-50 border-orange-200', label: 'POWERPOINT' };
                          if (type.startsWith('image/')) return { color: 'text-emerald-700 bg-emerald-50 border-emerald-200', label: 'תמונה' };
                          return { color: 'text-amber-700 bg-amber-50 border-amber-200', label: 'מדיה' };
                        };

                        const fileStyle = isFile ? getFileStyle() : null;
                        const uploadActive = fileUploadStatus[mem.id];

                        if (uploadActive) {
                          const getStageLabel = () => {
                            switch (uploadActive.stage) {
                              case 'reading': return 'סורק קובץ מקומי...';
                              case 'uploading': return `מעלה לשרת הקהילה... ${uploadActive.progress}%`;
                              case 'verifying': return 'מאמת תקינות קובץ ואבטחה...';
                              case 'success': return 'הקובץ הועלה ואומת בהצלחה! ✓';
                              default: return 'טוען...';
                            }
                          };

                          const isSuccess = uploadActive.stage === 'success';

                          return (
                            <div 
                              key={mem.id}
                              className={`p-4 rounded-2xl border transition-all duration-300 flex flex-col justify-between items-center text-center gap-3 ${
                                isSuccess 
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-950 shadow-sm' 
                                  : 'bg-amber-50/60 border-amber-200 text-stone-900'
                              }`}
                            >
                              <div className="flex flex-col items-center gap-2 w-full pt-1">
                                {isSuccess ? (
                                  <motion.div 
                                    initial={{ scale: 0 }}
                                    animate={{ scale: [0, 1.25, 1] }}
                                    className="bg-emerald-600 text-white rounded-full p-2 w-9 h-9 flex items-center justify-center text-base font-bold shadow"
                                  >
                                    ✓
                                  </motion.div>
                                ) : (
                                  <div className="w-7 h-7 rounded-full border-[3px] border-amber-600/30 border-t-amber-600 animate-spin"></div>
                                )}
                                
                                <div className="space-y-0.5">
                                  <span className="block font-serif font-black text-xs md:text-sm max-w-[200px] truncate" title={uploadActive.fileName}>
                                    {uploadActive.fileName}
                                  </span>
                                  <span className={`block text-[10px] font-black tracking-wide ${isSuccess ? 'text-emerald-800' : 'text-stone-500'}`}>
                                    {getStageLabel()}
                                  </span>
                                </div>
                              </div>

                              {/* Progress bar */}
                              <div className="w-full bg-stone-200/80 h-2 rounded-full overflow-hidden shadow-inner relative">
                                <motion.div 
                                  className={`h-full rounded-full ${isSuccess ? 'bg-emerald-600/90' : 'bg-amber-500'}`}
                                  animate={{ width: `${uploadActive.progress}%` }}
                                  transition={{ duration: 0.15 }}
                                />
                              </div>

                              {isSuccess ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFileUploadStatus(prev => {
                                      const updated = { ...prev };
                                      delete updated[mem.id];
                                      return updated;
                                    });
                                  }}
                                  className="mt-1 bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-1 rounded-xl font-black text-[10px] shadow-sm transition-all"
                                >
                                  אישור והמשך 🟢
                                </button>
                              ) : (
                                <span className="text-[9px] text-stone-400 font-bold">
                                  אנא המתן, משלים העלאה...
                                </span>
                              )}
                            </div>
                          );
                        }

                        return (
                          <div 
                            key={mem.id} 
                            className={`p-3 rounded-2xl border flex flex-col gap-2 transition-all ${
                              isFile 
                                ? 'bg-[#fffdf5] border-amber-300 shadow-sm' 
                                : isBirthday 
                                ? 'bg-amber-100/50 border-amber-200 text-amber-950 shadow-sm' 
                                : isMemorialType 
                                ? 'bg-stone-100/85 border-stone-200' 
                                : 'bg-white border-stone-200 text-stone-900 shadow-sm'
                            }`}
                          >
                            <div className="flex justify-between items-center select-none pb-1.5 border-b border-stone-100 gap-2">
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button 
                                  type="button" 
                                  onClick={() => removeMemorial(index)}
                                  className="text-red-600 hover:text-red-700 hover:bg-red-50 p-1 rounded-lg transition-all shrink-0"
                                  title="מחיקת אירוע"
                                >
                                  <Trash2 size={13} />
                                </button>
                                
                                <span className="text-[9px] font-black text-stone-600 bg-stone-100 px-2 py-0.5 rounded-full">
                                  {isFile ? 'קובץ מצולם' : 'בלוק טקסט'}
                                </span>
                              </div>

                              <div className="flex items-center gap-1 min-w-0 flex-1 justify-end">
                                <span className="text-[9px] font-bold text-stone-500 shrink-0">שיוך:</span>
                                <select
                                  value={mem.kollelHeaderType || 'none'}
                                  onChange={(e) => updateMemorial(index, 'kollelHeaderType', e.target.value)}
                                  className="bg-white/80 border border-stone-300 text-stone-900 text-[9px] py-0.5 px-1 rounded font-black outline-none cursor-pointer max-w-[124px] truncate"
                                >
                                  <option value="none">ללא כותרת ❌</option>
                                  <option value="default">מותאם אישית 📜</option>
                                  <option value="beer_naomi">כולל באר נעמי 📜</option>
                                  <option value="torat_hashem">כולל אור התורה 📜</option>
                                </select>
                              </div>
                            </div>

                            {isFile ? (
                              <div className="space-y-3 pt-1 select-none text-right">
                                {/* File details banner */}
                                <div className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${fileStyle?.color}`}>
                                  <div className="flex items-center gap-2 min-w-0">
                                    <div className="font-extrabold text-[9px] bg-white px-2 py-0.5 rounded shadow-sm border border-black/10 shrink-0">
                                      {fileStyle?.label}
                                    </div>
                                    <div className="min-w-0">
                                      <span className="block font-serif font-black text-xs truncate" title={mem.fileData?.name}>
                                        {mem.fileData?.name}
                                      </span>
                                      <span className="block text-[8px] opacity-80 leading-none mt-0.5">
                                        {formatSize(mem.fileData?.size)}
                                      </span>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      updateMemorialMultiple(index, { type: 'custom', fileData: undefined, name: '' });
                                    }}
                                    className="text-stone-500 hover:text-red-600 p-1 bg-white hover:bg-stone-100 rounded-lg transition-all shrink-0 shadow-sm"
                                    title="מחק קובץ"
                                  >
                                    <X size={12} />
                                  </button>
                                </div>

                                {/* Controls: Toggle visibility, Orientation, Scale */}
                                <div className="bg-stone-50 border border-stone-200/60 p-3 rounded-2xl space-y-3 text-stone-900 shadow-inner">
                                  {/* Toggle display */}
                                  <div className="flex items-center justify-between">
                                    <span className="text-xs font-black text-stone-700">הצג קובץ במסך הראשי:</span>
                                    <button 
                                      type="button"
                                      onClick={() => updateMemorial(index, 'hidden', !mem.hidden)}
                                      className={`px-3 py-1 rounded-xl text-xs font-black transition-all flex items-center gap-1 ${
                                        !mem.hidden 
                                          ? 'bg-emerald-600 text-white shadow-sm' 
                                          : 'bg-stone-200 text-stone-500'
                                      }`}
                                    >
                                      {!mem.hidden ? '👁️ מוצג כעת' : '🙈 מוסתר מהלוח'}
                                    </button>
                                  </div>

                                  {/* Rotation control for memorials */}
                                  <div className="flex items-center justify-between">
                                    <span className="text-xs font-black text-stone-700">סיבוב קובץ:</span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const currentRotation = mem.rotation || 0;
                                        const nextRotation = (currentRotation + 90) % 360;
                                        updateMemorial(index, 'rotation', nextRotation);
                                      }}
                                      className="px-3 py-1.5 text-xs font-black bg-amber-600 hover:bg-amber-500 text-white rounded-lg flex items-center gap-1 transition-all"
                                    >
                                      <span>🔄 סובב 90°</span>
                                      <span className="font-mono font-bold">({mem.rotation || 0}°)</span>
                                    </button>
                                  </div>

                                  {/* Orientation selection for memorials */}
                                  <div className="flex items-center justify-between border-t border-stone-200/60 pt-3">
                                    <span className="text-xs font-black text-stone-700">כיוון פריסת מסמך:</span>
                                    <div className="flex border border-stone-300 rounded-lg overflow-hidden shrink-0 bg-white">
                                      <button
                                        type="button"
                                        onClick={() => updateMemorial(index, 'orientation', 'portrait')}
                                        className={`px-2.5 py-1 text-[11px] font-black transition-all ${
                                          (mem.orientation || 'portrait') === 'portrait'
                                            ? 'bg-amber-600 text-white font-extrabold'
                                            : 'text-stone-600 hover:bg-stone-50'
                                        }`}
                                      >
                                        לאורך 📄
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => updateMemorial(index, 'orientation', 'landscape')}
                                        className={`px-2.5 py-1 text-[11px] font-black transition-all border-r border-stone-300 ${
                                          mem.orientation === 'landscape'
                                            ? 'bg-amber-600 text-white font-extrabold'
                                            : 'text-stone-600 hover:bg-stone-50'
                                        }`}
                                      >
                                        לרוחב 📺
                                      </button>
                                    </div>
                                  </div>

                                  {/* Scale adjuster slider for memorials */}
                                  <div className="flex flex-col gap-1 border-t border-stone-200/60 pt-3">
                                    <div className="flex items-center justify-between">
                                      <span className="text-xs font-black text-stone-700">רוחב כרטיס המודעה:</span>
                                      <span className="text-amber-700 font-extrabold font-mono text-xs">{mem.scale || 100}%</span>
                                    </div>
                                    <input 
                                      type="range"
                                      min="40"
                                      max="100"
                                      step="5"
                                      value={mem.scale || 100}
                                      onChange={(e) => updateMemorial(index, 'scale', parseInt(e.target.value))}
                                      className="w-full accent-amber-600 cursor-pointer h-1.5 bg-stone-200 rounded-lg appearance-none"
                                    />
                                  </div>

                                  {/* PDF page display options */}
                                  {mem.fileData && (mem.fileData.name.toLowerCase().endsWith('.pdf') || mem.fileData.type === 'application/pdf') && (
                                    <div className="border-t border-stone-200/60 pt-3 space-y-3">
                                      <div className="flex items-center justify-between">
                                        <span className="text-xs font-black text-stone-700">סוג הצגת מסמך PDF:</span>
                                        <div className="flex border border-stone-300 rounded-lg overflow-hidden shrink-0">
                                          <button
                                            type="button"
                                            onClick={() => updateMemorial(index, 'pdfPageMode', 'all')}
                                            className={`px-2.5 py-1 text-[11px] font-black transition-all ${
                                              mem.pdfPageMode !== 'single' 
                                                ? 'bg-amber-600 text-white font-extrabold' 
                                                : 'bg-white text-stone-600 hover:bg-stone-50'
                                            }`}
                                          >
                                            כל המסמך בגלילה
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => updateMemorial(index, 'pdfPageMode', 'single')}
                                            className={`px-2.5 py-1 text-[11px] font-black transition-all border-r border-stone-300 ${
                                              mem.pdfPageMode === 'single' 
                                                ? 'bg-amber-600 text-white font-extrabold' 
                                                : 'bg-white text-stone-600 hover:bg-stone-50'
                                            }`}
                                          >
                                            עמוד ספציפי 📄
                                          </button>
                                        </div>
                                      </div>

                                      {mem.pdfPageMode === 'single' && (
                                        <div className="flex items-center justify-between gap-2 bg-amber-500/5 border border-amber-500/10 p-2 rounded-xl">
                                          <span className="text-xs font-black text-stone-800">הצג עמוד מספר:</span>
                                          <input 
                                            type="number"
                                            min="1"
                                            value={mem.pdfSpecificPage || 1}
                                            onChange={(e) => updateMemorial(index, 'pdfSpecificPage', Math.max(1, parseInt(e.target.value) || 1))}
                                            className="w-20 bg-white border border-stone-300 text-stone-900 px-2.5 py-1 rounded-lg text-xs font-bold text-center focus:outline-none focus:border-amber-600"
                                          />
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-1.5 text-right">
                                <textarea 
                                  value={mem.name}
                                  onChange={(e) => updateMemorial(index, 'name', e.target.value)}
                                  className="bg-stone-50 border border-stone-200 font-serif font-black text-xs lg:text-sm focus:outline-none focus:border-amber-700 focus:bg-white w-full p-2 rounded-xl h-16 resize-none custom-scrollbar"
                                  placeholder="הקלד כאן הודעה חופשית או טקסט שיוצג..."
                                />
                                <div className="flex items-center gap-1.5">
                                  <input 
                                    type="text"
                                    value={mem.date}
                                    onChange={(e) => updateMemorial(index, 'date', e.target.value)}
                                    className="bg-white font-serif text-[10px] md:text-xs font-black border border-stone-200 p-1.5 rounded-lg w-full text-right focus:outline-none focus:border-amber-700"
                                    placeholder="תאריך עברי (למשל: כ&quot;ט באייר)"
                                  />
                                </div>
                              </div>
                            )}

                            {!isFile && (
                              <div 
                                onDragOver={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  e.currentTarget.classList.add('border-amber-500', 'bg-amber-50/50');
                                }}
                                onDragLeave={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  e.currentTarget.classList.remove('border-amber-500', 'bg-amber-50/50');
                                }}
                                onDrop={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  e.currentTarget.classList.remove('border-amber-500', 'bg-amber-50/50');
                                  const files = e.dataTransfer.files;
                                  if (files && files.length > 0) {
                                    handleFileUploadWithSimulation(index, mem.id, files[0]);
                                  }
                                }}
                                onClick={() => {
                                  document.getElementById(`file-input-${mem.id}`)?.click();
                                }}
                                className="relative py-3 px-4 border-2 border-dashed border-stone-300 hover:border-amber-600 hover:bg-amber-50/30 rounded-2xl text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-1.5 select-none"
                              >
                                <input 
                                  id={`file-input-${mem.id}`}
                                  type="file" 
                                  accept=".pdf,.doc,.docx,.ppt,.pptx,image/*"
                                  onChange={(e) => {
                                    const files = e.target.files;
                                    if (files && files.length > 0) {
                                      handleFileUploadWithSimulation(index, mem.id, files[0]);
                                    }
                                  }}
                                  className="hidden"
                                />
                                <span className="text-xl">📁</span>
                                <span className="text-[11px] font-black text-amber-800 leading-tight">
                                  גרור קובץ לכאן או לחץ להעלאה
                                </span>
                                <span className="text-[9px] text-stone-400 font-bold leading-none">
                                  תומך ב- PDF, WORD, POWERPOINT, ותמונות
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* BOTTOM ADD MEMORIAL */}
                <div className="p-2 bg-[#f4ebd4]/80 border-t border-stone-200 text-center shrink-0">
                  <button 
                    type="button"
                    onClick={addMemorial}
                    className="w-full py-1.5 bg-amber-700/10 hover:bg-amber-700/20 text-amber-900 rounded-xl border border-dashed border-amber-900/30 text-xs font-black transition-all flex items-center justify-center gap-1"
                  >
                    <Plus size={14} />
                    <span>הוסף אירוע/הודעה</span>
                  </button>
                </div>
              </div>
              )}

            </div>

          </div>
        </div>

      </div>

      {/* 3. ADDITIONAL DETAILS DIALOG POPUP MODAL (Styles, Logo, Coordinates, Security PIN) */}
      <AnimatePresence>
        {showStylesModal && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-md z-50 flex items-center justify-center p-4" dir="rtl">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 30 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 30 }}
              className="bg-[#0b1322] border border-[#ffd700]/30 rounded-3xl p-6 md:p-8 max-w-2xl w-full shadow-3xl text-white max-h-[92vh] overflow-y-auto custom-scrollbar"
            >
              <div className="flex justify-between items-center pb-4 border-b border-white/10 mb-6">
                <div className="flex items-center gap-2">
                  {currentUser?.role === 'local' ? <Lock className="text-[#ffd700]" /> : <Palette className="text-[#ffd700]" />}
                  <h2 className="text-xl font-bold font-serif text-[#ffd700]">
                    {currentUser?.role === 'local' ? 'מפתח אבטחה ושינוי סיסמה עצמית' : 'הגדרות עיצוב, קואורדינטות ואבטחת משתמשים'}
                  </h2>
                </div>
                <button 
                  onClick={() => setShowStylesModal(false)}
                  className="p-1 hover:bg-white/10 rounded-lg text-slate-300 transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              {currentUser?.role === 'local' ? (
                /* Self change password form */
                <form onSubmit={handleLocalPasswordChange} className="space-y-4">
                  <div className="bg-white/5 p-4 rounded-xl border border-white/5 space-y-4 text-right">
                    <p className="text-xs text-amber-200 font-bold mb-2">שלום {currentUser?.username}, כאן תוכל לעדכן את סיסמת הגישה האישית שלך באופן מאובטח.</p>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[10px] text-slate-400 font-bold mb-1">סיסמה חדשה (New Password)</label>
                        <input 
                          type="password" 
                          value={localNewPassword}
                          onChange={(e) => setLocalNewPassword(e.target.value)}
                          className="w-full bg-slate-900 border border-white/10 rounded-lg text-xs p-2.5 text-white font-mono"
                          placeholder="הקלד סיסמה חדשה"
                          dir="ltr"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400 font-bold mb-1">אימות סיסמה (Confirm Password)</label>
                        <input 
                          type="password" 
                          value={localConfirmPassword}
                          onChange={(e) => setLocalConfirmPassword(e.target.value)}
                          className="w-full bg-slate-900 border border-white/10 rounded-lg text-xs p-2.5 text-white font-mono"
                          placeholder="הקלד שוב לאימות"
                          dir="ltr"
                        />
                      </div>
                    </div>

                    {localPassError && (
                      <p className="text-xs font-bold text-red-400 mt-2 bg-red-500/10 p-2.5 border border-red-500/20 rounded-lg">{localPassError}</p>
                    )}
                    {localPassSuccess && (
                      <p className="text-xs font-bold text-emerald-400 mt-2 bg-emerald-500/10 p-2.5 border border-emerald-500/20 rounded-lg">{localPassSuccess}</p>
                    )}
                  </div>

                  <div className="mt-6 flex gap-3 pt-4 border-t border-white/10">
                    <button
                      type="submit"
                      className="flex-1 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 py-3 rounded-xl font-black text-xs md:text-sm tracking-wider uppercase flex items-center justify-center gap-1.5 shadow-lg transition-transform active:scale-95"
                    >
                      <CheckCircle2 size={14} />
                      <span>עדכן סיסמה אישית</span>
                    </button>
                  </div>
                </form>
              ) : (
                /* Admin settings tabs */
                <div className="space-y-6">
                  {/* Tabs Header inside the modal */}
                  <div className="flex bg-[#051121] rounded-xl p-1 border border-white/5 text-xs font-bold mb-4">
                    <button 
                      type="button"
                      onClick={() => setModalTab('system')}
                      className={`flex-1 py-2 sm:py-2.5 rounded-lg transition-all flex items-center justify-center gap-1.5 ${modalTab === 'system' ? 'bg-[#ffd700] text-slate-950 shadow font-black' : 'text-slate-300 hover:text-white'}`}
                    >
                      <Palette size={14} />
                      <span>הגדרות עיצוב ומערכת</span>
                    </button>
                    <button 
                      type="button"
                      onClick={() => setModalTab('users')}
                      className={`flex-1 py-2 sm:py-2.5 rounded-lg transition-all flex items-center justify-center gap-1.5 ${modalTab === 'users' ? 'bg-[#ffd700] text-slate-950 shadow font-black' : 'text-slate-300 hover:text-white'}`}
                    >
                      <Users size={14} />
                      <span>👥 ניהול משתמשים והרשאות</span>
                    </button>
                  </div>

                  {modalTab === 'system' ? (
                    <div className="space-y-5">
                      {/* Visual Theme Colors Customizer */}
                      <div>
                        <h3 className="text-[#ffd700] text-xs font-black uppercase tracking-wider mb-2">🎨 צבעים ועיצוב הריבועים</h3>
                        <div className="grid grid-cols-2 gap-4 bg-white/5 p-4 rounded-xl border border-white/5">
                          <div>
                            <label className="block text-[10px] text-slate-400 font-bold mb-1">צבע נושא ראשי (Primary)</label>
                            <div className="flex gap-2">
                              <input 
                                type="color" 
                                name="themeColor"
                                value={formData.themeColor}
                                onChange={handleChange}
                                className="h-10 w-16 p-1 bg-slate-900 border border-white/10 rounded-lg cursor-pointer outline-none"
                              />
                              <input 
                                type="text" 
                                name="themeColor"
                                value={formData.themeColor}
                                onChange={handleChange}
                                className="flex-1 bg-slate-900 border border-white/10 rounded-lg text-xs p-2 text-white font-mono uppercase"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[10px] text-slate-400 font-bold mb-1">צבע רקע ריבועים</label>
                            <div className="flex gap-2">
                              <input 
                                type="color" 
                                name="cardBackgroundColor"
                                value={formData.cardBackgroundColor}
                                onChange={handleChange}
                                className="h-10 w-16 p-1 bg-slate-900 border border-white/10 rounded-lg cursor-pointer outline-none"
                              />
                              <input 
                                type="text" 
                                name="cardBackgroundColor"
                                value={formData.cardBackgroundColor}
                                onChange={handleChange}
                                className="flex-1 bg-slate-900 border border-white/10 rounded-lg text-xs p-2 text-white font-mono uppercase"
                              />
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Database & Local Mode settings */}
                      <div>
                        <h3 className="text-[#ffd700] text-xs font-black uppercase tracking-wider mb-2">💾 סוג עבודה ומסד נתונים (לוקאלי / ענן)</h3>
                        <div className="bg-white/5 p-4 rounded-xl border border-white/5 space-y-3">
                          <div className="flex items-center justify-between">
                            <div className="text-right">
                              <span className="block text-xs font-bold text-white">הפעל מצב מקומי מאובטח (עבודה 100% לוקאלית)</span>
                              <span className="block text-[9px] text-slate-400">מאחסן את הנתונים בדפדפן המקומי בלבד, מונע סנכרון עם ענן, אינו דורש אינטרנט ומנטרל כל צורך בשרתים או שירותי צד שלישי</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setFormData(prev => ({ ...prev, localDatabaseOnly: !prev.localDatabaseOnly }))}
                              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                                formData.localDatabaseOnly ? 'bg-emerald-500' : 'bg-slate-700'
                              }`}
                              style={{ backgroundColor: formData.localDatabaseOnly ? '#10b981' : '#475569' }}
                            >
                              <span
                                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-slate-950 shadow ring-0 transition duration-200 ease-in-out ${
                                  formData.localDatabaseOnly ? '-translate-x-5' : 'translate-x-0'
                                }`}
                              />
                            </button>
                          </div>
                          
                          <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-emerald-300 text-[10px] space-y-1 text-right">
                            <p className="font-bold flex items-center justify-end gap-1">
                              <span>אין צורך בבינה מלאכותית או שרתי צד ג' ובכל מחושב לוקאלית לחלוטין! ⚙️</span>
                            </p>
                            <p className="leading-normal opacity-80">
                              כל זמני התפילה והתאריכים העבריים מחושבים באמצעות נוסחאות אסטרונומיות מתמטיות ישירות על המכשיר שלך ללא כל תלות בשרתים או אינטרנט.
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Zmanim Location & Coordinates */}
                      <div>
                        <h3 className="text-[#ffd700] text-xs font-black uppercase tracking-wider mb-2">🌍 מיקום וקואורדינטות (לקביעת זמני הלכה מדויקים)</h3>
                        <div className="bg-white/5 p-4 rounded-xl border border-white/5 space-y-3.5">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="block text-[10px] text-slate-400 font-bold mb-1">עיר/כתובת תצוגה</label>
                              <input 
                                type="text" 
                                name="city"
                                value="מודיעין עילית"
                                disabled={true}
                                className="w-full bg-slate-900/50 border border-white/10 rounded-lg text-xs p-2.5 text-slate-400 font-bold cursor-not-allowed cursor-not-allowed opacity-80"
                                placeholder="מודיעין עילית"
                              />
                            </div>

                            <div>
                              <label className="block text-[10px] text-slate-400 font-bold mb-1">קו רוחב (Latitude)</label>
                              <input 
                                type="number"
                                step="0.000001"
                                name="latitude"
                                value={formData.latitude}
                                onChange={(e) => setFormData(prev => ({ ...prev, latitude: parseFloat(e.target.value) || 31.9333 }))}
                                className="w-full bg-slate-900 border border-white/10 rounded-lg text-xs p-2.5 text-white font-mono"
                                placeholder="31.9333"
                              />
                            </div>

                            <div>
                              <label className="block text-[10px] text-slate-400 font-bold mb-1">קו אורך (Longitude)</label>
                              <input 
                                type="number"
                                step="0.000001"
                                name="longitude"
                                value={formData.longitude}
                                onChange={(e) => setFormData(prev => ({ ...prev, longitude: parseFloat(e.target.value) || 35.0441 }))}
                                className="w-full bg-slate-900 border border-white/10 rounded-lg text-xs p-2.5 text-white font-mono"
                                placeholder="35.0441"
                              />
                            </div>
                          </div>
                          <p className="text-[10px] text-slate-400 leading-none">קואורדינטות ברירת מחדל: מודיעין עילית (31.9333, 35.0441).</p>
                        </div>
                      </div>

                      {/* Secure PIN for administrative protection */}
                      <div>
                        <h3 className="text-[#ffd700] text-xs font-black uppercase tracking-wider mb-2">🔐 אבטחה, גיבוי ונעילת הניהול (PIN, סיסמה, דפוס וביומטרי)</h3>
                        <div className="bg-white/5 p-4 rounded-xl border border-white/5 space-y-4">
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div>
                              <label className="block text-[10px] text-slate-400 font-bold mb-1">קוד דיגיטלי מהיר (PIN)</label>
                              <input 
                                type="password" 
                                name="adminPin"
                                value={formData.adminPin || ''}
                                onChange={handleChange}
                                className="w-full bg-slate-900 border border-white/10 rounded-lg text-xs p-2.5 text-white font-mono tracking-widest text-left"
                                placeholder="קוד מספרי (למשל: 1234)"
                                dir="ltr"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-400 font-bold mb-1">שם משתמש מנהל (Username)</label>
                              <input 
                                type="text" 
                                name="adminUsername"
                                value={formData.adminUsername || ''}
                                onChange={(e) => setFormData(p => ({ ...p, adminUsername: e.target.value }))}
                                className="w-full bg-slate-900 border border-white/10 rounded-lg text-xs p-2.5 text-white font-sans"
                                placeholder="שם משתמש (למשל: admin)"
                                dir="ltr"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-400 font-bold mb-1">סיסמת מנהל חזקה (Password)</label>
                              <input 
                                type="text" 
                                name="adminPassword"
                                value={formData.adminPassword || ''}
                                onChange={(e) => setFormData(p => ({ ...p, adminPassword: e.target.value }))}
                                className="w-full bg-slate-900 border border-white/10 rounded-lg text-xs p-2.5 text-white font-mono"
                                placeholder="סיסמה טקסטואלית (למשל: admin)"
                                dir="ltr"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-white/5">
                            <PatternBuilder 
                              value={formData.adminPattern || ''}
                              onChange={(val) => setFormData(p => ({ ...p, adminPattern: val }))}
                            />

                            <div className="flex flex-col justify-between space-y-3">
                              <div>
                                <label className="block text-[10px] text-slate-400 font-bold mb-1">סמל בית הכנסת (URL)</label>
                                <input 
                                  type="text" 
                                  name="logoUrl"
                                  value={formData.logoUrl || ''}
                                  onChange={handleChange}
                                  className="w-full bg-slate-900 border border-white/10 rounded-lg text-xs p-2.5 text-white"
                                  placeholder="https://example.com/logo.png"
                                />
                              </div>

                              <div className="bg-slate-900/40 p-3 rounded-lg border border-white/5 space-y-3">
                                <label className="flex items-center gap-2 cursor-pointer select-none">
                                  <input 
                                    type="checkbox" 
                                    checked={!!formData.adminBiometricEnabled}
                                    onChange={(e) => setFormData(p => ({ ...p, adminBiometricEnabled: e.target.checked }))}
                                    className="w-4 h-4 bg-slate-900 border border-white/10 text-amber-500 focus:ring-amber-500 rounded"
                                  />
                                  <div className="text-right">
                                    <span className="block text-xs text-white font-bold">הפעל זיהוי ביומטרי (טביעת אצבע / עין)</span>
                                    <span className="block text-[9px] text-slate-400">מאפשר התחברות מהירה באמצעות סורק ביומטרי מובנה או הדמיית לייזר חדשנית של טביעת אצבע וסריקת רשתית העין</span>
                                  </div>
                                </label>

                                {formData.adminBiometricEnabled && (
                                  <div className="mt-2.5 pt-2.5 border-t border-white/5 space-y-1.5 text-right">
                                    <div className="flex items-center justify-between text-[11px] font-bold">
                                      <span className="text-slate-400">חומרה במכשיר הנוכחי:</span>
                                      {isDeviceBiometricSupported ? (
                                        <span className="text-emerald-400 font-extrabold px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/20 text-[9px]">נתמך לחלוטין ✓</span>
                                      ) : (
                                        <span className="text-stone-400 font-extrabold px-2 py-0.5 rounded bg-stone-500/10 border border-stone-500/20 text-[9px] select-none opacity-60">חומרה לא זוהתה 🚫</span>
                                      )}
                                    </div>
                                    {!isDeviceBiometricSupported && (
                                      <p className="text-[8.5px] text-stone-400 leading-normal">
                                        הדפדפן או המערכת במכשיר זה אינם מדווחים על סורק ביומטרי פיזי זמין. פנל ההתחברות יציג אופציית זיהוי זו כמנוטרלת (באפור) בהתאם לתנאי המכשיר.
                                      </p>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Additional UI details (Logo, Backdrops, Scales) */}
                      <div>
                        <h3 className="text-[#ffd700] text-xs font-black uppercase tracking-wider mb-2">🖥️ התאמה ויזואלית של לוח בית הכנסת והמבנה</h3>
                        <div className="bg-white/5 p-4 rounded-xl border border-white/5 gap-4 grid grid-cols-1 md:grid-cols-2">
                          
                          {/* Building Banner Image Direct Upload & Configuration */}
                          <div className="md:col-span-2 bg-gradient-to-b from-slate-900/90 to-slate-950/90 p-4 rounded-2xl border-2 border-amber-500/30 space-y-3.5 shadow-xl">
                            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-1.5 border-b border-amber-500/20 pb-2">
                              <div>
                                <h4 className="text-sm text-amber-300 font-serif font-black flex items-center gap-2">
                                  <span>🏛️</span>
                                  <span>העלאה ישירה של תמונת בית הכנסת / באנר עליון</span>
                                </h4>
                                <p className="text-[11px] text-slate-400 font-normal">
                                  העלה ישירות קובץ תמונה מלא מהמחשב — התמונה תישמר ותיכנס אוטומטית למבנה לוח בית הכנסת
                                </p>
                              </div>
                              {formData.buildingImageUrl && (
                                <span className="bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-bold px-2.5 py-0.5 rounded-full shrink-0">
                                  {formData.buildingImageUrl.startsWith('data:') ? '⚡ תמונה שהועלתה ישירות' : '🌐 תמונה מקושרת'}
                                </span>
                              )}
                            </div>

                            {/* Direct Drag & Drop / File Upload Box */}
                            <div 
                              onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                              onDrop={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                const file = e.dataTransfer.files?.[0];
                                if (file) handleSynagogueBannerUpload(file);
                              }}
                              onClick={() => {
                                document.getElementById('synagogue-banner-input')?.click();
                              }}
                              className="border-2 border-dashed border-amber-400/40 hover:border-amber-400 bg-amber-500/5 hover:bg-amber-500/10 transition-all rounded-xl p-4 md:p-5 flex flex-col items-center justify-center text-center cursor-pointer group select-none"
                            >
                              <input 
                                type="file" 
                                accept="image/*"
                                id="synagogue-banner-input"
                                className="hidden" 
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) handleSynagogueBannerUpload(file);
                                }}
                              />
                              
                              <div className="w-12 h-12 rounded-full bg-amber-500/20 text-[#ffd700] flex items-center justify-center text-2xl mb-2 group-hover:scale-110 group-hover:bg-amber-500/30 transition-all">
                                📷
                              </div>
                              <span className="text-xs md:text-sm font-black text-amber-200 group-hover:text-amber-100">
                                לחץ כאן לבחירת תמונת בית הכנסת מהמחשב או גרור קובץ לכאן
                              </span>
                              <span className="text-[10px] text-slate-400 mt-1 font-sans">
                                תומך בקבצי תמונה (JPG, PNG, WEBP) באיכות מלאה עם דחיסה וטעינה מהירה
                              </span>

                              {bannerUploadStatus.stage === 'reading' && (
                                <div className="mt-3 text-xs text-amber-300 font-bold animate-pulse flex items-center gap-1.5 bg-amber-500/20 px-3 py-1 rounded-lg">
                                  <span>⏳</span>
                                  <span>מעבד ודוחס את תמונת בית הכנסת... אנא המתן</span>
                                </div>
                              )}

                              {bannerUploadStatus.errorText && (
                                <div className="mt-3 text-xs text-red-400 font-bold flex items-center gap-1.5 bg-red-500/10 border border-red-500/30 px-3 py-1 rounded-lg">
                                  <span>⚠️</span>
                                  <span>{bannerUploadStatus.errorText}</span>
                                </div>
                              )}

                              {bannerUploadStatus.stage === 'success' && (
                                <div className="mt-3 text-xs text-emerald-400 font-bold flex items-center gap-1.5 bg-emerald-500/10 border border-emerald-500/30 px-3 py-1 rounded-lg">
                                  <span>✅</span>
                                  <span>התמונה הועלתה בהצלחה ({bannerUploadStatus.fileName}{bannerUploadStatus.fileSize ? ` · ${(bannerUploadStatus.fileSize / 1024).toFixed(1)} KB` : ''})</span>
                                </div>
                              )}
                            </div>

                            {/* Active Image Preview & Actions */}
                            {formData.buildingImageUrl && (
                              <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="text-[11px] font-bold text-slate-300">תצוגה מקדימה פעילה בלוח:</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setFormData(prev => ({ ...prev, buildingImageUrl: '/synagogue_banner.jpg' }));
                                      setBannerUploadStatus({ stage: 'idle' });
                                    }}
                                    className="text-[10px] text-red-400 hover:text-red-300 font-bold underline"
                                  >
                                    אפס לתמונת ברירת מחדל
                                  </button>
                                </div>

                                <div className="h-32 md:h-36 rounded-xl overflow-hidden border border-amber-500/40 relative shadow-inner">
                                  <img 
                                    src={formData.buildingImageUrl} 
                                    alt="תצוגת בית הכנסת" 
                                    className="w-full h-full object-cover object-center"
                                    onError={(e) => {
                                      (e.target as HTMLImageElement).src = '/synagogue_banner.jpg';
                                    }}
                                  />
                                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent flex items-end justify-between p-2.5">
                                    <span className="text-[10px] text-amber-300 font-mono font-bold truncate max-w-[70%]">
                                      {formData.buildingImageUrl.startsWith('data:') 
                                        ? 'תמונה הועלתה ישירות (נשמרת במבנה הלוח)' 
                                        : formData.buildingImageUrl}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => document.getElementById('synagogue-banner-input')?.click()}
                                      className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[10px] rounded-lg shadow active:scale-95 transition-all"
                                    >
                                      החלף תמונה
                                    </button>
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Quick Built-in Presets */}
                            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/5">
                              <span className="text-[10px] text-slate-400 font-semibold">תמונות מאגר מובנות:</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setFormData(prev => ({ ...prev, buildingImageUrl: '/synagogue_banner.jpg' }));
                                  setBannerUploadStatus({ stage: 'idle' });
                                }}
                                className="px-2.5 py-1 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-amber-400/40 rounded-lg text-[10px] text-amber-200 font-bold transition-all"
                              >
                                🌅 באנר פנורמי מקורי (/synagogue_banner.jpg)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setFormData(prev => ({ ...prev, buildingImageUrl: '/synagogue_building.jpg' }));
                                  setBannerUploadStatus({ stage: 'idle' });
                                }}
                                className="px-2.5 py-1 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-amber-400/40 rounded-lg text-[10px] text-amber-200 font-bold transition-all"
                              >
                                🏛️ חזית הבניין המלאה (/synagogue_building.jpg)
                              </button>
                            </div>
                          </div>

                          {/* Header Supertitle */}
                          <div>
                            <label className="block text-[10px] text-slate-400 font-bold mb-1">כותרת עליונה מעל שם בית הכנסת</label>
                            <input 
                              type="text" 
                              name="headerSuperTitle"
                              value={formData.headerSuperTitle || ''}
                              onChange={handleChange}
                              className="w-full bg-slate-900 border border-white/10 rounded-lg text-xs p-2.5 text-white"
                              placeholder="מודיעין עילית"
                            />
                          </div>

                          {/* Clock Header */}
                          <div>
                            <label className="block text-[10px] text-slate-400 font-bold mb-1">כותרת שעון עליון</label>
                            <input 
                              type="text" 
                              name="clockHeaderTitle"
                              value={formData.clockHeaderTitle || ''}
                              onChange={handleChange}
                              className="w-full bg-slate-900 border border-white/10 rounded-lg text-xs p-2.5 text-white"
                              placeholder="הלכות השכם יום"
                            />
                          </div>

                          <div>
                            <label className="block text-[10px] text-slate-400 font-bold mb-1">תמונת רקע של דף הברוכים הבאים (URL)</label>
                            <input 
                              type="text" 
                              name="welcomeImageUrl"
                              value={formData.welcomeImageUrl || ''}
                              onChange={handleChange}
                              className="w-full bg-slate-900 border border-white/10 rounded-lg text-xs p-2.5 text-white"
                              placeholder="/synagogue_building.jpg"
                            />
                          </div>

                          <div>
                            <label className="block text-[10px] text-slate-400 font-bold mb-1">גודל ריבועים ברירת מחדש</label>
                            <select 
                              name="cardSize"
                              value={formData.cardSize}
                              onChange={handleChange}
                              className="w-full bg-slate-900 border border-white/10 rounded-lg text-xs p-2.5 text-white font-bold h-10"
                            >
                              <option value="small">קטן (אידיאלי לעמודות מלאות)</option>
                              <option value="medium">בינוני</option>
                              <option value="large">גדול</option>
                            </select>
                          </div>

                          <div className="col-span-2 grid grid-cols-2 gap-3 pt-2">
                            <div>
                              <label className="block text-[10px] text-slate-400 font-bold mb-1">דרגת שקיפות של תמונת רקע ({formData.welcomeImageOpacity || 0.15})</label>
                              <input 
                                type="range"
                                min="0"
                                max="1"
                                step="0.05"
                                name="welcomeImageOpacity"
                                value={formData.welcomeImageOpacity || 0.15}
                                onChange={(e) => setFormData(prev => ({ ...prev, welcomeImageOpacity: parseFloat(e.target.value) }))}
                                className="w-full"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-400 font-bold mb-1">קנה מידה של התמונה ({formData.welcomeImageScale || 1})</label>
                              <input 
                                type="range"
                                min="0.5"
                                max="3"
                                step="0.1"
                                name="welcomeImageScale"
                                value={formData.welcomeImageScale || 1}
                                onChange={(e) => setFormData(prev => ({ ...prev, welcomeImageScale: parseFloat(e.target.value) }))}
                                className="w-full"
                              />
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Scroll settings */}
                      <div>
                        <h3 className="text-[#ffd700] text-xs font-black uppercase tracking-wider mb-2">📜 הגדרות גלילה ואינטראקטיביות</h3>
                        <div className="bg-white/5 p-4 rounded-xl border border-white/5 flex items-center justify-between">
                          <div>
                            <h4 className="text-xs font-black text-white">אפשר גלילה אוטומטית במסך הראשי</h4>
                            <p className="text-[10px] text-slate-400">כאשר כבוי, העמודות נשארות נייחות וניתנות לגלילה ידנית חופשית</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setFormData(prev => ({ ...prev, enableAutoScroll: !(prev.enableAutoScroll !== false) }))}
                            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                              formData.enableAutoScroll !== false ? 'bg-amber-500' : 'bg-slate-700'
                            }`}
                          >
                            <span
                              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-slate-950 shadow ring-0 transition duration-200 ease-in-out ${
                                formData.enableAutoScroll !== false ? '-translate-x-5' : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>
                      </div>

                      {/* Fullscreen Kiosk Mode Section */}
                      <div>
                        <h3 className="text-[#ffd700] text-xs font-black uppercase tracking-wider mb-2">🖥️ מצב קיוסק - הצגת פוסטר / קובץ במסך מלא</h3>
                        <div className="bg-white/5 p-4 rounded-xl border border-white/5 space-y-4">
                          <div className="flex items-center justify-between">
                            <div>
                              <h4 className="text-xs font-black text-white">הפעל מעברון קיוסק במסך מלא</h4>
                              <p className="text-[10px] text-slate-400">מציג קובץ (תמונה, וורד, PDF, מצגת) במחזוריות מעל כל המסך</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setFormData(prev => ({ ...prev, enableKioskOverlay: !prev.enableKioskOverlay }))}
                              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                                formData.enableKioskOverlay ? 'bg-amber-500' : 'bg-slate-700'
                              }`}
                            >
                              <span
                                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-slate-950 shadow ring-0 transition duration-200 ease-in-out ${
                                  formData.enableKioskOverlay ? '-translate-x-5' : 'translate-x-0'
                                }`}
                              />
                            </button>
                          </div>

                          {formData.enableKioskOverlay && (
                            <div className="space-y-4 pt-2 border-t border-white/5">
                              {/* File Uploader */}
                              <div>
                                <label className="block text-[10px] text-slate-400 font-bold mb-1">העלה קובץ קיוסק (תמונה/וורד/PDF/מצגת)</label>
                                <div 
                                  onDragOver={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    e.currentTarget.classList.add('border-amber-500', 'bg-amber-500/10');
                                  }}
                                  onDragLeave={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    e.currentTarget.classList.remove('border-amber-500', 'bg-amber-500/10');
                                  }}
                                  onDrop={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    e.currentTarget.classList.remove('border-amber-500', 'bg-amber-500/10');
                                    const files = e.dataTransfer.files;
                                    if (files && files.length > 0) {
                                      handleKioskFileUpload(files[0]);
                                    }
                                  }}
                                  onClick={() => {
                                    document.getElementById('kiosk-file-input')?.click();
                                  }}
                                  className="flex items-center gap-3 bg-white/5 p-3 rounded-lg border border-dashed border-white/10 hover:border-amber-500 hover:bg-white/10 transition-all cursor-pointer select-none"
                                >
                                  <input 
                                    type="file" 
                                    accept=".jpg,.jpeg,.png,.pdf,.docx,.doc,.ppt,.pptx"
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      if (file) handleKioskFileUpload(file);
                                    }}
                                    className="hidden" 
                                    id="kiosk-file-input"
                                  />
                                  <div className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-[10px] px-3 py-1.5 rounded transition-colors shrink-0">
                                    בחר קובץ
                                  </div>
                                  <div className="flex-1 min-w-0" onClick={(e) => e.stopPropagation()}>
                                    {formData.kioskFile ? (
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-[10px] text-white font-mono truncate" dir="ltr">
                                          {formData.kioskFile.name} ({(formData.kioskFile.size / 1024).toFixed(1)} KB)
                                        </span>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setFormData(prev => ({ ...prev, kioskFile: null }));
                                          }}
                                          className="text-red-400 hover:text-red-500 text-[9px] font-bold shrink-0"
                                        >
                                          הסר קובץ
                                        </button>
                                      </div>
                                    ) : (
                                      <span className="text-[10px] text-slate-400 italic">גרור לכאן קובץ או לחץ לבחירה</span>
                                    )}
                                  </div>
                                </div>
                                {kioskUploadStatus.stage === 'reading' && (
                                  <div className="text-[9px] text-amber-300 font-bold mt-1">טוען קובץ... ⌛</div>
                                )}
                                {kioskUploadStatus.errorText && (
                                  <div className="text-[9px] text-red-400 font-bold mt-1">{kioskUploadStatus.errorText}</div>
                                )}
                              </div>

                              {/* Configurations */}
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div>
                                  <label className="block text-[10px] text-slate-400 font-bold mb-1">משך זמן תצוגה (שניות)</label>
                                  <input 
                                    type="number"
                                    min={5}
                                    value={formData.kioskDuration || 15}
                                    onChange={(e) => setFormData(prev => ({ ...prev, kioskDuration: parseInt(e.target.value) || 15 }))}
                                    className="bg-slate-900 border border-white/5 text-white font-mono font-bold text-xs rounded p-1.5 w-full"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] text-slate-400 font-bold mb-1">תדירות הופעה (בשניות)</label>
                                  <input 
                                    type="number"
                                    min={10}
                                    value={formData.kioskInterval || 60}
                                    onChange={(e) => setFormData(prev => ({ ...prev, kioskInterval: parseInt(e.target.value) || 60 }))}
                                    className="bg-slate-900 border border-white/5 text-white font-mono font-bold text-xs rounded p-1.5 w-full"
                                  />
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Shabbat Clock Section */}
                      <div>
                        <h3 className="text-[#ffd700] text-xs font-black uppercase tracking-wider mb-2">🕰️ שעון שבת - כיבוי אוטומטי של המסך</h3>
                        <div className="bg-white/5 p-4 rounded-xl border border-white/5 space-y-4">
                          <div className="flex items-center justify-between">
                            <div>
                              <h4 className="text-xs font-black text-white">הפעל מצב שעון שבת</h4>
                              <p className="text-[10px] text-slate-400">מאפשר הגדרת ימים ושעות קבועים בהם המסך ייכבה לחלוטין לחיסכון בחשמל ושמירת קדושה</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setFormData(prev => ({ ...prev, enableShabbatClock: !prev.enableShabbatClock }))}
                              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                                formData.enableShabbatClock ? 'bg-amber-500' : 'bg-slate-700'
                              }`}
                            >
                              <span
                                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-slate-950 shadow ring-0 transition duration-200 ease-in-out ${
                                  formData.enableShabbatClock ? '-translate-x-5' : 'translate-x-0'
                                }`}
                              />
                            </button>
                          </div>

                          {formData.enableShabbatClock && (
                            <div className="space-y-4 pt-3 border-t border-white/5">
                              {/* Create Clock Event Form */}
                              <div className="bg-white/5 p-3 rounded-lg border border-white/5 space-y-3">
                                <h4 className="text-[10px] font-black text-amber-300">הוספת חלון כיבוי חדש:</h4>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-2 items-end">
                                  <div>
                                    <label className="block text-[9px] text-slate-400 font-bold mb-1">יום בשבוע</label>
                                    <select 
                                      value={newClockDay}
                                      onChange={(e) => setNewClockDay(parseInt(e.target.value))}
                                      className="bg-slate-900 border border-white/5 text-white text-[10px] rounded p-1.5 w-full outline-none focus:ring-0"
                                    >
                                      <option value={0}>יום ראשון</option>
                                      <option value={1}>יום שני</option>
                                      <option value={2}>יום שלישי</option>
                                      <option value={3}>יום רביעי</option>
                                      <option value={4}>יום חמישי</option>
                                      <option value={5}>יום שישי</option>
                                      <option value={6}>יום שבת</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[9px] text-slate-400 font-bold mb-1">שעת התחלת כיבוי</label>
                                    <input 
                                      type="time"
                                      value={newClockStart}
                                      onChange={(e) => setNewClockStart(e.target.value)}
                                      className="bg-slate-900 border border-white/5 text-white font-mono text-[10px] rounded p-1.5 w-full outline-none"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[9px] text-slate-400 font-bold mb-1">שעת סיום וחזרה</label>
                                    <input 
                                      type="time"
                                      value={newClockEnd}
                                      onChange={(e) => setNewClockEnd(e.target.value)}
                                      className="bg-slate-900 border border-white/5 text-white font-mono text-[10px] rounded p-1.5 w-full outline-none"
                                    />
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const newEvent = {
                                      id: Math.random().toString(36).substring(7),
                                      day: newClockDay,
                                      startTime: newClockStart,
                                      endTime: newClockEnd
                                    };
                                    setFormData(prev => ({
                                      ...prev,
                                      shabbatClockEvents: [...(prev.shabbatClockEvents || []), newEvent]
                                    }));
                                  }}
                                  className="w-full py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded text-[10px] font-black transition-colors"
                                >
                                  הוסף חלון כיבוי למערכת
                                </button>
                              </div>

                              {/* Clock Events List */}
                              <div>
                                <label className="block text-[10px] text-slate-400 font-bold mb-1">חלונות כיבוי מוגדרים במערכת</label>
                                {(!formData.shabbatClockEvents || formData.shabbatClockEvents.length === 0) ? (
                                  <p className="text-[10px] text-slate-500 italic">לא הוגדרו עדיין סבבי כיבוי</p>
                                ) : (
                                  <div className="space-y-1.5">
                                    {formData.shabbatClockEvents.map(ev => {
                                      const dayLabels = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
                                      return (
                                        <div key={ev.id} className="flex justify-between items-center bg-white/5 px-3 py-1.5 rounded-lg border border-white/5">
                                          <span className="text-[10px] text-slate-200">
                                            יום <strong className="text-amber-300">{dayLabels[ev.day]}</strong> מ- <span className="font-mono text-white font-bold">{ev.startTime}</span> עד <span className="font-mono text-white font-bold">{ev.endTime}</span>
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => setFormData(prev => ({
                                              ...prev,
                                              shabbatClockEvents: (prev.shabbatClockEvents || []).filter(item => item.id !== ev.id)
                                            }))}
                                            className="text-red-400 hover:text-red-500 text-[10px] font-bold"
                                          >
                                            מחק
                                          </button>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Shabbat Sponsor section */}
                      <div>
                        <h3 className="text-[#ffd700] text-xs font-black uppercase tracking-wider mb-2">👑 הגדרת עמודה 5 - נציב שבת (ספונסר)</h3>
                        <div className="bg-white/5 p-4 rounded-xl border border-white/5 space-y-4">
                          <div className="flex items-center justify-between">
                            <div>
                              <h4 className="text-xs font-black text-white">הפעל הצגת "נציב שבת"</h4>
                              <p className="text-[10px] text-slate-400">חשיפת עמודה חמישית ייחודית בעיצוב יוקרתי ייעודי לשבתות, חגים או ימי זיכרון</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setFormData(prev => ({ ...prev, enableShabbatSponsor: !prev.enableShabbatSponsor }))}
                              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                                formData.enableShabbatSponsor ? 'bg-amber-500' : 'bg-slate-700'
                              }`}
                            >
                              <span
                                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-slate-950 shadow ring-0 transition duration-200 ease-in-out ${
                                  formData.enableShabbatSponsor ? '-translate-x-5' : 'translate-x-0'
                                }`}
                              />
                            </button>
                          </div>

                          {formData.enableShabbatSponsor && (
                            <div className="space-y-4 pt-2 border-t border-white/5">
                              {/* Trigger Days */}
                              <div>
                                <label className="block text-[10px] text-slate-400 font-bold mb-1">לאילו ימים להפעיל את העמודה?</label>
                                <div className="flex flex-wrap gap-1 flex-row-reverse justify-end">
                                  {[
                                    { label: 'ש', value: 6 },
                                    { label: 'ו', value: 5 },
                                    { label: 'ה', value: 4 },
                                    { label: 'ד', value: 3 },
                                    { label: 'ג', value: 2 },
                                    { label: 'ב', value: 1 },
                                    { label: 'א', value: 0 }
                                  ].map(day => {
                                    const active = formData.shabbatSponsorDays?.includes(day.value);
                                    return (
                                      <button
                                        key={day.value}
                                        type="button"
                                        onClick={() => {
                                          const currentSponsorDays = formData.shabbatSponsorDays || [5, 6];
                                          let updatedDays: number[];
                                          if (currentSponsorDays.includes(day.value)) {
                                            updatedDays = currentSponsorDays.filter(d => d !== day.value);
                                          } else {
                                            updatedDays = [...currentSponsorDays, day.value];
                                          }
                                          setFormData(prev => ({ ...prev, shabbatSponsorDays: updatedDays }));
                                        }}
                                        className={`w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center transition-colors ${
                                          active 
                                            ? 'bg-amber-500 text-slate-950 font-black' 
                                            : 'bg-white/5 text-slate-400 hover:bg-white/10'
                                        }`}
                                      >
                                        {day.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              {/* Title & Sponsorship Info */}
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div>
                                  <label className="block text-[10px] text-slate-400 font-bold mb-1">כותרת מותאמת (לדוגמה: נציב השבת)</label>
                                  <input 
                                    type="text"
                                    value={formData.shabbatSponsorTitle || 'נציב השבת'}
                                    onChange={(e) => setFormData(prev => ({ ...prev, shabbatSponsorTitle: e.target.value }))}
                                    className="bg-slate-900 border border-white/5 text-white text-xs rounded p-2 w-full"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] text-slate-400 font-bold mb-1">שם הנציב / נדיבי העם</label>
                                  <input 
                                    type="text"
                                    value={formData.shabbatSponsorName || ''}
                                    onChange={(e) => setFormData(prev => ({ ...prev, shabbatSponsorName: e.target.value }))}
                                    placeholder="משפחת לוי / לעילוי נשמת"
                                    className="bg-slate-900 border border-white/5 text-white text-xs rounded p-2 w-full"
                                  />
                                </div>
                              </div>

                              <div>
                                <label className="block text-[10px] text-slate-400 font-bold mb-1">תיאור קصر או פסוק הקדשה</label>
                                <textarea 
                                  value={formData.shabbatSponsorText || ''}
                                  onChange={(e) => setFormData(prev => ({ ...prev, shabbatSponsorText: e.target.value }))}
                                  placeholder="נתרם ברוח נדיבה להצלחת קהילתנו הקדושה ושמירת שלום בית..."
                                  className="bg-slate-900 border border-white/5 text-white text-xs rounded p-2 w-full h-16 resize-none"
                                />
                              </div>

                              {/* Poster / File upload for Sponsor Column */}
                              <div>
                                <label className="block text-[10px] text-slate-400 font-bold mb-1">כרזה מותאמת אישית של הספונסר (תמונה/PDF)</label>
                                <div 
                                  onDragOver={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    e.currentTarget.classList.add('border-amber-500', 'bg-amber-500/10');
                                  }}
                                  onDragLeave={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    e.currentTarget.classList.remove('border-amber-500', 'bg-amber-500/10');
                                  }}
                                  onDrop={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    e.currentTarget.classList.remove('border-amber-500', 'bg-amber-500/10');
                                    const files = e.dataTransfer.files;
                                    if (files && files.length > 0) {
                                      handleSponsorFileUpload(files[0]);
                                    }
                                  }}
                                  onClick={() => {
                                    document.getElementById('sponsor-file-input')?.click();
                                  }}
                                  className="flex items-center gap-3 bg-white/5 p-3 rounded-lg border border-dashed border-white/10 hover:border-amber-500 hover:bg-white/10 transition-all cursor-pointer select-none"
                                >
                                  <input 
                                    type="file" 
                                    accept=".jpg,.jpeg,.png,.pdf"
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      if (file) handleSponsorFileUpload(file);
                                    }}
                                    className="hidden" 
                                    id="sponsor-file-input"
                                  />
                                  <div className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-[10px] px-3 py-1.5 rounded transition-colors shrink-0">
                                    בחר קובץ
                                  </div>
                                  <div className="flex-1 min-w-0" onClick={(e) => e.stopPropagation()}>
                                    {formData.shabbatSponsorFile ? (
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-[10px] text-white font-mono truncate" dir="ltr">
                                          {formData.shabbatSponsorFile.name} ({(formData.shabbatSponsorFile.size / 1024).toFixed(1)} KB)
                                        </span>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setFormData(prev => ({ ...prev, shabbatSponsorFile: null }));
                                          }}
                                          className="text-red-400 hover:text-red-500 text-[9px] font-bold shrink-0"
                                        >
                                          הסר
                                        </button>
                                      </div>
                                    ) : (
                                      <span className="text-[10px] text-slate-400 italic">גרור לכאן כרזה או לחץ לבחירה</span>
                                    )}
                                  </div>
                                </div>
                                {shabbatSponsorUploadStatus.stage === 'reading' && (
                                  <div className="text-[9px] text-amber-300 font-bold mt-1">טוען קובץ... ⌛</div>
                                )}
                                {shabbatSponsorUploadStatus.errorText && (
                                  <div className="text-[9px] text-red-400 font-bold mt-1">{shabbatSponsorUploadStatus.errorText}</div>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* User Credentials & Permissions management tab */
                    <div className="space-y-5 text-right">
                      {/* Adding Users Title */}
                      <div>
                        <h3 className="text-[#ffd700] text-sm font-black uppercase tracking-wider mb-2">➕ הוספת משתמש חדש במערכת</h3>
                        <form onSubmit={handleAddUser} className="bg-white/5 p-4 rounded-xl border border-white/5 space-y-4">
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <div>
                              <label className="block text-[10px] text-slate-400 font-bold mb-1">שם משתמש (Username)</label>
                              <input 
                                type="text"
                                value={newUsername}
                                onChange={(e) => setNewUsername(e.target.value)}
                                className="w-full bg-slate-900 border border-white/10 rounded-lg text-xs p-2.5 text-white"
                                placeholder="לדוגמה: moshe12"
                                dir="ltr"
                              />
                              {newUsername.trim() && (
                                <p className="text-[10px] font-bold text-emerald-400 mt-1 bg-emerald-500/10 p-1.5 rounded border border-emerald-500/10 text-right">
                                  <span>שם משתמש סופי: </span>
                                  <span className="font-mono text-[11px] text-white bg-slate-950 px-1 py-0.5 rounded border border-white/10" dir="ltr">
                                    {getUserPrefix(newUsername.trim()) + getUserSuffix(newUserRole, newUserAllowed)}
                                  </span>
                                </p>
                              )}
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-400 font-bold mb-1">סיסמה (Password)</label>
                              <input 
                                type="text"
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                className="w-full bg-slate-900 border border-white/10 rounded-lg text-xs p-2.5 text-white font-mono"
                                placeholder="לדוגמה: Abc1234"
                                dir="ltr"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-400 font-bold mb-1">תפקיד וסוג הרשאה</label>
                              <select
                                value={newUserRole}
                                onChange={(e) => setNewUserRole(e.target.value as 'admin' | 'local')}
                                className="w-full bg-slate-900 border border-white/10 rounded-lg text-xs p-2.5 text-white font-bold h-10"
                              >
                                <option value="local">משתמש מקומי (מוגבל לעמודות)</option>
                                <option value="admin">אדמיניסטרטור משני (גישה מלאה - מוגבל ל-2)</option>
                              </select>
                            </div>
                          </div>

                          {/* Permission columns check table/grid */}
                          {newUserRole === 'local' && (
                            <div className="pt-2">
                              <label className="block text-[10px] text-[#ffd700] font-bold mb-2">סימון הרשאות לעמודות התצוגה במערכת (המשתמש יוכל לערוך ולראות רק אותן):</label>
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-950/40 p-3 rounded-lg border border-white/5">
                                <label className="flex items-center gap-2 cursor-pointer select-none">
                                  <input 
                                    type="checkbox" 
                                    checked={newUserAllowed.customPrayers}
                                    onChange={(e) => setNewUserAllowed(prev => ({ ...prev, customPrayers: e.target.checked }))}
                                    className="w-4 h-4 bg-slate-900 border border-white/10 text-amber-500 focus:ring-amber-500 rounded"
                                  />
                                  <span className="text-xs text-slate-200">תפילות 🕎</span>
                                </label>
                                <label className="flex items-center gap-2 cursor-pointer select-none">
                                  <input 
                                    type="checkbox" 
                                    checked={newUserAllowed.activities}
                                    onChange={(e) => setNewUserAllowed(prev => ({ ...prev, activities: e.target.checked }))}
                                    className="w-4 h-4 bg-slate-900 border border-white/10 text-amber-500 focus:ring-amber-500 rounded"
                                  />
                                  <span className="text-xs text-slate-200">פעילות 📖</span>
                                </label>
                                <label className="flex items-center gap-2 cursor-pointer select-none">
                                  <input 
                                    type="checkbox" 
                                    checked={newUserAllowed.announcements}
                                    onChange={(e) => setNewUserAllowed(prev => ({ ...prev, announcements: e.target.checked }))}
                                    className="w-4 h-4 bg-slate-900 border border-white/10 text-[#ffd700] focus:ring-amber-500 rounded"
                                  />
                                  <span className="text-xs text-slate-200">הודעות 📢</span>
                                </label>
                                <label className="flex items-center gap-2 cursor-pointer select-none">
                                  <input 
                                    type="checkbox" 
                                    checked={newUserAllowed.memorials}
                                    onChange={(e) => setNewUserAllowed(prev => ({ ...prev, memorials: e.target.checked }))}
                                    className="w-4 h-4 bg-slate-900 border border-white/10 text-amber-500 focus:ring-amber-500 rounded"
                                  />
                                  <span className="text-xs text-slate-200">כולל 📜</span>
                                </label>
                              </div>
                            </div>
                          )}

                          {userManageError && (
                            <p className="text-xs font-bold text-red-400 mt-2 bg-red-500/10 p-2 border border-red-500/25 rounded-md text-right">{userManageError}</p>
                          )}

                          <div className="flex justify-end pt-1">
                            <button
                              type="submit"
                              className="px-4 py-2 bg-[#ffd700] text-slate-950 rounded-lg text-xs font-black shadow transition-all flex items-center gap-1.5 hover:bg-amber-400"
                            >
                              <Plus size={14} />
                              <span>הוסף משתמש לרשימה</span>
                            </button>
                          </div>
                        </form>
                      </div>

                      {/* Current users list table */}
                      <div>
                        <h3 className="text-[#ffd700] text-sm font-black uppercase tracking-wider mb-2">📋 רשימת משתמשי המערכת הנוכחיים והרשאותיהם</h3>
                        <div className="bg-white/5 rounded-xl border border-white/5 overflow-hidden">
                          <div className="overflow-x-auto">
                            <table className="w-full text-right text-xs">
                              <thead className="bg-slate-950 text-[#ffd700] font-bold border-b border-white/10 uppercase">
                                <tr>
                                  <th className="p-3">שם משתמש</th>
                                  <th className="p-3">סיסמה</th>
                                  <th className="p-3">תפקיד</th>
                                  <th className="p-3 text-center">הרשאות עמודות (תפילות | פעילות | הודעות | כולל)</th>
                                  <th className="p-3 text-center">פעולות</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-white/5 text-slate-200">
                                {/* Fixed row representation of Main Admin who is immutable */}
                                <tr className="bg-amber-500/5">
                                  <td className="p-3 font-bold text-amber-300">{formData.adminUsername === 'admin' ? 'adminstartor@ADMIN.yachel.com' : (formData.adminUsername || 'adminstartor@ADMIN.yachel.com')}</td>
                                  <td className="p-3 font-mono opacity-60">•••••••• (ראשי)</td>
                                  <td className="p-3">
                                    <span className="font-bold text-amber-400 bg-amber-500/10 text-[10px] px-2 py-0.5 rounded-full select-none">אדמין ראשי 👑</span>
                                  </td>
                                  <td className="p-3 text-center text-amber-300 font-bold">כל העמודות (גישה מלאה ומורשית)</td>
                                  <td className="p-3 text-center text-slate-500 italic text-[11px]">לא ניתן למחיקה</td>
                                </tr>

                                {(!formData.users || formData.users.length === 0) ? (
                                  <tr>
                                    <td colSpan={5} className="p-4 text-center text-slate-400 italic">לא הוגדרו משתמשים נוספים במערכת כעת.</td>
                                  </tr>
                                ) : (
                                  formData.users.map((u) => (
                                    <tr key={u.id} className="hover:bg-white/5">
                                      <td className="p-3 font-bold text-white">{u.username}</td>
                                      <td className="p-3 font-mono">
                                        <input 
                                          type="text" 
                                          value={u.password}
                                          onChange={(e) => {
                                            const updatedVal = e.target.value;
                                            const updatedUsers = formData.users.map((existing: any) => {
                                              if (existing.id === u.id) {
                                                return { ...existing, password: updatedVal };
                                              }
                                              return existing;
                                            });
                                            const updatedFormData = { ...formData, users: updatedUsers };
                                            setFormData(updatedFormData);
                                            onSave(updatedFormData);
                                          }}
                                          className="bg-transparent border-b border-dashed border-white/15 focus:border-amber-400 text-xs px-1 text-white font-mono outline-none w-20 text-center"
                                        />
                                      </td>
                                      <td className="p-3">
                                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${u.role === 'admin' ? 'bg-red-400/10 text-red-350' : 'bg-slate-350/10 text-slate-300'}`}>
                                          {u.role === 'admin' ? 'אדמין משני' : 'מקומי'}
                                        </span>
                                      </td>
                                      <td className="p-3">
                                        {u.role === 'admin' ? (
                                          <div className="text-center text-slate-450 font-medium">כל העמודות (גישה מלאה)</div>
                                        ) : (
                                          <div className="flex items-center justify-center gap-4">
                                            {/* Columns checkboxes dynamically updating state */}
                                            <label className="flex items-center gap-1 cursor-pointer select-none">
                                              <input 
                                                type="checkbox" 
                                                checked={!!u.allowedColumns?.customPrayers}
                                                onChange={(e) => {
                                                  const checked = e.target.checked;
                                                  const updatedUsers = formData.users.map((existing: any) => {
                                                    if (existing.id === u.id) {
                                                      const cols = { ...existing.allowedColumns, customPrayers: checked };
                                                      const prefix = getUserPrefix(existing.username);
                                                      const suffix = getUserSuffix(existing.role, cols);
                                                      return { ...existing, username: `${prefix}${suffix}`, allowedColumns: cols };
                                                    }
                                                    return existing;
                                                  });
                                                  const updatedFormData = { ...formData, users: updatedUsers };
                                                  setFormData(updatedFormData);
                                                  onSave(updatedFormData);
                                                }}
                                                className="w-3.5 h-3.5 bg-slate-950 border-white/15 text-amber-500 rounded"
                                              />
                                              <span className="text-[10px] mr-1">תפילה</span>
                                            </label>

                                            <label className="flex items-center gap-1 cursor-pointer select-none">
                                              <input 
                                                type="checkbox" 
                                                checked={!!u.allowedColumns?.activities}
                                                onChange={(e) => {
                                                  const checked = e.target.checked;
                                                  const updatedUsers = formData.users.map((existing: any) => {
                                                    if (existing.id === u.id) {
                                                      const cols = { ...existing.allowedColumns, activities: checked };
                                                      const prefix = getUserPrefix(existing.username);
                                                      const suffix = getUserSuffix(existing.role, cols);
                                                      return { ...existing, username: `${prefix}${suffix}`, allowedColumns: cols };
                                                    }
                                                    return existing;
                                                  });
                                                  const updatedFormData = { ...formData, users: updatedUsers };
                                                  setFormData(updatedFormData);
                                                  onSave(updatedFormData);
                                                }}
                                                className="w-3.5 h-3.5 bg-slate-950 border-white/15 text-amber-500 rounded"
                                              />
                                              <span className="text-[10px] mr-1">פעילות</span>
                                            </label>

                                            <label className="flex items-center gap-1 cursor-pointer select-none">
                                              <input 
                                                type="checkbox" 
                                                checked={!!u.allowedColumns?.announcements}
                                                onChange={(e) => {
                                                  const checked = e.target.checked;
                                                  const updatedUsers = formData.users.map((existing: any) => {
                                                    if (existing.id === u.id) {
                                                      const cols = { ...existing.allowedColumns, announcements: checked };
                                                      const prefix = getUserPrefix(existing.username);
                                                      const suffix = getUserSuffix(existing.role, cols);
                                                      return { ...existing, username: `${prefix}${suffix}`, allowedColumns: cols };
                                                    }
                                                    return existing;
                                                  });
                                                  const updatedFormData = { ...formData, users: updatedUsers };
                                                  setFormData(updatedFormData);
                                                  onSave(updatedFormData);
                                                }}
                                                className="w-3.5 h-3.5 bg-slate-950 border-white/15 text-amber-500 rounded"
                                              />
                                              <span className="text-[10px] mr-1">הודעה</span>
                                            </label>

                                            <label className="flex items-center gap-1 cursor-pointer select-none">
                                              <input 
                                                type="checkbox" 
                                                checked={!!u.allowedColumns?.memorials}
                                                onChange={(e) => {
                                                  const checked = e.target.checked;
                                                  const updatedUsers = formData.users.map((existing: any) => {
                                                    if (existing.id === u.id) {
                                                      const cols = { ...existing.allowedColumns, memorials: checked };
                                                      const prefix = getUserPrefix(existing.username);
                                                      const suffix = getUserSuffix(existing.role, cols);
                                                      return { ...existing, username: `${prefix}${suffix}`, allowedColumns: cols };
                                                    }
                                                    return existing;
                                                  });
                                                  const updatedFormData = { ...formData, users: updatedUsers };
                                                  setFormData(updatedFormData);
                                                  onSave(updatedFormData);
                                                }}
                                                className="w-3.5 h-3.5 bg-slate-950 border-white/15 text-amber-500 rounded"
                                              />
                                              <span className="text-[10px] mr-1">כולל</span>
                                            </label>
                                          </div>
                                        )}
                                      </td>
                                      <td className="p-3 text-center">
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteUser(u.id)}
                                          className="p-1.5 text-red-400 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-all"
                                          title="מחק משתמש זה לצמיתות"
                                        >
                                          <Trash2 size={14} />
                                        </button>
                                      </td>
                                    </tr>
                                  ))
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="mt-8 flex gap-3 pt-4 border-t border-white/10">
                <button
                  onClick={() => setShowStylesModal(false)}
                  className="flex-1 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 py-3 rounded-xl font-black text-xs md:text-sm tracking-wider uppercase flex items-center justify-center gap-1 shadow-lg"
                >
                  <Save size={14} />
                  <span>שימור וכניסה חזרה לעבודה</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Dynamic Simulated Biometric Verification Overlay */}
      <AnimatePresence>
        {showBiometricOverlay && (
          <div className="fixed inset-0 bg-black/85 backdrop-blur-xl z-[100] flex items-center justify-center p-4 select-none animate-fade-in" dir="rtl">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-[#0b1322] border-2 border-amber-500/30 rounded-[2rem] p-6 md:p-8 max-w-md w-full shadow-2xl text-white overflow-hidden relative"
              id="biometric-simulator-overlay"
            >
              {/* Holographic scanning grids */}
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(245,158,11,0.06)_0%,transparent_70%)] pointer-events-none" />
              
              <div className="text-center mb-6 relative z-10">
                <div className="w-14 h-14 bg-amber-500/10 rounded-full flex items-center justify-center mx-auto mb-3 text-[#ffd700] border border-[#ffd700]/25 shadow-inner">
                  <Lock size={22} className={biometricOverlayScanning ? "animate-pulse" : ""} />
                </div>
                <h2 className="text-xl font-serif font-black text-[#ffd700] tracking-tight">
                  {biometricOverlayPurpose === 'save' ? 'אישור שמירה ביומטרי' : 'סימולטור סורק ביומטרי'}
                </h2>
                <p className="text-slate-400 text-[11px] mt-1.5 leading-tight">
                  {biometricOverlayPurpose === 'save' 
                    ? 'נדרשת חתימה ביומטרית על מנת לאשר ולשמור את שינויי המערכת' 
                    : 'כלי בדיקה פנימי להדמיית ממשקי אבטחה וירטואליים'}
                </p>
              </div>

              {/* Scan Stage Container */}
              <div className="bg-slate-950/80 rounded-2xl p-6 border border-white/5 relative z-10 flex flex-col items-center justify-center min-h-[220px] overflow-hidden">
                
                {/* Visual Scanner HUD */}
                <div className="relative w-24 h-24 mb-5 flex items-center justify-center">
                  
                  {/* Glowing Laser line */}
                  {biometricOverlayScanning && (
                    <motion.div 
                      className={`absolute left-0 right-0 h-0.5 z-20 shadow-[0_0_10px_2px_rgba(245,158,11,0.8)] ${
                        biometricOverlayType === 'fingerprint' ? 'bg-amber-400' : 'bg-teal-400'
                      }`}
                      animate={{ 
                        top: ['0%', '100%', '0%'] 
                      }}
                      transition={{ 
                        duration: 2.2, 
                        repeat: Infinity, 
                        ease: "easeInOut" 
                      }}
                    />
                  )}

                  {/* Fingerprint / Retina Core Icon */}
                  <motion.div 
                    className={`p-5 rounded-full border-2 transition-all duration-300 relative ${
                      biometricOverlayError
                        ? 'border-red-500 bg-red-500/10 text-red-400 shadow-lg shadow-red-500/20'
                        : biometricOverlaySuccess 
                          ? 'border-green-500 bg-green-500/10 text-green-400' 
                          : biometricOverlayType === 'fingerprint'
                            ? 'border-amber-500/30 bg-amber-500/5 text-amber-400'
                            : 'border-teal-500/30 bg-teal-500/5 text-teal-450'
                    }`}
                    animate={biometricOverlayScanning ? {
                      scale: [1, 1.05, 1],
                      boxShadow: [
                        '0 0 0px 0px rgba(245,158,11,0)',
                        '0 0 15px 2px rgba(245,158,11,0.3)',
                        '0 0 0px 0px rgba(245,158,11,0)'
                      ]
                    } : {}}
                    transition={{ duration: 2, repeat: Infinity }}
                  >
                    {biometricOverlayType === 'fingerprint' ? (
                      <Fingerprint size={42} />
                    ) : (
                      <Eye size={42} />
                    )}

                    {/* Checkmark overlay upon successful recognition */}
                    {biometricOverlaySuccess && (
                      <motion.div 
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        className="absolute -bottom-1 -right-1 bg-green-500 text-slate-950 rounded-full p-0.5 border-2 border-[#0b1322]"
                      >
                        <CheckCircle2 size={16} />
                      </motion.div>
                    )}

                    {/* Hardware Block Shield Alert */}
                    {biometricOverlayError && (
                      <motion.div 
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        className="absolute -bottom-1 -right-1 bg-red-500 text-white rounded-full p-0.5 border-2 border-[#0b1322]"
                      >
                        <ShieldAlert size={16} />
                      </motion.div>
                    )}
                  </motion.div>

                  {/* Radial spinning dots HUD around the scanner */}
                  {biometricOverlayScanning && (
                    <div className="absolute inset-0 border-2 border-dashed border-white/5 rounded-full animate-[spin_10s_linear_infinite]" />
                  )}
                  {biometricOverlayScanning && (
                    <div className="absolute -inset-2 border border-dotted border-amber-500/20 rounded-full animate-[spin_20s_linear_infinite]" />
                  )}
                </div>

                {/* Subsystem Real-time Text Logs */}
                <div className="w-full bg-slate-900 border border-white/10 rounded-xl p-3 min-h-[72px] font-mono text-[9px] text-slate-300 space-y-1 text-right mt-1">
                  {biometricOverlayMessages.map((msg, i) => {
                    const isLast = i === biometricOverlayMessages.length - 1;
                    const isErr = biometricOverlayError && isLast;
                    const isSucc = biometricOverlaySuccess && isLast;
                    return (
                      <div key={i} className="flex items-center gap-1.5 leading-snug">
                        <span className={isErr ? "text-red-500" : isSucc ? "text-green-500" : "text-amber-500"}>▶</span>
                        <span className={isErr ? "text-red-400 font-bold" : isSucc ? "text-green-400 font-bold" : ""}>{msg}</span>
                      </div>
                    );
                  })}
                </div>

                {/* Progress bar and label */}
                <div className="w-full mt-4 space-y-1 bg-transparent">
                  <div className="w-full bg-slate-900 h-1.5 rounded-full overflow-hidden">
                    <div 
                      className={`h-full transition-all duration-150 ${
                        biometricOverlayError 
                          ? 'bg-red-500' 
                          : biometricOverlaySuccess 
                            ? 'bg-green-500' 
                            : 'bg-amber-500'
                      }`} 
                      style={{ width: `${biometricOverlayProgress}%` }} 
                    />
                  </div>
                  <div className="flex justify-between items-center text-[9px] text-slate-400 font-bold px-0.5">
                    <span>
                      {biometricOverlayError 
                        ? 'אימות נכשל - חומרה חסרה' 
                        : biometricOverlaySuccess 
                          ? 'אימות קריפטוגרפי הושלם' 
                          : `סורק: ${biometricOverlayProgress}%`}
                    </span>
                    <span className="font-mono text-slate-300">
                      {biometricOverlayType === 'fingerprint' ? 'FINGERPRINT_ACTIVE' : 'RETINA_ACTIVE'}
                    </span>
                  </div>
                </div>

              </div>

              {/* Action and manual fallback/bypass buttons */}
              <div className="mt-5 flex gap-2.5 relative z-10">
                {/* Allows manually toggling scan type in-simulator for a richer experience! */}
                {!biometricOverlaySuccess && !biometricOverlayError && (
                  <button
                    type="button"
                    onClick={() => {
                      const otherType = biometricOverlayType === 'fingerprint' ? 'retina' : 'fingerprint';
                      triggerBiometricScan(otherType, biometricOverlayPurpose);
                    }}
                    disabled={biometricOverlaySuccess}
                    className="flex-1 bg-slate-900 hover:bg-slate-800 border border-white/10 text-[#ffd700] py-2 rounded-xl text-[10px] font-black tracking-wide transition-all flex items-center justify-center gap-1 active:scale-95 disabled:opacity-50"
                  >
                    {biometricOverlayType === 'fingerprint' ? <Eye size={12} /> : <Fingerprint size={12} />}
                    <span>סרוק {biometricOverlayType === 'fingerprint' ? 'עין/רשתית' : 'טביעת אצבע'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowBiometricOverlay(false);
                    setBiometricOverlayScanning(false);
                  }}
                  className={`py-2 rounded-xl text-[10px] font-black transition-all text-center active:scale-95 ${
                    biometricOverlayError
                      ? 'w-full bg-red-500/20 hover:bg-red-500/35 border border-red-500/30 text-red-100 font-bold'
                      : biometricOverlaySuccess 
                        ? 'w-full bg-green-500 text-slate-950 font-black hover:bg-green-600' 
                        : 'w-1/3 bg-slate-900/60 hover:bg-slate-900 border border-white/5 text-slate-400 hover:text-white'
                  }`}
                >
                  {biometricOverlayError ? 'חסימה פעילה - הבנתי וסגור' : biometricOverlaySuccess ? 'אושר! סוגר...' : 'ביטול'}
                </button>
              </div>

            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
