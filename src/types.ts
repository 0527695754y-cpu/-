
export interface PrayerTime {
  id: string;
  name: string;
  time: string;
  isDynamic: boolean;
  dynamicBase?: 'sunset' | 'sunrise' | 'netz' | 'chatzot';
  offsetMinutes?: number;
  type: 'shacharit' | 'mincha' | 'maariv' | 'custom';
  days?: number[]; // [0, 1, 2, 3, 4, 5, 6] (0 = Sunday, 1 = Monday ...)
}

export interface AppUser {
  id: string;
  username: string;
  password?: string;
  role: 'admin' | 'local';
  allowedColumns: {
    customPrayers: boolean;
    activities: boolean;
    announcements: boolean;
    memorials: boolean;
  };
}

export interface SynagogueSettings {
  name: string;
  city: string;
  latitude: number;
  longitude: number;
  shacharitTime: string; // "HH:mm"
  minchaOffset: number; // minutes before sunset
  maarivOffset: number; // minutes after sunset
  shabbatMinchaOffset: number; // minutes before sunset
  motzaeiShabbatMaarivOffset: number; // minutes after sunset
  logoUrl?: string;
  themeColor: string;
  scrollingMessage?: string;
  customPrayers: PrayerTime[];
  enableAutoScroll?: boolean; // toggle auto scroll on/off
  localDatabaseOnly?: boolean; // configuration of purely offline local usage
  
  // Welcome Section
  welcomeTitle: string;
  welcomeText: string;
  welcomeImageUrl?: string;
  welcomeImageOpacity?: number;
  welcomeImageScale?: number;

  // UI Customization
  cardColumns: number;
  cardBackgroundColor: string;
  cardSize: 'small' | 'medium' | 'large';
  adminPin?: string;
  adminPassword?: string;
  adminUsername?: string;
  adminPattern?: string;
  adminBiometricEnabled?: boolean;
  adminBiometricRequireHardware?: boolean;
  adminBiometricDeviceSupportedSimulated?: boolean;
  activities?: { 
    id: string; 
    title: string; 
    subtitle: string; 
    time?: string;
    isDynamic?: boolean;
    dynamicBase?: 'sunset' | 'sunrise' | 'netz' | 'chatzot';
    offsetMinutes?: number;
    days?: number[];
  }[];
  announcements?: { id: string; title: string; subtitle?: string; content?: string }[];
  memorials?: { 
    id: string; 
    name: string; 
    date: string; 
    type: 'birthday' | 'memorial' | 'custom' | 'file';
    hidden?: boolean;
    orientation?: 'portrait' | 'landscape';
    scale?: number; // scale percentage, default is 100
    pdfPageMode?: 'all' | 'single';
    pdfSpecificPage?: number;
    fileData?: {
      name: string;
      type: string;
      size: number;
      base64?: string;
    };
  }[];
  users?: AppUser[];
}
