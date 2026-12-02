import { ComplexZmanimCalendar, GeoLocation, HebrewDateFormatter, JewishDate, JewishCalendar, Parsha } from 'kosher-zmanim';
import { SynagogueSettings, PrayerTime } from '../types';
import { format } from 'date-fns';
import { he } from 'date-fns/locale';

export function isAfterSunset(date: Date, settings: SynagogueSettings): boolean {
  try {
    const geoLocation = new GeoLocation(
      settings.city || "Jerusalem",
      settings.latitude || 31.77196,
      settings.longitude || 35.21702,
      0, // Elevation
      "Asia/Jerusalem"
    );
    const calendar = new ComplexZmanimCalendar(geoLocation);
    calendar.setDate(date);
    const sunset = calendar.getSunset();
    if (sunset) {
      const sunsetJS = typeof sunset.toJSDate === 'function' ? sunset.toJSDate() : new Date(sunset);
      return date.getTime() >= sunsetJS.getTime();
    }
  } catch (e) {
    console.error("Error in isAfterSunset:", e);
  }
  return false;
}

export function isAfterShabbatExit(date: Date, settings: SynagogueSettings): boolean {
  try {
    const geoLocation = new GeoLocation(
      settings.city || "Jerusalem",
      settings.latitude || 31.77196,
      settings.longitude || 35.21702,
      0, // Elevation
      "Asia/Jerusalem"
    );
    const calendar = new ComplexZmanimCalendar(geoLocation);
    calendar.setDate(date);
    const sunset = calendar.getSunset();
    if (sunset) {
      const sunsetJS = typeof sunset.toJSDate === 'function' ? sunset.toJSDate() : new Date(sunset);
      const offsetMinutes = settings.motzaeiShabbatMaarivOffset !== undefined ? settings.motzaeiShabbatMaarivOffset : 40;
      const tzeitJS = new Date(sunsetJS.getTime() + offsetMinutes * 60 * 1000);
      return date.getTime() >= tzeitJS.getTime();
    }
  } catch (e) {
    console.error("Error in isAfterShabbatExit:", e);
  }
  return false;
}

export function getHalakhicDate(date: Date, settings: SynagogueSettings): Date {
  const wDay = date.getDay(); // 0-6 (0 = Sunday, 5 = Friday, 6 = Saturday)
  if (wDay === 5) { // Friday
    if (isAfterSunset(date, settings)) {
      // Transitions to Shabbat
      return new Date(date.getTime() + 24 * 60 * 60 * 1000);
    }
  } else if (wDay === 6) { // Saturday
    if (isAfterShabbatExit(date, settings)) {
      // Transitions to Sunday (Motzaei Shabbat)
      return new Date(date.getTime() + 24 * 60 * 60 * 1000);
    }
  }
  // Throughout the rest of the week (Sun-Thu), the day changes at 00:00 standard midnight
  return date;
}

export interface DisplayDateInfo {
  weekdayName: string;
  secularDateStr: string;
  hebrewDateStr: string;
}

export function getDisplayDateInfo(date: Date, settings: SynagogueSettings): DisplayDateInfo {
  const wDay = date.getDay();
  let weekdayName = "";
  let secularDateToFormat = date;
  let hebrewDateToFormat = date;

  if (wDay === 5) { // Friday
    if (isAfterSunset(date, settings)) {
      weekdayName = "שבת קודש";
      secularDateToFormat = new Date(date.getTime() + 24 * 60 * 60 * 1000);
      hebrewDateToFormat = secularDateToFormat;
    } else {
      weekdayName = "יום שישי";
      secularDateToFormat = date;
      hebrewDateToFormat = date;
    }
  } else if (wDay === 6) { // Saturday
    if (isAfterShabbatExit(date, settings)) {
      weekdayName = "מוצאי שבת";
      secularDateToFormat = date;
      hebrewDateToFormat = new Date(date.getTime() + 24 * 60 * 60 * 1000);
    } else {
      weekdayName = "שבת קודש";
      secularDateToFormat = date;
      hebrewDateToFormat = date;
    }
  } else {
    // Sunday-Thursday
    const dayNames = ["יום ראשון", "יום שני", "יום שלישי", "יום רביעי", "יום חמישי"];
    weekdayName = dayNames[wDay] || "";
    secularDateToFormat = date;
    hebrewDateToFormat = date;
  }

  const secularDateStr = format(secularDateToFormat, 'd MMM yyyy', { locale: he });
  const hebrewDateStr = getHebrewDate(hebrewDateToFormat);

  return {
    weekdayName,
    secularDateStr,
    hebrewDateStr
  };
}

