import { ComplexZmanimCalendar, GeoLocation, HebrewDateFormatter, JewishDate } from 'kosher-zmanim';
import { addMinutes, format, subMinutes } from 'date-fns';
import { SynagogueSettings, PrayerTime } from '../types';

export function getHebrewDate(date: Date): string {
  const jewishDate = new JewishDate(date);
  const formatter = new HebrewDateFormatter();
  formatter.setHebrewFormat(true);
  return formatter.format(jewishDate);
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
      // Day of week filter
      if (prayer.days && prayer.days.length > 0) {
        if (!prayer.days.includes(date.getDay())) {
          return; // Skip if today is not an active day for this prayer
        }
      }

      if (prayer.isDynamic && prayer.dynamicBase) {
        let baseTime: Date | null = null;
        switch (prayer.dynamicBase) {
          case 'sunset': baseTime = calendar.getSunset(); break;
          case 'sunrise': baseTime = calendar.getSunrise(); break;
          case 'netz': baseTime = calendar.getSunrise(); break; // Simplified
          case 'chatzot': baseTime = calendar.getChatzos(); break;
        }
        
        if (baseTime) {
          const calculatedTime = addMinutes(baseTime, prayer.offsetMinutes || 0);
          times.push({ 
            ...prayer, 
            time: format(calculatedTime, 'HH:mm') 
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
    // 1. Day of week filter
    if (act.days && act.days.length > 0) {
      if (!act.days.includes(date.getDay())) {
        return; // skip if today is not in active days for this activity/lesson
      }
    }
    
    // 2. Dynamic time calculation
    let calculatedTime = act.time || "";
    if (act.isDynamic && act.dynamicBase) {
      let baseTime: Date | null = null;
      switch (act.dynamicBase) {
        case 'sunset': baseTime = calendar.getSunset(); break;
        case 'sunrise': baseTime = calendar.getSunrise(); break;
        case 'netz': baseTime = calendar.getSunrise(); break;
        case 'chatzot': baseTime = calendar.getChatzos(); break;
      }
      if (baseTime) {
        const computed = addMinutes(baseTime, act.offsetMinutes || 0);
        calculatedTime = format(computed, 'HH:mm');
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
