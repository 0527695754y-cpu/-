import { SynagogueSettings } from './types';

export const DEFAULT_SETTINGS: SynagogueSettings = {
  name: "שלהבת שמחה",
  city: "מודיעין עילית",
  latitude: 31.9333,
  longitude: 35.0441,
  shacharitTime: "08:15",
  minchaOffset: 20,
  maarivOffset: 35,
  shabbatMinchaOffset: 45,
  motzaeiShabbatMaarivOffset: 40,
  themeColor: "#8B4513", // Saddle Brown
  scrollingMessage: "ברוכים הבאים לבית הכנסת שלהבת שמחה - מודיעין עילית",
  customPrayers: [],
  localDatabaseOnly: false,
  welcomeTitle: "ברוכים הבאים לבית השם",
  welcomeText: '"ואני ברוב חסדך אבוא ביתך אשתחוה אל היכל קדשך ביראתך"',
  welcomeImageUrl: "",
  welcomeImageOpacity: 0.15,
  welcomeImageScale: 1,
  cardColumns: 3,
  cardBackgroundColor: "#FFFFFF",
  cardSize: 'medium',
  adminPin: "1234",
  adminPassword: "admin",
  adminUsername: "adminstartor@ADMIN.yachel.com",
  adminPattern: "0,1,2,5,8",
  adminBiometricEnabled: true,
  activities: [
    { id: "1", title: "דף יומי", subtitle: "בבית המדרש", time: "19:30" },
    { id: "2", title: "שיעור פרשה", subtitle: "מפי ראש הקהילה", time: 'יום ה\'' },
    { id: "3", title: "חבורה", subtitle: "הכנה לתפילה", time: "שבת 10:00" }
  ],
  announcements: [
    { id: "1", title: "קידוש קהילתי", content: "השבוע הקידוש נתרם ע\"י משפחת יעקב לעילוי נשמת הסב" },
    { id: "2", title: "אירוע קיץ קהילתי", content: "יתקיים בתאריך 1.7 בעז\"ה, פרטים נוספים יפורסמו בהמשך" },
    { id: "3", title: "תרומות לבית המדרש", content: "ניתן לתרום לספריה התורנית אצל הגבאי" }
  ],
  memorials: [
    { id: "1", name: "לע\"נ מרדכי בן חיים ז\"ל", date: "כ\"ט באייר", type: "memorial" },
    { id: "2", name: "יומולדת לשמעון לוי שיחי'", date: "כ\"ה באייר", type: "birthday" },
    { id: "3", name: "לע\"נ חנה בת שרה ע\"ה", date: "כ\"ח באייר", type: "memorial" },
    { id: "4", name: "לע\"נ יוסף בן אברהם ז\"ל", date: "כ\"ח באייר", type: "memorial" }
  ]
};

export const COORDINATES = {
  MODIIN_ILLIT: {
    lat: 31.9333,
    lng: 35.0441
  }
};
