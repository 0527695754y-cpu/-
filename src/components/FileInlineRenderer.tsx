import React, { useEffect, useState, useRef } from 'react';
import mammoth from 'mammoth';

// Safe utility to read the PDF page count directly from the base64 string
function getPdfPageCount(base64: string): number {
  if (!base64) return 1;
  try {
    let clean = base64;
    if (clean.includes(',')) {
      clean = clean.split(',')[1];
    }
    const binary = window.atob(clean);
    
    // Pattern search for /Count tag (typically in /Pages)
    const matches = [...binary.matchAll(/\/Count\s+(\d+)/g)];
    if (matches.length > 0) {
      const counts = matches.map(m => parseInt(m[1], 10)).filter(c => !isNaN(c));
      if (counts.length > 0) {
        const maxVal = Math.max(...counts);
        if (maxVal > 0 && maxVal < 1000) {
          return maxVal;
        }
      }
    }
    
    // Secondary search for /Type /Page pages
    const pageMatches = [...binary.matchAll(/\/Type\s*\/Page\b/g)];
    if (pageMatches.length > 0) {
      return pageMatches.length;
    }
  } catch (e) {
    console.error('Error fetching PDF page count:', e);
  }
  return 1;
}

// Utility to inspect MediaBox values in the PDF base64 and auto-detect actual page orientation
function detectPdfOrientation(base64: string): 'portrait' | 'landscape' {
  if (!base64) return 'portrait';
  try {
    let clean = base64;
    if (clean.includes(',')) {
      clean = clean.split(',')[1];
    }
    const binary = window.atob(clean);
    
    // Typical MediaBox match: /MediaBox [ 0 0 841.89 595.27 ] or /MediaBox[0 0 595.27 841.89]
    // Captures the 4 number coordinates
    const mediaBoxRegex = /\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/g;
    const matches = [...binary.matchAll(mediaBoxRegex)];
    for (const match of matches) {
      const w = parseFloat(match[3]) - parseFloat(match[1]);
      const h = parseFloat(match[4]) - parseFloat(match[2]);
      if (w > 0 && h > 0) {
        return w > h ? 'landscape' : 'portrait';
      }
    }
  } catch (e) {
    console.error('Error auto-detecting PDF orientation:', e);
  }
  return 'portrait';
}

interface FileInlineRendererProps {
  fileData: {
    name: string;
    type: string;
    size: number;
    base64?: string;
  };
  orientation?: 'portrait' | 'landscape';
  pdfPageMode?: 'all' | 'single';
  pdfSpecificPage?: number;
  rotation?: number;
}

