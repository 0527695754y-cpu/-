import { useEffect, useState } from 'react';
import mammoth from 'mammoth';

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
}

export default function FileInlineRenderer({ 
  fileData, 
  orientation,
  pdfPageMode = 'all',
  pdfSpecificPage = 1
}: FileInlineRendererProps) {
  const [htmlContent, setHtmlContent] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [errorObj, setErrorObj] = useState<string>('');

  const name = fileData.name.toLowerCase();
  const isImage = fileData.type.startsWith('image/') || fileData.base64?.startsWith('data:image/');
  const isPdf = fileData.type === 'application/pdf' || name.endsWith('.pdf');
  const isDocx = name.endsWith('.docx') || name.endsWith('.doc');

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
            // Mammoth wraps text appropriately. We will inject it.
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

  if (isImage && fileData.base64) {
    return (
      <div className="w-full bg-white/40 flex items-center justify-center p-1 border-b border-stone-200/50">
        <img 
          src={fileData.base64} 
          alt={fileData.name} 
          className="w-full h-auto object-contain rounded-xl shadow-sm transition-transform duration-300"
          referrerPolicy="no-referrer"
        />
      </div>
    );
  }

  if (isPdf && fileData.base64) {
    const isSinglePage = pdfPageMode === 'single';
    const pdfParams = isSinglePage ? `page=${pdfSpecificPage || 1}&toolbar=0&navpanes=0` : 'toolbar=0&navpanes=0';
    
    // Show PDF in an embedded aspect ratio view or taller scrolling viewport depending on setting
    return (
      <div 
        className={`w-full bg-white border-b border-stone-200/50 overflow-hidden rounded-t-xl relative ${
          isSinglePage 
            ? (orientation === 'landscape' ? 'aspect-[1.414/1]' : 'aspect-[1/1.414]')
            : 'h-[700px] md:h-[1000px] lg:h-[1200px]'
        }`}
      >
        <iframe 
          src={`${fileData.base64}#${pdfParams}`}
          title={fileData.name}
          className="w-full h-full border-none"
        />
      </div>
    );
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
      <div className="w-full bg-white/95 text-stone-900 border-b border-stone-200/50 p-4 md:p-6 leading-relaxed text-right font-serif shadow-inner">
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

  // Fallback for other file types
  return (
    <div className="w-full bg-[#faf6ea]/60 p-6 flex flex-col items-center justify-center border-b border-stone-200/50">
      <span className="text-3xl">📁</span>
      <span className="text-[11px] font-extrabold text-stone-700 mt-2 truncate w-full text-center px-4" dir="ltr">
        {fileData.name}
      </span>
    </div>
  );
}