export function getHebrewDate(date: Date, settings?: SynagogueSettings): string {
  const targetDate = settings ? getHalakhicDate(date, settings) : date;
  const jewishDate = new JewishDate(targetDate);
  const formatter = new HebrewDateFormatter();
  formatter.setHebrewFormat(true);
  return formatter.format(jewishDate);
}

// Combined parshiot: the library joins them with a space ("ויקהל פקודי"),
// which is ambiguous for names that contain a space ("אחרי מות קדושים").
// We show them joined with a hyphen.
const COMBINED_PARSHIOT: Partial<Record<Parsha, string>> = {
  [Parsha.VAYAKHEL_PEKUDEI]: 'ויקהל-פקודי',
  [Parsha.TAZRIA_METZORA]: 'תזריע-מצרע',
  [Parsha.ACHREI_MOS_KEDOSHIM]: 'אחרי מות-קדושים',
  [Parsha.BEHAR_BECHUKOSAI]: 'בהר-בחקתי',
  [Parsha.CHUKAS_BALAK]: 'חוקת-בלק',
  [Parsha.MATOS_MASEI]: 'מטות-מסעי',
  [Parsha.NITZAVIM_VAYEILECH]: 'נצבים-וילך',
};

/**
 * Returns the weekly parsha (Israel schedule) of the upcoming Shabbat, e.g. "וישב".
 * On Shabbat itself it returns that Shabbat's parsha until Shabbat ends
 * (per isAfterShabbatExit), then switches to the following Shabbat.
 * Returns '' when the upcoming Shabbat has no regular parsha (Yom Tov / Chol Hamoed).
 */
export function getWeeklyParsha(date: Date, settings?: SynagogueSettings): string {
  try {
    const wDay = date.getDay(); // 0 = Sunday ... 6 = Saturday
    let daysUntilShabbat = (6 - wDay + 7) % 7;
    if (wDay === 6 && isAfterShabbatExit(date, settings ?? ({} as SynagogueSettings))) {
      daysUntilShabbat = 7;
    }
    // Noon avoids any DST / midnight edge cases when building the date
    const shabbat = new Date(date.getFullYear(), date.getMonth(), date.getDate() + daysUntilShabbat, 12, 0, 0);

    const calendar = new JewishCalendar(shabbat);
    calendar.setInIsrael(true);
    const parsha = calendar.getParsha();
    if (parsha === Parsha.NONE) return '';

    const combined = COMBINED_PARSHIOT[parsha];
    if (combined) return combined;

    const formatter = new HebrewDateFormatter();
    formatter.setHebrewFormat(true);
    return formatter.formatParsha(calendar).trim();
  } catch (e) {
    console.error("Error in getWeeklyParsha:", e);
    return '';
  }
}

