import React from 'react';
import { PrayerTime, SynagogueSettings } from '../types';
import { Clock, Hourglass } from 'lucide-react';
import { motion } from 'motion/react';

interface PrayerCardProps {
  prayer: PrayerTime;
  isNext: boolean;
  countdownMinutes?: number;
  settings?: SynagogueSettings;
}

export const PrayerCard: React.FC<PrayerCardProps> = ({ prayer, isNext, countdownMinutes, settings }) => {
  const cardSize = settings?.cardSize || 'medium';
  
  const sizeClasses = {
    small: {
      header: 'p-1 md:p-3 text-xs md:text-lg',
      content: 'p-2 md:p-6',
      time: 'text-xl md:text-4xl'
    },
    medium: {
      header: 'p-2 md:p-6 text-sm md:text-2xl',
      content: 'p-4 md:p-10',
      time: 'text-3xl md:text-6xl'
    },
    large: {
      header: 'p-3 md:p-8 text-base md:text-3xl',
      content: 'p-6 md:p-14',
      time: 'text-4xl md:text-8xl'
    }
  }[cardSize];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={`relative overflow-hidden rounded-2xl md:rounded-3xl shadow-lg md:shadow-xl border md:border-2 transition-all duration-300 ${
        isNext 
          ? 'border-synagogue-gold ring-2 md:ring-4 ring-synagogue-gold/10 scale-[1.02] md:scale-[1.03] z-10' 
          : 'border-gray-100 hover:border-synagogue-gold/30 hover:shadow-2xl'
      }`}
      style={{ 
        backgroundColor: !isNext && settings?.cardBackgroundColor ? settings.cardBackgroundColor : undefined 
      }}
    >
      <div className={`${sizeClasses.header} text-center font-serif font-black border-b md:border-b-2 ${
        isNext ? 'bg-synagogue-primary text-synagogue-gold' : 'bg-gray-50 text-synagogue-primary'
      }`}>
        {prayer.name}
      </div>
      
      <div className={`${sizeClasses.content} flex flex-col items-center justify-center relative`}>
        <span className={`${sizeClasses.time} font-mono font-black tracking-tighter tabular-nums ${
          isNext ? 'text-synagogue-primary' : 'text-gray-800'
        }`}>
          {prayer.time}
        </span>
        <div className="flex items-center gap-1 md:gap-3 mt-1 md:mt-4">
          <Clock size={12} className={`md:hidden ${isNext ? 'text-synagogue-gold' : 'text-gray-300'}`} />
          <Clock size={16} className={`hidden md:block ${isNext ? 'text-synagogue-gold' : 'text-gray-300'}`} />
          <span className="text-[8px] md:text-[10px] uppercase font-black text-gray-400 tracking-widest leading-none">
            {prayer.isDynamic ? 'זמן משתנה' : 'זמן קבוע'}
          </span>
        </div>

        {countdownMinutes !== undefined && (
          <motion.div 
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="absolute -bottom-1 md:-bottom-2 bg-red-600 text-white px-2 md:px-4 py-1 md:py-2 rounded-full shadow-lg flex items-center gap-1 md:gap-2 z-20 border md:border-2 border-white"
          >
            <Hourglass size={10} className="md:hidden animate-spin-slow" />
            <Hourglass size={14} className="hidden md:block animate-spin-slow" />
            <span className="text-[10px] md:text-xs font-black">בעוד {countdownMinutes} דק'</span>
          </motion.div>
        )}
      </div>

      {isNext && (
        <div className="absolute top-0 right-0 bg-synagogue-gold text-synagogue-primary px-2 md:px-4 py-1 md:py-2 text-[8px] md:text-[10px] font-black uppercase tracking-widest rounded-bl-xl md:rounded-bl-2xl shadow-sm">
          הבא
        </div>
      )}
    </motion.div>
  );
};

export default PrayerCard;
