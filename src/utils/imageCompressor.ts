/**
 * Utility to compress and resize an image client-side using Canvas.
 * Supports jpeg and png, resizing to a max width/height while maintaining aspect ratio,
 * and compressing quality.
 */
export async function compressImageBase64(
  base64Str: string,
  maxWidth = 1200,
  maxHeight = 1200,
  quality = 0.75
): Promise<string> {
  return new Promise((resolve) => {
    // If it's not an image (e.g., pdf or docx, etc.), return as-is
    if (!base64Str.startsWith('data:image/')) {
      resolve(base64Str);
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        let width = img.width;
        let height = img.height;

        // Calculate new dimensions keeping aspect ratio
        if (width > maxWidth || height > maxHeight) {
          if (width > height) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          } else {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(base64Str);
          return;
        }

        // Draw image to canvas
        ctx.drawImage(img, 0, 0, width, height);

        // Convert to quality compressed base64 (jpeg produces much smaller file size for photos)
        const compressedBase64 = canvas.toDataURL('image/jpeg', quality);
        resolve(compressedBase64);
      } catch (err) {
        console.error('Error during image canvas compression:', err);
        resolve(base64Str); // Fallback to original
      }
    };

    img.onerror = (err) => {
      console.error('Image loading failed for compression:', err);
      resolve(base64Str); // Fallback to original
    };

    img.src = base64Str;
  });
}

/**
 * Direct file-to-compressed-base64 helper.
 * Reads a File object and compresses it if it's an image.
 */
export async function fileToCompressedBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('קריאת הקובץ נכשלה'));
    reader.onload = async () => {
      const result = reader.result as string;
      if (file.type.startsWith('image/')) {
        try {
          const compressed = await compressImageBase64(result);
          resolve(compressed);
        } catch {
          resolve(result); // Fallback to original
        }
      } else {
        resolve(result);
      }
    };
    reader.readAsDataURL(file);
  });
}