export function calculatePrayerTimes(date: Date, settings: SynagogueSettings): PrayerTime[] {
  const geoLocation = new GeoLocation(
    settings.city,
    settings.latitude,
    settings.longitude,
    0, // Elevation
    "Asia/Jerusalem"
  );
  
  const calendar = new ComplexZmanimCalendar(geoLocation);
  calendar.setDate(date);

  const sunset = calendar.getSunset();
  if (!sunset) return [];

  const times: PrayerTime[] = [];

  // Custom Prayers
  if (settings.customPrayers && settings.customPrayers.length > 0) {
    settings.customPrayers.forEach(prayer => {
      // Day of week filter: Shabbat services (index 6) are displayed on Friday (index 5) as well
      if (prayer.days && prayer.days.length > 0) {
        const isTodayActive = prayer.days.includes(date.getDay()) || 
                              (date.getDay() === 5 && prayer.days.includes(6));
        if (!isTodayActive) {
          return; // Skip if today is not an active day for this prayer
        }
      }

      if (prayer.isDynamic && prayer.dynamicBase) {
        // If this is a Shabbat-only prayer (day 6) being displayed on Friday (day 5), 
        // calculate its solar event times for Saturday (tomorrow)
        let targetCal = calendar;
        if (date.getDay() === 5 && !prayer.days.includes(5) && prayer.days.includes(6)) {
          const satDate = new Date(date.getTime() + 24 * 60 * 60 * 1000);
          targetCal = new ComplexZmanimCalendar(geoLocation);
          targetCal.setDate(satDate);
        }

        let baseTime: any = null;
        switch (prayer.dynamicBase) {
          case 'sunset': baseTime = targetCal.getSunset(); break;
          case 'sunrise': baseTime = targetCal.getSunrise(); break;
          case 'netz': baseTime = targetCal.getSunrise(); break; // Simplified
          case 'chatzot': baseTime = targetCal.getChatzos(); break;
        }
        
        if (baseTime) {
          const baseInJerusalem = baseTime.setZone("Asia/Jerusalem");
          const calculatedTime = baseInJerusalem.plus({ minutes: prayer.offsetMinutes || 0 });
          times.push({ 
            ...prayer, 
            time: calculatedTime.toFormat('HH:mm') 
          });
        }
      } else {
        times.push({ ...prayer });
      }
    });
  }

  // Sort by time
  return times.sort((a, b) => a.time.localeCompare(b.time));
}

export function calculateActivities(date: Date, settings: SynagogueSettings) {
  if (!settings.activities || settings.activities.length === 0) return [];
  
  const geoLocation = new GeoLocation(
    settings.city,
    settings.latitude,
    settings.longitude,
    0, // Elevation
    "Asia/Jerusalem"
  );
  
  const calendar = new ComplexZmanimCalendar(geoLocation);
  calendar.setDate(date);
  
  const results: any[] = [];
  
  settings.activities.forEach(act => {
    // Shabbat activities (index 6) are displayed on Friday (index 5) as well
    if (act.days && act.days.length > 0) {
      const isTodayActive = act.days.includes(date.getDay()) || 
                            (date.getDay() === 5 && act.days.includes(6));
      if (!isTodayActive) {
        return; // skip if today is not in active days for this activity/lesson
      }
    }
    
    // 2. Dynamic time calculation
    let calculatedTime = act.time || "";
    if (act.isDynamic && act.dynamicBase) {
      // If this is a Shabbat-only activity (day 6) being displayed on Friday (day 5), 
      // calculate its solar event times for Saturday (tomorrow)
      let targetCal = calendar;
      if (date.getDay() === 5 && !act.days.includes(5) && act.days.includes(6)) {
        const satDate = new Date(date.getTime() + 24 * 60 * 60 * 1000);
        targetCal = new ComplexZmanimCalendar(geoLocation);
        targetCal.setDate(satDate);
      }

      let baseTime: any = null;
      switch (act.dynamicBase) {
        case 'sunset': baseTime = targetCal.getSunset(); break;
        case 'sunrise': baseTime = targetCal.getSunrise(); break;
        case 'netz': baseTime = targetCal.getSunrise(); break;
        case 'chatzot': baseTime = targetCal.getChatzos(); break;
      }
      if (baseTime) {
        const baseInJerusalem = baseTime.setZone("Asia/Jerusalem");
        const computed = baseInJerusalem.plus({ minutes: act.offsetMinutes || 0 });
        calculatedTime = computed.toFormat('HH:mm');
      }
    }
    
    results.push({
      ...act,
      calculatedTime: calculatedTime
    });
  });
  
  // Sort by calculatedTime if possible
  return results.sort((a, b) => {
    const timeA = a.calculatedTime || "99:99";
    const timeB = b.calculatedTime || "99:99";
    return timeA.localeCompare(timeB);
  });
}
