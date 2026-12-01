import { SynagogueSettings } from './types';

export const DEFAULT_SETTINGS: SynagogueSettings = {
  name: "יחל ישראל",
  city: "מודיעין עילית",
  associationName: "פע\"י · עמותת שלהבת שמחה 580524190 ע\"ר",
  headerSuperTitle: "מודיעין עילית",
  buildingImageUrl: "/synagogue_building.jpg",
  welcomeImageUrl: "/synagogue_building.jpg",
  clockHeaderTitle: "הלכות השכם יום",
  latitude: 31.9333,
  longitude: 35.0441,
  shacharitTime: "08:15",
  minchaOffset: 20,
  maarivOffset: 35,
  shabbatMinchaOffset: 45,
  motzaeiShabbatMaarivOffset: 40,
  themeColor: "#8B4513", // Saddle Brown
  scrollingMessage: "ברוכים הבאים לבית הכנסת יחל ישראל - מודיעין עילית",
  customPrayers: [
    { id: "p1", name: "שחרית", time: "08:15", type: "shacharit", isDynamic: false },
    { id: "p2", name: "תפילה חדשה", time: "18:00", type: "custom", isDynamic: false },
    { id: "p3", name: "ערבית", time: "18:56", type: "maariv", isDynamic: false },
    { id: "p4", name: "מנחה", time: "19:00", type: "mincha", isDynamic: false }
  ],
  localDatabaseOnly: false,
  welcomeTitle: "ברוכים הבאים לבית השם",
  welcomeText: '"ואני ברוב חסדך אבוא ביתך אשתחוה אל היכל קדשך ביראתך"',
  welcomeImageOpacity: 0.15,
  welcomeImageScale: 1,
  cardColumns: 3,
  cardBackgroundColor: "#FFFFFF",
  cardSize: 'medium',
  adminPin: "1234",
  adminPassword: "admin",
  adminUsername: "adminstrator@ADMIN.yachel.com",
  adminPattern: "0,1,2,5,8",
  adminBiometricEnabled: true,
  activities: [
    { id: "1", title: "דף היומי בהלכה", subtitle: "הרב יוחנן ישועה שליט\"א", time: "18:45" },
    { id: "2", title: "דף יומי", subtitle: "הרב יוסף כהן שליט\"א", time: "19:30" },
    { id: "3", title: "שיעור חדש", subtitle: "הרב יוסף כהן שליט\"א", time: "19:30" },
    { id: "4", title: "עמוד יומי", subtitle: "הרב יוחנן ישועה שליט\"א", time: "20:30" }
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
  ],
  kollelHeaderType: 'default',

  // Kiosk mode defaults
  enableKioskOverlay: false,
  kioskFile: null,
  kioskDuration: 15,
  kioskInterval: 60,

  // Shabbat Clock defaults
  enableShabbatClock: false,
  shabbatClockEvents: [],

  // Shabbat Sponsor defaults
  enableShabbatSponsor: false,
  shabbatSponsorDays: [5, 6],
  shabbatSponsorTitle: "נציב השבת",
  shabbatSponsorName: "",
  shabbatSponsorText: "",
  shabbatSponsorFile: null
};

export const COORDINATES = {
  MODIIN_ILLIT: {
    lat: 31.9333,
    lng: 35.0441
  }
};