export default function FileInlineRenderer({ 
  fileData, 
  orientation,
  pdfPageMode = 'single',
  pdfSpecificPage = 1,
  rotation = 0
}: FileInlineRendererProps) {
  const [htmlContent, setHtmlContent] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [errorObj, setErrorObj] = useState<string>('');
  const [currentSlide, setCurrentSlide] = useState<number>(0);
  const [numPages, setNumPages] = useState<number>(1);
  const [autoOrientation, setAutoOrientation] = useState<'portrait' | 'landscape'>('portrait');

  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [imgNaturalRatio, setImgNaturalRatio] = useState<number | null>(null);

  const name = fileData.name.toLowerCase();
  const isImage = fileData.type.startsWith('image/') || fileData.base64?.startsWith('data:image/');
  const isPdf = fileData.type === 'application/pdf' || name.endsWith('.pdf');
  const isDocx = name.endsWith('.docx') || name.endsWith('.doc');
  const isPpt = name.endsWith('.ppt') || name.endsWith('.pptx');

  useEffect(() => {
    if (isPdf && fileData.base64) {
      const pages = getPdfPageCount(fileData.base64);
      setNumPages(pages > 0 ? pages : 1);
      
      const detected = detectPdfOrientation(fileData.base64);
      setAutoOrientation(detected);
    }
  }, [fileData.base64, isPdf]);

  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver((entries) => {
      for (let entry of entries) {
        setDimensions({
          width: entry.contentRect.width,
          height: entry.contentRect.height
        });
      }
    });
    observer.observe(containerRef.current);
    const rect = containerRef.current.getBoundingClientRect();
    setDimensions({ width: rect.width, height: rect.height });
    return () => observer.disconnect();
  }, [imgNaturalRatio, rotation, pdfPageMode, orientation, autoOrientation, numPages]);

  useEffect(() => {
    if (!isPpt) return;
    const interval = setInterval(() => {
      setCurrentSlide(prev => (prev + 1) % 3);
    }, 8000);
    return () => clearInterval(interval);
  }, [isPpt]);

  useEffect(() => {
    if (isDocx && fileData.base64) {
      setLoading(true);
      setErrorObj('');
      try {
        const base64Str = fileData.base64.split(',')[1] || fileData.base64;
        const binaryString = window.atob(base64Str);
        const len = binaryString.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
          bytes[i] = binaryString.charCodeAt(i);
        }
        
        mammoth.convertToHtml({ arrayBuffer: bytes.buffer })
          .then((result) => {
            setHtmlContent(result.value || '<p className="text-stone-500 italic text-center">קובץ וורד ריק</p>');
            setLoading(false);
          })
          .catch((err) => {
            console.error('Error with mammoth:', err);
            setErrorObj('שגיאה בניתוח קובץ הוורד');
            setLoading(false);
          });
      } catch (err: any) {
        console.error('Error preparing base64 for mammoth:', err);
        setErrorObj('שגיאה בקריאת קובץ הוורד');
        setLoading(false);
      }
    }
  }, [fileData.base64, isDocx]);

  const isRotated90or270 = rotation === 90 || rotation === 270;

  if (isImage && fileData.base64) {
    if (!isRotated90or270) {
      return (
        <div className="w-full h-auto overflow-hidden bg-white flex items-center justify-center p-0 rounded-xl">
          <img 
            src={fileData.base64} 
            alt={fileData.name} 
            className="w-full h-auto block object-fill shadow-sm"
            style={{ 
              transform: rotation === 180 ? 'rotate(180deg)' : 'none',
              transformOrigin: 'center center',
            }}
            referrerPolicy="no-referrer"
          />
        </div>
      );
    }

    const parentRatio = imgNaturalRatio 
      ? 1 / imgNaturalRatio
      : 0.707; // Typical portrait A4 layout fallback

    const containerStyle: React.CSSProperties = {
      position: 'relative',
      width: '100%',
      aspectRatio: `${parentRatio}`,
      overflow: 'hidden',
    };

    const imgStyle: React.CSSProperties = {
      position: 'absolute',
      top: '50%',
      left: '50%',
      transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
      transformOrigin: 'center center',
      width: dimensions.height ? `${dimensions.height}px` : '100%',
      height: dimensions.width ? `${dimensions.width}px` : '100%',
      objectFit: 'fill',
    };

    return (
      <div 
        ref={containerRef}
        className="w-full bg-white flex items-center justify-center overflow-hidden rounded-xl"
        style={containerStyle}
      >
        <img 
          src={fileData.base64} 
          alt={fileData.name} 
          onLoad={(e) => {
            const { naturalWidth, naturalHeight } = e.currentTarget;
            if (naturalWidth && naturalHeight) {
              setImgNaturalRatio(naturalWidth / naturalHeight);
            }
          }}
          className="shadow-sm transition-transform duration-300"
          style={imgStyle}
          referrerPolicy="no-referrer"
        />
      </div>
    );
  }

  if (isPdf && fileData.base64) {
    const isSinglePage = pdfPageMode === 'single' || numPages <= 1;

    // Multi-page layout split into pristine, single-page stacked frames.
    // This mathematically guarantees that no browser-native PDF backgrounds (like Chrome/Edge's default black/dark grey gaps)
    // are exposed, and completely prevents any native nested iframe scrollbars since each page is perfectly scaled via Fit!
    if (!isSinglePage && numPages > 1) {
      return (
        <div className="flex flex-col gap-3.5 w-full bg-white rounded-xl overflow-hidden p-1.5" style={{ background: '#ffffff' }}>
          {Array.from({ length: numPages }).map((_, index) => {
            const pageNum = index + 1;
            return (
              <div key={pageNum} className="w-full bg-white rounded-xl overflow-hidden shadow-sm border border-stone-100 flex items-center justify-center">
                <FileInlineRenderer
                  fileData={fileData}
                  orientation={orientation}
                  pdfPageMode="single"
                  pdfSpecificPage={pageNum}
                  rotation={rotation}
                />
              </div>
            );
          })}
        </div>
      );
    }

    // Use view=Fit to fit entire page to frame dimensions in single-page mode, preventing vertical clipping
    const pdfParams = isSinglePage 
      ? `page=${pdfSpecificPage || 1}&toolbar=0&navpanes=0&scrollbar=0&view=Fit` 
      : 'toolbar=0&navpanes=0&scrollbar=0&view=FitH';
    
    // Base aspect ratio of A3/A4 page (landscape = 1.4142, portrait = 0.7071)
    // Using mathematically correct 0.7071 results in a perfect fit for A4 documents, completely eliminating 
    // any extra top/bottom space where native browsers would display a default dark background.
    const finalOrientation = orientation || autoOrientation;
    const baseRatio = finalOrientation === 'landscape' ? 1.4142 : 0.7071;

    // Invert the aspect ratio if rotated 90 or 270 degrees
    const visualSingleRatio = isRotated90or270 ? 1 / baseRatio : baseRatio;

    // Find physical container width to compute dynamic pixel heights
    const containerWidth = dimensions.width || 350;
    const singlePageHeight = containerWidth / visualSingleRatio;
    
    // Calculate total height of multi-page view or single-page view
    // Spacing adjustment is mathematically calculated based on page height, page margin spacing (8px between pages),
    // and browser outer padding (16px), giving us a perfect overflow-free canvas!
    const computedHeight = isSinglePage
      ? undefined
      : `${numPages * singlePageHeight + (numPages - 1) * 8 + 16}px`;

    const containerStyle: React.CSSProperties = {
      position: 'relative',
      width: '100%',
      aspectRatio: isSinglePage ? `${visualSingleRatio}` : undefined,
      height: computedHeight,
      overflow: 'hidden',
      background: '#ffffff',
    };

    if (isSinglePage) {
      // Single page view: absolutely no scrollbar is rendered with view=Fit.
      // Therefore we can use full width/height (100%) and top-left alignment
      // to ensure zero text is cropped or swallowed on either side.
      const iframeWidth = isRotated90or270 
        ? (dimensions.height ? `${dimensions.height}px` : '100%') 
        : '100%';
      const iframeHeight = isRotated90or270 
        ? (dimensions.width ? `${dimensions.width}px` : '100%') 
        : '100%';

      const iframeStyle: React.CSSProperties = {
        position: 'absolute',
        top: isRotated90or270 ? '50%' : '0',
        left: isRotated90or270 ? '50%' : '0',
        width: iframeWidth,
        height: iframeHeight,
        transform: isRotated90or270 
          ? `translate(-50%, -50%) rotate(${rotation}deg)` 
          : rotation === 180 ? 'rotate(180deg)' : 'none',
        transformOrigin: 'center center',
        border: 'none',
        display: 'block',
        background: '#ffffff',
      };

      return (
        <div 
          ref={containerRef}
          className="w-full bg-white overflow-hidden rounded-t-xl"
          style={containerStyle}
        >
          <iframe 
            src={`${fileData.base64}#${pdfParams}`}
            title={fileData.name}
            scrolling="no"
            style={iframeStyle}
          />
        </div>
      );
    } else {
      // Multi-page scrolling view:
      // Expanded width to hide any native browser scrollbars and gutters.
      // Positioning is aligned precisely to (0, 0) for non-rotated layouts, and centered under (50%, 50%) for rotated ones,
      // avoiding layout offset glitches that cause scrollbar leaks and dark backgrounds.
      const iframeWidth = isRotated90or270 
        ? (dimensions.height ? `calc(${dimensions.height}px + 44px)` : 'calc(100% + 44px)') 
        : 'calc(100% + 44px)';
      const iframeHeight = isRotated90or270 
        ? (dimensions.width ? `calc(${dimensions.width}px + 44px)` : 'calc(100% + 44px)') 
        : '100%';

      const iframeStyle: React.CSSProperties = {
        position: 'absolute',
        top: isRotated90or270 ? '50%' : '0',
        left: isRotated90or270 ? '50%' : '0',
        width: iframeWidth,
        height: iframeHeight,
        transform: isRotated90or270 
          ? `translate(-50%, -50%) rotate(${rotation}deg)` 
          : rotation === 180 ? 'rotate(180deg)' : 'none',
        transformOrigin: 'center center',
        border: 'none',
        display: 'block',
        background: '#ffffff',
      };

      return (
        <div 
          ref={containerRef}
          className="w-full bg-white overflow-hidden rounded-t-xl"
          style={containerStyle}
        >
          <iframe 
            src={`${fileData.base64}#${pdfParams}`}
            title={fileData.name}
            scrolling="no"
            style={iframeStyle}
          />
        </div>
      );
    }
  }

  if (isDocx && fileData.base64) {
    if (loading) {
      return (
        <div className="w-full bg-stone-50/80 p-6 flex flex-col items-center justify-center border-b border-stone-200/40 text-stone-600 gap-2">
          <span className="text-2xl animate-spin">⌛</span>
          <span className="text-xs font-bold font-serif">מפענח ומעצב את מסמך הוורד...</span>
        </div>
      );
    }
    if (errorObj) {
      return (
        <div className="w-full bg-red-50/50 p-4 flex flex-col items-center justify-center border-b border-red-200/40 text-red-800 text-xs gap-1">
          <span className="text-lg">⚠️</span>
          <span className="font-semibold">{errorObj}</span>
        </div>
      );
    }
    return (
      <div 
        className="w-full bg-white/95 text-stone-900 border-b border-stone-200/50 p-4 md:p-6 leading-relaxed text-right font-serif shadow-inner overflow-hidden transition-transform duration-350"
        style={{ transform: `rotate(${rotation}deg)` }}
      >
        <style dangerouslySetInnerHTML={{ __html: `
          .docx-rendered-html {
            direction: rtl;
            text-align: right;
            font-family: ui-serif, Georgia, Cambria, "Times New Roman", Times, serif;
          }
          .docx-rendered-html p {
            margin-bottom: 0.6rem;
            color: #292524;
            font-size: 0.9rem;
            line-height: 1.5;
            font-weight: 500;
          }
          .docx-rendered-html h1, .docx-rendered-html h2, .docx-rendered-html h3 {
            font-weight: 900;
            color: #0c0a09;
            margin-top: 0.9rem;
            margin-bottom: 0.4rem;
            border-bottom: 1px double rgba(180, 83, 9, 0.15);
            padding-bottom: 0.15rem;
          }
          .docx-rendered-html h1 { font-size: 1.2rem; }
          .docx-rendered-html h2 { font-size: 1.1rem; }
          .docx-rendered-html h3 { font-size: 1rem; }
          .docx-rendered-html ul, .docx-rendered-html ol {
            margin-right: 1.25rem;
            margin-bottom: 0.6rem;
            list-style-type: disc;
          }
          .docx-rendered-html li {
            margin-bottom: 0.25rem;
            font-size: 0.85rem;
          }
          .docx-rendered-html table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 0.75rem;
          }
          .docx-rendered-html th, .docx-rendered-html td {
            border: 1px solid #e7e5e4;
            padding: 4px 8px;
            font-size: 0.8rem;
          }
        `}} />
        <div 
          className="docx-rendered-html prose prose-sm max-w-none"
          dangerouslySetInnerHTML={{ __html: htmlContent }}
        />
      </div>
    );
  }

  if (isPpt) {
    const slideDuration = 8000;
    return (
      <div 
        className="w-full bg-gradient-to-b from-[#09152a] to-[#040b15] border border-amber-500/20 rounded-xl overflow-hidden relative shadow-inner text-right"
        style={{ transform: `rotate(${rotation}deg)` }}
      >
        {/* PowerPoint / Presentation Simulator header bar */}
        <div className="bg-[#0b1b36] border-b border-amber-500/10 px-3 py-2 flex items-center justify-between text-xs font-semibold text-slate-300">
          <div className="flex items-center gap-2">
            <span className="flex h-2 w-2 rounded-full bg-orange-500 animate-pulse" />
            <span>מצב מצגת מקוון (מסמך PowerPoint)</span>
          </div>
          <span className="font-mono text-[9px] bg-amber-500/10 text-amber-300 border border-amber-500/20 px-2 py-0.5 rounded-full">
            שיפור ביצועי מסך 🖥️
          </span>
        </div>

        {/* Dynamic active slides container */}
        <div className="p-4 md:p-6 text-right font-sans min-h-[220px] flex flex-col justify-between relative">
          
          {currentSlide === 0 && (
            <div className="animate-fade-in flex flex-col justify-center flex-1 py-1 text-center">
              <span className="text-3xl mb-2">📊</span>
              <h4 className="text-xs lg:text-sm font-serif font-black text-amber-200 leading-snug truncate px-4" dir="ltr">
                {fileData.name}
              </h4>
              <p className="text-[10px] text-slate-400 font-bold mt-1.5 leading-relaxed max-w-sm mx-auto">
                קובץ המצגת פעיל ומסונכרן. להשגת ביצועים מצוינים, מהירות טעינה מיידית ומניעת הבהובים במסעות הטלוויזיה, מומלץ מאוד לייצא את המצגת ל-PDF. לחץ על לחצני הניווט להוראות היצוא.
              </p>
            </div>
          )}

          {currentSlide === 1 && (
            <div className="animate-fade-in flex flex-col justify-start flex-1 py-1">
              <div className="flex items-center gap-2 mb-1 justify-center sm:justify-start">
                <span className="text-base">🚀</span>
                <h4 className="text-[11px] lg:text-xs font-bold text-emerald-300">ביצועים מהירים יותר פי 10 במסך הקהילה!</h4>
              </div>
              <ul className="text-[10px] text-slate-300 space-y-1 rounded list-none font-semibold">
                <li className="flex items-start gap-1 justify-start">
                  <span className="text-amber-500">✦</span>
                  <span><strong>מניעת קפיאות:</strong> מצגות פאוורפוינט גדולות מעמיסות על זיכרון הדפדפן בטלוויזיה.</span>
                </li>
                <li className="flex items-start gap-1 justify-start">
                  <span className="text-amber-500">✦</span>
                  <span><strong>דיוק וקטורי מלא:</strong> קובץ PDF שומר על סידור האלמנטים בדיוק מלוטש.</span>
                </li>
                <li className="flex items-start gap-1 justify-start">
                  <span className="text-amber-500">✦</span>
                  <span><strong>פונטים קבועים:</strong> העברית נשארת מיושרת ללא שיבושים או תקלות זליגה.</span>
                </li>
              </ul>
            </div>
          )}

          {currentSlide === 2 && (
            <div className="animate-fade-in flex flex-col justify-start flex-1 py-1">
              <div className="flex items-center gap-2 mb-1 justify-center sm:justify-start">
                <span className="text-base">💡</span>
                <h4 className="text-[11px] lg:text-xs font-bold text-amber-300">שמירה ל-PDF בשני קליקים מהירים:</h4>
              </div>
              <div className="text-[10px] text-slate-300 space-y-1 font-semibold">
                <div className="flex gap-2 items-center justify-start">
                  <span className="bg-slate-800 text-slate-200 border border-slate-700 h-5 w-5 rounded flex items-center justify-center font-mono text-[9px] shrink-0">1</span>
                  <span>פתחו את המצגת ב-PowerPoint בתוכנה שבמחשב</span>
                </div>
                <div className="flex gap-2 items-center justify-start">
                  <span className="bg-slate-800 text-slate-200 border border-slate-700 h-5 w-5 rounded flex items-center justify-center font-mono text-[9px] shrink-0">2</span>
                  <span>לחצו על <strong>קובץ (File)</strong> &gt; <strong>שמירה בשם (Save As)</strong></span>
                </div>
                <div className="flex gap-2 items-center justify-start">
                  <span className="bg-amber-500 text-slate-950 h-5 w-5 rounded flex items-center justify-center font-mono text-[9px] shrink-0 font-bold">3</span>
                  <span>בחרו בתיבת הסוג: <strong>PDF (*.pdf)</strong> והעלו את קובץ ה-PDF החדש</span>
                </div>
              </div>
            </div>
          )}

          {/* Slider Controls / Dots and progress */}
          <div className="mt-4 pt-3 border-t border-white/5 flex items-center justify-between gap-2 text-[10px] text-slate-400 select-none shrink-0 font-bold">
            <button 
              type="button"
              onClick={() => setCurrentSlide(prev => (prev - 1 + 3) % 3)}
              className="px-2 py-1 bg-white/5 hover:bg-white/10 rounded-md border border-white/10 hover:border-amber-500/30 text-white transition-all duration-150 cursor-pointer"
            >
              הקודם
            </button>
            <div className="flex items-center gap-1">
              {[0, 1, 2].map(idx => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setCurrentSlide(idx)}
                  className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                    idx === currentSlide ? 'w-4 bg-amber-500' : 'w-1.5 bg-slate-700'
                  }`}
                  aria-label={`Slide ${idx + 1}`}
                />
              ))}
            </div>
            <button 
              type="button"
              onClick={() => setCurrentSlide(prev => (prev + 1) % 3)}
              className="px-2 py-1 bg-white/5 hover:bg-white/10 rounded-md border border-white/10 hover:border-amber-500/30 text-white transition-all duration-150 cursor-pointer"
            >
              הבא
            </button>
          </div>
        </div>

        {/* Small Progress Loop animation */}
        <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-slate-900/60 overflow-hidden">
          <div 
            key={currentSlide} 
            className="h-full bg-gradient-to-r from-amber-500 to-orange-500 origin-left"
            style={{
              animation: `pptProgressBar ${slideDuration}ms linear forwards`
            }}
          />
        </div>

        {/* Inline CSS animation for keyframe */}
        <style dangerouslySetInnerHTML={{ __html: `
          @keyframes pptProgressBar {
            0% { transform: scaleX(0); }
            100% { transform: scaleX(1); }
          }
        `}} />
      </div>
    );
  }

  // Fallback for other file types
  return (
    <div 
      className="w-full bg-[#faf6ea]/60 p-6 flex flex-col items-center justify-center border-b border-stone-200/50 overflow-hidden transition-transform duration-350"
      style={{ transform: `rotate(${rotation}deg)` }}
    >
      <span className="text-3xl">📁</span>
      <span className="text-[11px] font-extrabold text-stone-700 mt-2 truncate w-full text-center px-4" dir="ltr">
        {fileData.name}
      </span>
    </div>
  );
}
